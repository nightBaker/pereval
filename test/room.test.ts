import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitingFor } from '../src/shared/engine.ts';
import type { ClientMessage, ServerMessage } from '../src/shared/protocol.ts';
import { Room, type Client, type RoomSave } from '../src/shared/room.ts';

class Screen implements Client {
  got: ServerMessage[] = [];
  send(m: ServerMessage) {
    this.got.push(structuredClone(m));
  }
  last<K extends ServerMessage['m']>(m: K): Extract<ServerMessage, { m: K }> {
    return [...this.got].reverse().find((x) => x.m === m) as Extract<ServerMessage, { m: K }>;
  }
  get token() {
    const h = this.last('hello');
    return h.role === 'player' ? h.token : '';
  }
  get id() {
    const h = this.last('hello');
    return h.role === 'player' ? h.id : '';
  }
  get error() {
    return this.last('error')?.text ?? '';
  }
}

let n = 0;
const make = (save?: RoomSave, pace = 0) => new Room('1234', { secret: () => `secret-${++n}`, seed: () => 7, pace, grace: 10_000 }, save);

/** Телевизор, двое на телефонах и бот. */
function table(pace = 0) {
  const room = make(undefined, pace);
  const tv = new Screen();
  room.attachTv(tv, ['http://tv'], room.key);
  const [anna, oleg] = ['Анна', 'Олег'].map((name) => {
    const c = new Screen();
    room.join(c, name);
    return c;
  });
  const say = (who: Screen, m: ClientMessage) => room.handle(who, m);
  return { room, tv, anna, oleg, say };
}
const started = () => {
  const t = table();
  t.say(t.anna, { m: 'start' });
  return t;
};
const find = (room: Room, c: Screen) => room.state.players.find((p) => p.id === c.id)!;
/** Кто из двоих ходит сейчас, а кто ждёт. */
const order = (t: ReturnType<typeof started>) => (t.room.state.turn.player === t.anna.id ? [t.anna, t.oleg] : [t.oleg, t.anna]);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('вход', () => {
  it('телевизор получает код, телефоны видят друг друга', () => {
    const { room, tv, anna, oleg } = table();
    expect(tv.last('hello')).toMatchObject({ role: 'tv', code: '1234', key: room.key });
    expect(anna.last('state').s.players.map((p) => p.name)).toEqual(['Анна', 'Олег']);
    expect(oleg.last('state').room.online).toHaveLength(2);
  });
  it('занятое имя не пускает второго', () => {
    const { room } = table();
    expect(() => room.join(new Screen(), ' анна ')).toThrow('Такое имя уже занято.');
  });
  it('после начала войти нельзя, но вернуться под своим именем можно', () => {
    const { room, anna } = started();
    expect(() => room.join(new Screen(), 'Вера')).toThrow('Партия уже идёт');
    room.detach(anna);
    const back = new Screen();
    room.join(back, 'анна');
    expect(back.id).toBe(anna.id);
    expect(back.token).not.toBe(anna.token);
    expect(room.resume(new Screen(), anna.token)).toBe(false);
  });
  it('вторая вкладка забирает место, первая узнаёт об этом и не теряет пропуск', () => {
    const { room, anna } = table();
    const tab = new Screen();
    expect(room.resume(tab, anna.token)).toBe(true);
    expect(anna.last('error')).toMatchObject({ fatal: true, replaced: true });
    expect(tab.token).toBe(anna.token);
    expect(room.resume(new Screen(), 'чужой')).toBe(false);
  });
});

describe('права', () => {
  it('управляют телевизор с ключом и ведущий, остальные нет', () => {
    const { room, tv, anna, oleg, say } = table();
    say(oleg, { m: 'start' });
    expect(oleg.error).toBe('Это может сделать только ведущий.');
    const guest = new Screen();
    room.attachTv(guest, [], 'не тот ключ');
    expect(guest.last('hello')).toMatchObject({ key: '' });
    say(guest, { m: 'bot', add: true });
    expect(room.state.players).toHaveLength(2);
    say(tv, { m: 'bot', add: true });
    say(anna, { m: 'start' });
    expect(room.state.phase).toBe('play');
    expect(room.state.players).toHaveLength(3);
  });
  it('выгнанный игрок теряет место', () => {
    const { room, anna, oleg, say } = table();
    say(anna, { m: 'kick', id: oleg.id });
    expect(oleg.last('error').fatal).toBe(true);
    expect(room.resume(new Screen(), oleg.token)).toBe(false);
  });
  it('ходить за другого нельзя', () => {
    const t = started();
    const [, other] = order(t);
    const before = t.room.state.turn.no;
    t.say(other, { m: 'act', a: { t: 'roll', dice: 1 }, v: 1e9 });
    expect(other.error).not.toBe('');
    expect(t.room.state.turn.no).toBe(before);
  });
});

describe('мусор от чужих программ', () => {
  const junk: unknown[] = [
    { m: 'act' }, { m: 'act', a: null, v: 1 }, { m: 'act', a: { t: 'constructor' }, v: 1e9 }, { m: 'act', a: { t: 'roll', dice: '9' }, v: 1e9 },
    { m: 'act', a: { t: 'loan', amount: NaN }, v: 1e9 }, { m: 'act', a: { t: 'loan', amount: 1e300 }, v: 1e9 }, { m: 'act', a: { t: 'loan', amount: -1000 }, v: 1e9 },
    { m: 'act', a: { t: 'repay', debt: '__proto__', amount: 1 }, v: 1e9 }, { m: 'act', a: { t: 'give', to: 'p1', amount: '5' }, v: 1e9 },
    { m: 'act', a: { t: 'dumpStock', ticker: '__proto__', shares: 1 }, v: 1e9 }, { m: 'profile', patch: { color: '__proto__' } }, { m: 'profile', patch: { name: { a: 1 } } },
    { m: 'profile', patch: { peakId: 5 } }, { m: 'settings', patch: { toString: 1 } }, { m: 'settings', patch: { timer: 1 } }, { m: 'settings', patch: null },
    { m: 'kick', id: 'нет такого' }, { m: 'auto' }, { m: 'нет такого' }, {},
  ];
  it.each(junk.map((j) => [JSON.stringify(j), j] as const))('%s', (_, j) => {
    for (const t of [table(), started()]) {
      const before = JSON.stringify(t.room.state.players.map((p) => [p.cash, p.loan, p.color, p.name]));
      expect(() => t.room.handle(t.anna, j as ClientMessage)).not.toThrow();
      expect(JSON.stringify(t.room.state.players.map((p) => [p.cash, p.loan, p.color, p.name]))).toBe(before);
    }
  });
});

describe('потеря связи', () => {
  it('за пропавшего ходит автопилот, но отсчёт идёт с его хода, а не с обрыва', () => {
    const t = started();
    const [now, later] = order(t);
    t.room.detach(later);
    vi.advanceTimersByTime(60_000);
    expect(find(t.room, later).auto).toBe(false);
    t.say(now, { m: 'auto', id: now.id, on: true });
    for (let i = 0; i < 400 && !waitingFor(t.room.state).includes(later.id); i++) vi.advanceTimersByTime(50);
    expect(waitingFor(t.room.state)).toContain(later.id);
    vi.advanceTimersByTime(4000);
    expect(find(t.room, later).auto).toBe(false);
    vi.advanceTimersByTime(20_000);
    expect(find(t.room, later).auto).toBe(true);
    const back = new Screen();
    expect(t.room.resume(back, later.token)).toBe(true);
    expect(find(t.room, later).auto).toBe(false);
  });
  it('автопилот, включённый самим игроком, после обрыва остаётся', () => {
    const t = started();
    t.say(t.anna, { m: 'auto', id: t.anna.id, on: true });
    t.room.detach(t.anna);
    t.room.resume(new Screen(), t.anna.token);
    expect(find(t.room, t.anna).auto).toBe(true);
  });
  it('ведущий пропал: ведёт другой', () => {
    const t = started();
    expect(t.room.state.hostId).toBe(t.anna.id);
    t.room.detach(t.anna);
    vi.advanceTimersByTime(30_000);
    expect(t.room.state.hostId).toBe(t.oleg.id);
  });
  it('все ушли: партия замирает и продолжается с того же места', () => {
    const { room, tv, anna, oleg, say } = table(1);
    for (const c of [anna, oleg]) say(c, { m: 'leave' });
    for (let i = 0; i < 3; i++) say(tv, { m: 'bot', add: true });
    say(tv, { m: 'start' });
    vi.advanceTimersByTime(2000);
    const moving = room.state.version;
    vi.advanceTimersByTime(20_000);
    expect(room.state.version).toBeGreaterThan(moving);
    room.detach(tv);
    const frozen = room.state.version;
    vi.advanceTimersByTime(3600_000);
    expect(room.state.version).toBe(frozen);
    room.attachTv(new Screen(), [], room.key);
    vi.advanceTimersByTime(20_000);
    expect(room.state.version).toBeGreaterThan(frozen);
  });
});

describe('таймеры', () => {
  it('время на решение вышло: ход сделан без игрока, управление остаётся у него', () => {
    const t = table();
    t.say(t.anna, { m: 'settings', patch: { timer: 45 } });
    t.say(t.anna, { m: 'start' });
    const [now, later] = order(t);
    expect(t.tv.last('state').room.timer).toMatchObject({ total: 45_000 });
    vi.advanceTimersByTime(44_000);
    expect(t.room.state.turn.player).toBe(now.id);
    for (let i = 0; i < 20 && t.room.state.turn.player === now.id; i++) vi.advanceTimersByTime(46_000);
    expect(t.room.state.turn.player).toBe(later.id);
    expect(find(t.room, now).auto).toBe(false);
  });
  it('предел партии: круг доигрывается и объявляется победитель', () => {
    const t = table();
    t.say(t.anna, { m: 'settings', patch: { limit: 45 } });
    t.say(t.anna, { m: 'start' });
    for (const c of [t.anna, t.oleg]) t.say(c, { m: 'auto', id: c.id, on: true });
    const save = structuredClone(t.room.save());
    expect(save.startedAt).not.toBeNull();
    vi.advanceTimersByTime(46 * 60_000);
    expect(t.room.state.phase).toBe('over');
  });
});

describe('перезапуск сервера', () => {
  it('партия продолжается с сохранённого места, пропуска действуют', () => {
    const t = started();
    const [now] = order(t);
    t.say(now, { m: 'act', a: { t: 'roll', dice: 1 }, v: 1e9 });
    const save = JSON.parse(JSON.stringify(t.room.save())) as RoomSave;
    t.room.close();
    const room = make(save);
    room.wake();
    const back = new Screen();
    expect(room.resume(back, now.token)).toBe(true);
    expect(back.id).toBe(now.id);
    expect(room.state.turn).toEqual(t.room.state.turn);
    expect(room.key).toBe(t.room.key);
  });
});

describe('реванш', () => {
  it('те же люди возвращаются в ожидание', () => {
    const t = table();
    t.say(t.anna, { m: 'settings', patch: { limit: 45 } });
    t.say(t.anna, { m: 'start' });
    t.say(t.anna, { m: 'rematch' });
    expect(t.anna.error).toBe('Партия ещё идёт.');
    for (const c of [t.anna, t.oleg]) t.say(c, { m: 'auto', id: c.id, on: true });
    vi.advanceTimersByTime(46 * 60_000);
    t.say(t.anna, { m: 'rematch' });
    expect(t.room.state.phase).toBe('lobby');
    expect(t.room.state.players.map((p) => p.name).sort()).toEqual(['Анна', 'Олег']);
    expect(t.room.resume(new Screen(), t.oleg.token)).toBe(true);
  });

  it('ведущий может закончить партию досрочно, остальные нет', () => {
    const t = table();
    t.say(t.anna, { m: 'start' });
    t.say(t.oleg, { m: 'rematch', force: true });
    expect(t.room.state.phase).toBe('play');
    t.say(t.anna, { m: 'rematch', force: true });
    expect(t.room.state.phase).toBe('lobby');
    expect(t.room.state.players).toHaveLength(2);
  });
});
