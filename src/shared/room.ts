import { botAction } from './bot.ts';
import {
  GameError, addPlayer, apply, cleanName, createGame, player, publicView, rematch, removePlayer, startGame, timeUp, updateProfile, updateSettings, waitingFor,
} from './engine.ts';
import { takenShare } from './partners.ts';
import type { ClientMessage, RoomInfo, ServerMessage } from './protocol.ts';
import type { GameEvent, GameState, PlayerId } from './types.ts';

export interface Client {
  send(message: ServerMessage): void;
}
interface Seat {
  client: Client;
  role: 'tv' | 'player';
  id: PlayerId | null;
  /** Телевизор, который открыл комнату, управляет ею. Остальные экраны только смотрят. */
  control: boolean;
}

export interface RoomSave {
  state: GameState;
  tokens: [PlayerId, string][];
  key: string;
  startedAt: number | null;
  touched: number;
}

export interface RoomOptions {
  /** Случайная строка для пропусков игроков. */
  secret(): string;
  seed(): number;
  onChange?(room: Room): void;
  /** Множитель пауз: 0 в тестах, чтобы боты не раздумывали. */
  pace?: number;
  /** Сколько миллисекунд партия ждёт пропавшего игрока, прежде чем включить автопилот. */
  grace?: number;
}

/** Сколько телевизор показывает события. Пока показывает, боты ждут. */
export function showTime(events: GameEvent[]): number {
  let ms = 0;
  for (const e of events) {
    if (e.k === 'roll') ms += 1400;
    else if (e.k === 'move') ms += 300 + e.path.length * 230;
    else if (e.k === 'card') ms += 1500;
    else if (e.k === 'gamble') ms += 1800;
    else if (e.k === 'auction' || e.k === 'weather') ms += 1400;
    else if (e.k === 'cross' || e.k === 'bankrupt') ms += 3200;
  }
  return ms;
}

/**
 * Комната: одна партия и все, кто к ней подключён.
 * Не зависит от Node, поэтому работает и на сервере, и прямо в браузере.
 */
export class Room {
  state: GameState;
  readonly key: string;
  touched = Date.now();
  private tokens = new Map<PlayerId, string>();
  private seats = new Set<Seat>();
  private startedAt: number | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private limitTimer: ReturnType<typeof setTimeout> | null = null;
  private clock: { stamp: string; ends: number; total: number; handle: ReturnType<typeof setTimeout> } | null = null;
  /** До какого момента телевизор занят анимацией. */
  private busyUntil = 0;

  constructor(code: string, private opts: RoomOptions, save?: RoomSave) {
    this.state = save?.state ?? createGame(code, opts.seed());
    this.key = save?.key ?? opts.secret();
    if (save) {
      this.tokens = new Map(save.tokens);
      this.startedAt = save.startedAt;
      this.touched = save.touched;
    }
  }

  save(): RoomSave {
    return { state: this.state, tokens: [...this.tokens], key: this.key, startedAt: this.startedAt, touched: this.touched };
  }

  get code() {
    return this.state.code;
  }
  get empty() {
    return this.seats.size === 0;
  }

  // ─── Подключения ───────────────────────────────────────────────────────────

  attachTv(client: Client, urls: string[], key?: string): void {
    const control = key === this.key;
    this.seats.add({ client, role: 'tv', id: null, control });
    client.send({ m: 'hello', role: 'tv', code: this.code, key: control ? this.key : '', urls });
    this.watch();
    this.armClock();
    this.armBots();
    this.broadcast();
  }

  /**
   * Новый игрок. Если игрок с таким именем есть, но не на связи, это он и вернулся:
   * телефон мог забыть пропуск, например в приватной вкладке.
   */
  join(client: Client, name: string): void {
    const wanted = cleanName(name).toLowerCase();
    const old = this.state.players.find((p) => !p.bot && !p.left && p.name.toLowerCase() === wanted);
    if (old && !this.online(old.id)) {
      const token = this.opts.secret();
      this.tokens.set(old.id, token);
      return this.seat(client, old.id, token);
    }
    if (this.state.phase !== 'lobby') throw new GameError('Партия уже идёт. Чтобы вернуться на своё место, введите то же имя, что и раньше.');
    const p = addPlayer(this.state, { name });
    const token = this.opts.secret();
    this.tokens.set(p.id, token);
    this.seat(client, p.id, token);
  }

  /** Возвращение по пропуску из памяти телефона. false, если пропуск не подходит. */
  resume(client: Client, token: string): boolean {
    for (const [id, t] of this.tokens) {
      if (t !== token) continue;
      const p = this.state.players.find((x) => x.id === id);
      if (!p || p.left) return false;
      for (const s of this.seats) {
        if (s.id !== id) continue;
        this.seats.delete(s);
        s.client.send({ m: 'error', text: 'Игра открыта в другой вкладке или на другом телефоне.', fatal: true, replaced: true });
      }
      this.seat(client, id, token);
      return true;
    }
    return false;
  }

  private seat(client: Client, id: PlayerId, token: string): void {
    this.seats.add({ client, role: 'player', id, control: false });
    this.lostAt.delete(id);
    // Автопилот включился сам, пока не было связи: сам и выключается.
    if (this.away.delete(id)) player(this.state, id).auto = false;
    this.watch();
    client.send({ m: 'hello', role: 'player', code: this.code, token, id });
    this.changed();
  }

  detach(client: Client): void {
    for (const s of this.seats) {
      if (s.client !== client) continue;
      this.seats.delete(s);
      if (s.id) this.lostAt.set(s.id, Date.now());
    }
    if (this.empty) this.pause();
    else this.broadcast();
  }

  private online(id: PlayerId): boolean {
    return [...this.seats].some((s) => s.id === id);
  }

  /** Никого нет: боты и таймеры ждут, пока кто-нибудь вернётся. */
  private pause(): void {
    for (const t of [this.botTimer, this.clock?.handle]) if (t) clearTimeout(t);
    if (this.patrol) clearInterval(this.patrol);
    this.botTimer = this.clock = this.patrol = null;
  }

  close(): void {
    this.pause();
    if (this.limitTimer) clearTimeout(this.limitTimer);
    this.limitTimer = null;
  }

  // ─── Потеря связи ──────────────────────────────────────────────────────────

  private lostAt = new Map<PlayerId, number>();
  /** За кого автопилот ходит только из-за пропавшей связи. */
  private away = new Set<PlayerId>();
  /** С какого момента партия ждёт того, кто не на связи. Телефон мог просто заснуть, пока ходили другие. */
  private missed = new Map<PlayerId, number>();
  private patrol: ReturnType<typeof setInterval> | null = null;

  private watch(): void {
    if (this.patrol) return;
    const grace = this.opts.grace ?? 90_000;
    this.patrol = setInterval(() => this.checkLost(grace), Math.min(5000, grace));
  }

  /** Долго нет связи: ведущим становится другой, а за пропавшего ходит автопилот. */
  private checkLost(grace: number): void {
    const s = this.state;
    const now = Date.now();
    const lost = (id: PlayerId) => !this.online(id) && now - (this.lostAt.get(id) ?? now) >= grace;
    let touched = false;
    for (const p of s.players) if (!p.bot && !this.online(p.id) && !this.lostAt.has(p.id)) this.lostAt.set(p.id, now);
    if (s.hostId && lost(s.hostId)) {
      const heir = s.players.find((p) => !p.bot && !p.left && this.online(p.id));
      if (heir) {
        s.hostId = heir.id;
        touched = true;
      }
    }
    const waiting = waitingFor(s).filter((id) => !this.online(id) && !player(s, id).auto);
    for (const id of this.missed.keys()) if (!waiting.includes(id)) this.missed.delete(id);
    for (const id of waiting) {
      if (!this.missed.has(id)) this.missed.set(id, now);
      if (now - this.missed.get(id)! < grace) continue;
      player(s, id).auto = true;
      this.away.add(id);
      touched = true;
    }
    if (touched) this.changed();
  }

  // ─── Сообщения ─────────────────────────────────────────────────────────────

  handle(client: Client, msg: ClientMessage): void {
    const seat = [...this.seats].find((s) => s.client === client);
    if (!seat) return;
    try {
      this.route(seat, msg);
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
      client.send({ m: 'error', text: e.message });
      client.send({ m: 'state', s: publicView(this.state, seat.id), room: this.info() });
    }
  }

  private route(seat: Seat, msg: ClientMessage): void {
    const host = seat.control || (seat.id !== null && seat.id === this.state.hostId);
    const needHost = () => {
      if (!host) throw new GameError('Это может сделать только ведущий.');
    };
    switch (msg.m) {
      case 'profile':
        if (!seat.id) return;
        updateProfile(this.state, seat.id, msg.patch ?? {});
        return this.changed();
      case 'settings':
        needHost();
        updateSettings(this.state, msg.patch ?? {});
        this.armLimit();
        return this.changed();
      case 'bot':
        needHost();
        addPlayer(this.state, { bot: true });
        return this.changed();
      case 'kick': {
        needHost();
        this.drop(msg.id);
        return this.changed();
      }
      case 'leave':
        if (!seat.id) return;
        this.drop(seat.id);
        return this.changed();
      case 'auto': {
        const p = player(this.state, msg.id);
        if (seat.id !== p.id) needHost();
        if (p.bot || p.left) return;
        p.auto = !!msg.on;
        this.away.delete(p.id);
        return this.changed();
      }
      case 'start':
        needHost();
        startGame(this.state);
        this.startedAt = Date.now();
        this.armLimit();
        return this.changed();
      case 'rematch':
        needHost();
        if (this.state.phase !== 'over' && !(this.state.phase === 'play' && msg.force === true)) throw new GameError('Партия ещё идёт.');
        this.state = rematch(this.state, this.opts.seed());
        this.startedAt = null;
        this.armLimit();
        return this.changed();
      case 'act': {
        if (!seat.id || !msg.a || typeof msg.a !== 'object') return;
        // Кнопка нажата на устаревшем экране: молча присылаем свежее состояние.
        if (typeof msg.v === 'number' && msg.v < this.turnVersion && !ANYTIME.has(msg.a.t)) return this.sendTo(seat);
        const p = player(this.state, seat.id);
        if (!p.bot) p.auto = false;
        this.away.delete(p.id);
        this.perform(seat.id, msg.a);
        return;
      }
      default:
        return;
    }
  }

  private drop(id: PlayerId): void {
    removePlayer(this.state, id);
    this.tokens.delete(id);
    for (const s of this.seats) {
      if (s.id !== id) continue;
      this.seats.delete(s);
      s.client.send({ m: 'error', text: 'Вы вышли из партии.', fatal: true });
    }
  }

  /** Версия, с которой началась нынешняя стадия хода. */
  private turnVersion = 0;
  private stageStamp = '';

  private perform(id: PlayerId, a: Parameters<typeof apply>[2]): void {
    const before = this.state.seq;
    this.state = apply(this.state, id, a);
    const fresh = this.state.events.filter((e) => e.seq > before);
    const now = Date.now();
    this.busyUntil = Math.max(now, this.busyUntil) + showTime(fresh) * (this.opts.pace ?? 1);
    this.changed();
  }

  // ─── Рассылка ──────────────────────────────────────────────────────────────

  private info(): RoomInfo {
    const now = Date.now();
    const limit = this.state.settings.limit;
    return {
      online: [...new Set([...this.seats].flatMap((s) => (s.id ? [s.id] : [])))],
      tvs: [...this.seats].filter((s) => s.role === 'tv').length,
      timer: this.clock ? { total: this.clock.total, left: Math.max(0, this.clock.ends - now) } : null,
      limitLeft: this.state.phase === 'play' && limit && this.startedAt ? Math.max(0, this.startedAt + limit * 60_000 - now) : null,
    };
  }

  private sendTo(seat: Seat): void {
    seat.client.send({ m: 'state', s: publicView(this.state, seat.id), room: this.info() });
  }

  private broadcast(): void {
    const room = this.info();
    for (const seat of this.seats) seat.client.send({ m: 'state', s: publicView(this.state, seat.id), room });
  }

  private changed(): void {
    this.touched = Date.now();
    this.state.version++;
    const t = this.state.turn;
    // Ушёл партнёр: доля и взнос организатора выросли, старая кнопка «Купить» уже не подходит.
    const stamp = `${this.state.phase}:${t.no}:${t.stage}:${t.card?.id ?? ''}:${t.actor}:${t.stage === 'deal' ? takenShare(t.pool) : ''}`;
    if (stamp !== this.stageStamp) {
      this.stageStamp = stamp;
      this.turnVersion = this.state.version;
    }
    this.armClock();
    this.armBots();
    this.broadcast();
    this.opts.onChange?.(this);
  }

  /** Запустить таймеры после восстановления с диска. */
  wake(): void {
    this.armLimit();
    this.armClock();
    this.armBots();
  }

  // ─── Таймеры ───────────────────────────────────────────────────────────────

  private armLimit(): void {
    if (this.limitTimer) clearTimeout(this.limitTimer);
    this.limitTimer = null;
    const left = this.info().limitLeft;
    if (left === null || this.state.lastRound) return;
    this.limitTimer = setTimeout(() => {
      timeUp(this.state);
      this.changed();
    }, left);
  }

  /** Таймер на решение: когда он истёк, за всех опоздавших отвечает автопилот. */
  private armClock(): void {
    const seconds = this.state.settings.timer;
    const waiting = waitingFor(this.state).filter((id) => !player(this.state, id).auto);
    if (!seconds || waiting.length === 0 || this.empty) {
      if (this.clock) clearTimeout(this.clock.handle);
      this.clock = null;
      return;
    }
    const t = this.state.turn;
    // На весь ход одного человека один таймер, на ответы остальных отдельный.
    const stamp = `${t.no}:${waiting.length === 1 && waiting[0] === t.player ? 'turn' : t.stage}`;
    if (this.clock?.stamp === stamp) return;
    if (this.clock) clearTimeout(this.clock.handle);
    const total = seconds * 1000;
    const wait = total + Math.max(0, this.busyUntil - Date.now());
    this.clock = { stamp, total, ends: Date.now() + wait, handle: setTimeout(() => this.expire(stamp), wait) };
  }

  private expire(stamp: string): void {
    if (this.clock?.stamp !== stamp) return;
    this.clock = null;
    const no = this.state.turn.no;
    for (let guard = 0; guard < 60; guard++) {
      const late = waitingFor(this.state).filter((id) => !player(this.state, id).auto);
      if (late.length === 0 || this.state.phase !== 'play' || this.state.turn.no !== no) break;
      const a = botAction(this.state, late[0]);
      if (!a) break;
      this.state = apply(this.state, late[0], a);
    }
    this.changed();
  }

  private armBots(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    this.botTimer = null;
    if (this.state.phase !== 'play' || this.empty) return;
    const next = this.botMove();
    if (!next) return;
    const pace = this.opts.pace ?? 1;
    const think = (next.a.t === 'endTurn' ? 1600 : next.a.t === 'roll' ? 900 : 1100) * pace;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      const move = this.botMove();
      if (move) this.perform(move.id, move.a);
    }, Math.max(0, this.busyUntil - Date.now()) + think);
  }

  private botMove(): { id: PlayerId; a: Parameters<typeof apply>[2] } | null {
    const waiting = waitingFor(this.state);
    // Предложения о покупке боты рассматривают и вне своей очереди.
    const asked = this.state.offers.map((o) => o.to);
    for (const id of [...waiting, ...asked]) {
      const p = this.state.players.find((x) => x.id === id);
      if (!p?.auto || p.left) continue;
      if (!waiting.includes(id) && !p.bot) continue;
      const a = botAction(this.state, id);
      if (a) return { id, a };
    }
    return null;
  }
}

/** Действия, которые не зависят от стадии хода. */
const ANYTIME = new Set(['loan', 'repay', 'insure', 'give', 'offer', 'offerReply', 'dump', 'dumpStock', 'bankrupt']);
