import { DECKS, cardById } from './cards.ts';
import {
  CHILD_GIFT, DONATION_TURNS, LOAN_STEP, MAX_CHILDREN, MAX_PLAYERS, MAX_WILL, PEAKS, PEAK_COST, PEAK_SPACES, PLATEAU,
  PLAYER_COLORS, PROFESSIONS, SKILLS, SKILL_IDS, SPACE_INFO, streetAt, TICKERS, TICKER_IDS, VALLEY, WEATHER, WEATHER_IDS, WEATHER_ROUNDS,
  peakById, professionById,
} from './data.ts';
import {
  bankRate, buyerPrice, creditPayment, donationFor, downFor, dumpPrice, dumpStockPrice, finance, hasPerk, hasSkill, holdingFor,
  insuranceFee, maxLoan, plateauIncome, rescueValue, skillPrice, temptCost,
} from './finance.ts';
import { SHARE_STEP, canJoin, freeShare, ownersOf, partnersIn, shareOf, takenShare, tally } from './partners.ts';
import type {
  Action, AssetCard, DeckId, GameEvent, GameState, Holding, MarketEffect, Player, PlayerId, PublicState, Settings, Ticker, Tone, Turn, WantCard, WeatherId,
} from './types.ts';

/** Понятная игроку причина, почему действие не прошло. */
export class GameError extends Error {}
const fail = (message: string): never => {
  throw new GameError(message);
};

/** Сумма внутри текста журнала. Интерфейс превращает её в выбранную валюту. */
export const M = (n: number) => `⟦${Math.round(n)}⟧`;

// ─── Случайность ─────────────────────────────────────────────────────────────

/** mulberry32: состояние хранится в партии, поэтому её можно повторить. */
function random(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const die = (s: GameState) => 1 + Math.floor(random(s) * 6);
function shuffle<T>(s: GameState, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── Создание партии ─────────────────────────────────────────────────────────

const emptyTurn = (): Turn => ({
  no: 0, player: '', stage: 'roll', dice: [], card: null, choices: [], actor: '', pending: [], auction: null, auctioned: false, pool: null, votes: {}, gamble: null, result: null, reachedPeak: false,
});

export const DEFAULT_SETTINGS: Settings = { mode: 'full', currency: 'usd', timer: 0, professions: 'random', limit: 0 };

export function createGame(code: string, seed: number): GameState {
  const s: GameState = {
    version: 1, code, phase: 'lobby', hostId: null, settings: { ...DEFAULT_SETTINGS }, players: [], turn: emptyTurn(), round: 0, lastRound: false,
    weather: { now: 'clear', next: 'clear', left: WEATHER_ROUNDS },
    quotes: Object.fromEntries(TICKER_IDS.map((t) => [t, [TICKERS[t].start]])) as Record<Ticker, number[]>,
    offers: [], winner: null, ranking: [], log: [], events: [], seq: 0,
    rng: seed | 0,
    decks: { small: [], big: [], market: [], want: [], project: [], event: [] },
    discards: { small: [], big: [], market: [], want: [], project: [], event: [] },
    nextId: 1,
  };
  return s;
}

const BOT_NAMES = ['Барсук', 'Сова', 'Лось', 'Выдра', 'Ёж', 'Рысь', 'Бобр', 'Филин'];

export function cleanName(raw: string): string {
  if (typeof raw !== 'string') return '';
  const printable = Array.from(String(raw)).filter((ch) => {
    const code = ch.codePointAt(0) ?? 0;
    return code >= 32 && code !== 127 && ch !== '⟦' && ch !== '⟧';
  });
  return Array.from(printable.join('').replace(/\s+/g, ' ').trim()).slice(0, 14).join('').trim();
}

export function addPlayer(s: GameState, opts: { name?: string; bot?: boolean }): Player {
  if (s.phase !== 'lobby') fail('Партия уже началась.');
  if (s.players.length >= MAX_PLAYERS) fail(`В партии уже ${MAX_PLAYERS} игроков.`);
  const usedColors = new Set(s.players.map((p) => p.color));
  const usedPeaks = new Set(s.players.map((p) => p.peakId));
  const color = PLAYER_COLORS.findIndex((_, i) => !usedColors.has(i));
  const peaks = PEAKS.filter((p) => !usedPeaks.has(p.id));
  let name = cleanName(opts.name ?? '');
  if (opts.bot) name = BOT_NAMES.find((n) => !s.players.some((p) => p.name === n)) ?? 'Бот';
  if (!name) fail('Введите имя.');
  if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('Такое имя уже занято.');
  const p: Player = {
    id: `p${s.nextId++}`, name, color, bot: !!opts.bot, auto: !!opts.bot, ready: !!opts.bot, left: false, professionId: null,
    peakId: peaks[Math.floor(random(s) * peaks.length)].id,
    track: 'valley', pos: 0, cash: 0, salary: 0, taxes: 0, living: 0, childCost: 0, children: 0,
    debts: { home: { principal: 0, payment: 0 }, study: { principal: 0, payment: 0 }, car: { principal: 0, payment: 0 }, card: { principal: 0, payment: 0 } },
    loan: 0, insured: false, will: 2, skills: [], stocks: {}, holdings: [], skip: 0, freeDice: 0, plateau: null,
    stats: { turns: 0, deals: 0, earnedOnSales: 0, interestPaid: 0, wantsSpent: 0, refused: 0, donated: 0, bankruptcies: 0, passive: [], crossedOnTurn: null },
  };
  s.players.push(p);
  if (!s.hostId && !p.bot) s.hostId = p.id;
  return p;
}

export function updateProfile(s: GameState, id: PlayerId, patch: { name?: string; color?: number; peakId?: string; professionId?: string | null; ready?: boolean }): void {
  if (s.phase !== 'lobby') fail('Партия уже началась.');
  const p = player(s, id);
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name) fail('Введите имя.');
    if (s.players.some((o) => o.id !== id && o.name.toLowerCase() === name.toLowerCase())) fail('Такое имя уже занято.');
    p.name = name;
  }
  if (patch.color !== undefined) {
    int(patch.color, 0, PLAYER_COLORS.length - 1);
    if (s.players.some((o) => o.id !== id && o.color === patch.color)) fail('Этот цвет уже занят.');
    p.color = patch.color;
  }
  if (patch.peakId !== undefined) {
    if (!PEAKS.some((k) => k.id === patch.peakId)) fail('Нет такой башни.');
    if (s.players.some((o) => o.id !== id && o.peakId === patch.peakId)) fail('Эту башню уже выбрали.');
    p.peakId = patch.peakId;
  }
  if (patch.professionId !== undefined) {
    if (patch.professionId !== null) {
      if (s.settings.professions !== 'choice') fail('Персонажей раздаёт игра.');
      if (!professionById(patch.professionId)) fail('Нет такого персонажа.');
      if (s.players.some((o) => o.id !== id && o.professionId === patch.professionId)) fail('Этого персонажа уже выбрали.');
    }
    p.professionId = patch.professionId;
  }
  if (patch.ready !== undefined) p.ready = patch.ready;
}

export function updateSettings(s: GameState, patch: Partial<Settings>): void {
  const allowed: { [K in keyof Settings]: readonly Settings[K][] } = {
    mode: ['short', 'full'], currency: ['usd', 'eur', 'rub', 'kzt'], timer: [0, 45, 90, 150], professions: ['random', 'choice'], limit: [0, 45, 60, 90, 120],
  };
  for (const key of Object.keys(patch) as (keyof Settings)[]) {
    if (!Object.keys(allowed).includes(key) || !(allowed[key] as readonly unknown[]).includes(patch[key])) fail('Нет такой настройки.');
    if (s.phase !== 'lobby' && key !== 'currency' && key !== 'timer') fail('Это можно менять только до начала партии.');
  }
  Object.assign(s.settings, patch);
  if (patch.professions === 'random') for (const p of s.players) p.professionId = null;
}

/** Убрать игрока: до старта совсем, во время партии он выбывает. */
export function removePlayer(s: GameState, id: PlayerId): void {
  const p = player(s, id);
  if (s.phase === 'lobby') {
    s.players = s.players.filter((o) => o.id !== id);
  } else {
    p.left = true;
    p.auto = true;
    p.cash = Math.max(0, p.cash);
    log(s, p, 'выходит из игры', 'plain');
    s.offers = s.offers.filter((o) => o.from !== id && o.to !== id);
    if (s.phase === 'play') {
      if (active(s).length < 1) return finish(s, null);
      if (s.turn.player === id) nextTurn(s);
      else dropFromTurn(s, id);
    }
  }
  if (s.hostId === id) s.hostId = s.players.find((o) => !o.bot && !o.left)?.id ?? null;
}

/** Ответ выбывшего больше не нужен: убираем его из ожидания. */
function dropFromTurn(s: GameState, id: PlayerId): void {
  const t = s.turn;
  if (t.actor === id) {
    refundPool(s);
    t.actor = t.player;
    t.pending = [];
    t.stage = 'end';
    return;
  }
  // Доля ушедшего партнёра возвращается организатору.
  if (t.pool) {
    delete t.pool.shares[id];
    delete t.pool.paid[id];
  }
  if (t.stage === 'market') {
    t.pending = t.pending.filter((x) => x !== id);
    recount(s);
    if (t.pending.length === 0) settle(s, id);
    return;
  }
  if (!t.pending.includes(id)) return;
  t.pending = t.pending.filter((x) => x !== id);
  if (t.pending.length === 0) {
    if (t.stage === 'auction') closeAuction(s);
    else if (t.stage === 'partners') closeInvite(s);
    else if (t.stage === 'deal') t.stage = 'end';
  }
}

export function startGame(s: GameState): void {
  if (s.phase !== 'lobby') fail('Партия уже началась.');
  if (s.players.length < 1) fail('Нужен хотя бы один игрок.');
  if (s.players.length < 2) fail('Нужны хотя бы двое. Добавьте бота, если играете в одиночку.');
  s.players = shuffle(s, s.players);
  const free = shuffle(s, PROFESSIONS.filter((d) => !s.players.some((p) => p.professionId === d.id)));
  for (const p of s.players) {
    const d = professionById(p.professionId) ?? free.pop()!;
    Object.assign(p, {
      professionId: d.id, cash: d.savings + finance({ weather: { now: 'clear' } }, { ...p, professionId: d.id, salary: d.salary, taxes: d.taxes, living: d.living, debts: d.debts }).cashflow,
      salary: d.salary, taxes: d.taxes, living: d.living, childCost: d.childCost, debts: structuredClone(d.debts), skills: d.startSkill ? [d.startSkill] : [],
      insured: d.perk === 'immune',
    });
  }
  for (const deck of Object.keys(DECKS) as DeckId[]) s.decks[deck] = shuffle(s, DECKS[deck].map((c) => c.id));
  s.phase = 'play';
  s.round = 1;
  s.weather = { now: 'clear', next: pickWeather(s, 'clear'), left: WEATHER_ROUNDS };
  log(s, null, 'Партия началась. Город ждёт!', 'good');
  beginTurn(s, 0);
}

// ─── Вспомогательное ─────────────────────────────────────────────────────────

export function player(s: Pick<GameState, 'players'>, id: PlayerId): Player {
  return s.players.find((p) => p.id === id) ?? fail('Игрок не найден.');
}
const active = (s: GameState) => s.players.filter((p) => !p.left);
const inValley = (s: GameState) => s.players.filter((p) => !p.left && p.track === 'valley');

type NewEvent = GameEvent extends infer E ? (E extends { seq: number } ? Omit<E, 'seq'> : never) : never;
function emit(s: GameState, e: NewEvent): void {
  s.events.push({ ...e, seq: ++s.seq } as GameEvent);
  if (s.events.length > 60) s.events.splice(0, s.events.length - 60);
}
function log(s: GameState, p: Player | null, text: string, tone: Tone = 'plain'): void {
  s.log.push({ seq: ++s.seq, p: p?.id ?? null, text, tone });
  if (s.log.length > 50) s.log.splice(0, s.log.length - 50);
}
function pay(s: GameState, p: Player, amount: number): void {
  if (!amount) return;
  p.cash += amount;
  emit(s, { k: 'money', p: p.id, amount });
}
function result(s: GameState, tone: Tone, text: string): void {
  s.turn.result = { tone, text };
  emit(s, { k: 'chime', tone });
}

function draw(s: GameState, deck: DeckId, skip?: (id: string) => boolean): string {
  for (let guard = 0; guard < 200; guard++) {
    if (s.decks[deck].length === 0) {
      s.decks[deck] = shuffle(s, s.discards[deck]);
      s.discards[deck] = [];
    }
    const id = s.decks[deck].pop();
    if (!id) break;
    if (skip?.(id)) {
      s.discards[deck].push(id);
      continue;
    }
    return id;
  }
  throw new Error(`Колода ${deck} пуста`);
}

function table(s: GameState, deck: DeckId, id: string): void {
  s.turn.card = { deck, id };
  s.discards[deck].push(id);
  emit(s, { k: 'card', deck, id });
}

function pickWeather(s: GameState, except: WeatherId): WeatherId {
  const pool = WEATHER_IDS.filter((w) => w !== except);
  return pool[Math.floor(random(s) * pool.length)];
}
function setWeather(s: GameState, id: WeatherId): void {
  s.weather.now = id;
  s.weather.left = WEATHER_ROUNDS;
  if (s.weather.next === id) s.weather.next = pickWeather(s, id);
  emit(s, { k: 'weather', id });
  log(s, null, `Погода: «${WEATHER[id].title}». ${WEATHER[id].text}`);
}

// ─── Ход: начало и конец ─────────────────────────────────────────────────────

function beginTurn(s: GameState, index: number): void {
  // Пропуски конечны: каждый проход уменьшает счётчик, поэтому цикл завершится.
  let i = index;
  for (;;) {
    if (i >= s.players.length) {
      i = 0;
      if (!newRound(s)) return;
    }
    const p = s.players[i];
    if (p.left) {
      i++;
      continue;
    }
    if (p.skip > 0) {
      p.skip--;
      log(s, p, p.skip > 0 ? `пропускает ход, осталось ещё ${p.skip}` : 'пропускает ход', 'bad');
      i++;
      continue;
    }
    s.turn = { ...emptyTurn(), no: s.turn.no + 1, player: p.id, actor: p.id, stage: 'roll' };
    p.stats.turns++;
    emit(s, { k: 'turn', p: p.id });
    return;
  }
}

function newRound(s: GameState): boolean {
  if (s.lastRound) {
    finish(s, null);
    return false;
  }
  s.round++;
  if (--s.weather.left <= 0) {
    const next = s.weather.next;
    s.weather.next = pickWeather(s, next);
    setWeather(s, next);
  }
  return true;
}

function nextTurn(s: GameState): void {
  const i = s.players.findIndex((p) => p.id === s.turn.player);
  // Игрок ушёл, не выбрав карточку: обе возвращаются в игру.
  if (s.turn.choices.length) s.discards[s.turn.card!.deck].push(...s.turn.choices);
  s.offers = s.offers.filter((o) => o.from !== s.turn.player);
  refundPool(s);
  beginTurn(s, i + 1);
}

/** Время партии вышло: доигрываем круг и подводим итоги. */
export function timeUp(s: GameState): void {
  if (s.phase !== 'play' || s.lastRound) return;
  s.lastRound = true;
  log(s, null, 'Время вышло. Доигрываем круг и подводим итоги.');
}

/** Чем больше число, тем ближе игрок к победе. */
export function score(s: GameState | PublicState, p: Player): number {
  if (p.left) return -1;
  if (p.plateau) return 10 + Math.min(0.999, (p.cash + p.plateau.income * 2) / (PEAK_COST * 2)) * 10;
  const f = finance(s, p);
  return Math.min(5, f.freedom) + Math.max(0, Math.min(0.0999, p.cash / 1_000_000));
}

function finish(s: GameState, winner: Player | null): void {
  const order = [...s.players].sort((a, b) => (a.id === winner?.id ? -1 : b.id === winner?.id ? 1 : score(s, b) - score(s, a)));
  s.ranking = order.map((p) => p.id);
  s.winner = winner?.id ?? order.find((p) => !p.left)?.id ?? null;
  s.phase = 'over';
  s.offers = [];
  s.turn.pending = [];
  if (s.winner) {
    emit(s, { k: 'win', p: s.winner });
    log(s, player(s, s.winner), 'побеждает!', 'good');
  }
}

/** Новая партия тем же составом. */
export function rematch(s: GameState, seed: number): GameState {
  const fresh = createGame(s.code, seed);
  fresh.settings = { ...s.settings };
  fresh.nextId = s.nextId;
  fresh.seq = s.seq;
  for (const old of s.players) {
    if (old.left) continue;
    const p = addPlayer(fresh, { name: old.bot ? undefined : old.name, bot: old.bot });
    Object.assign(p, { id: old.id, name: old.name, color: old.color, peakId: old.peakId, auto: old.bot });
  }
  fresh.hostId = fresh.players.some((p) => p.id === s.hostId) ? s.hostId : (fresh.players.find((p) => !p.bot)?.id ?? null);
  return fresh;
}

// ─── Движение ────────────────────────────────────────────────────────────────

/** Сколько кубиков игрок вправе бросить. */
export function diceOptions(p: Player): number[] {
  if (p.track === 'valley') return p.freeDice > 0 ? [1, 2] : [1];
  return p.freeDice > 0 ? [1, 2, 3] : [2];
}

function roll(s: GameState, p: Player, count?: number): void {
  const options = diceOptions(p);
  const n = count ?? (p.track === 'valley' ? 1 : 2);
  if (!options.includes(n)) fail('Столько кубиков бросить нельзя.');
  if (p.freeDice > 0) p.freeDice--;
  const dice = Array.from({ length: n }, () => die(s));
  s.turn.dice = dice;
  emit(s, { k: 'roll', p: p.id, dice });
  const steps = dice.reduce((a, b) => a + b, 0);
  const ring: readonly string[] = p.track === 'valley' ? VALLEY : PLATEAU;
  const path: number[] = [];
  for (let i = 0; i < steps; i++) {
    p.pos = (p.pos + 1) % ring.length;
    path.push(p.pos);
  }
  emit(s, { k: 'move', p: p.id, track: p.track, path });
  const space = ring[p.pos] as keyof typeof SPACE_INFO;
  const street = p.track === 'valley' ? streetAt(p.pos) : null;
  log(s, p, `бросает ${dice.join(' и ')}: «${SPACE_INFO[space].title}»${street ? `, улица ${street.name}` : ''}`);

  const income = path.filter((i) => ring[i] === 'pay' || ring[i] === 'income').length;
  for (let i = 0; i < income; i++) payday(s, p);
  if (p.track === 'valley') landValley(s, p);
  else {
    const own = PEAK_SPACES[PEAKS.findIndex((k) => k.id === p.peakId)];
    s.turn.reachedPeak = path.includes(own);
    if (s.turn.reachedPeak && p.cash >= PEAK_COST) s.turn.stage = 'peak';
    else landPlateau(s, p);
  }
}

function payday(s: GameState, p: Player): void {
  if (p.plateau) {
    pay(s, p, p.plateau.income);
    log(s, p, `получает доход в Сити ${M(p.plateau.income)}`, 'good');
    return;
  }
  const f = finance(s, p);
  p.stats.interestPaid += Math.round(p.loan * bankRate(s, p));
  pay(s, p, f.cashflow);
  log(s, p, f.cashflow >= 0 ? `месяц закрыт, поток ${M(f.cashflow)}` : `месяц закрыт в минус: ${M(f.cashflow)}`, f.cashflow >= 0 ? 'good' : 'bad');
}

function landValley(s: GameState, p: Player): void {
  const t = s.turn;
  const space = VALLEY[p.pos];
  switch (space) {
    case 'pay': {
      t.stage = 'end';
      if (hasPerk(p, 'shortcut')) {
        const bonus = Math.round(p.salary / 2);
        pay(s, p, bonus);
        result(s, 'good', `Месяц закрыт. Короткий путь приносит ещё ${M(bonus)}.`);
      } else result(s, 'good', `Месяц закрыт, денежный поток ${M(finance(s, p).cashflow)}.`);
      return;
    }
    case 'deal':
      t.stage = 'chooseDeck';
      return;
    case 'want':
      table(s, 'want', draw(s, 'want'));
      t.stage = 'want';
      return;
    case 'market': {
      const id = draw(s, 'market');
      table(s, 'market', id);
      const card = cardById(id);
      if (card.type === 'market') applyEffect(s, card.effect);
      return;
    }
    case 'school':
      if (p.skills.length >= SKILL_IDS.length) {
        t.stage = 'end';
        result(s, 'plain', 'Все навыки уже освоены. Сегодня вы ведёте урок сами.');
      } else t.stage = 'school';
      return;
    case 'rest':
      p.will = Math.min(MAX_WILL, p.will + 1);
      t.stage = 'rest';
      return;
    case 'family': {
      t.stage = 'end';
      if (p.children >= MAX_CHILDREN) {
        p.will = Math.min(MAX_WILL, p.will + 1);
        result(s, 'good', 'Большой семейный ужин. Плюс одна воля.');
        return;
      }
      p.children++;
      pay(s, p, CHILD_GIFT);
      const each = hasPerk(p, 'cook') ? Math.round(p.childCost / 2) : p.childCost;
      result(s, 'good', `В семье пополнение! Родные дарят ${M(CHILD_GIFT)}, расходы растут на ${M(each)} в месяц.`);
      log(s, p, `в семье пополнение, детей теперь ${p.children}`, 'good');
      return;
    }
    case 'storm': {
      t.stage = 'end';
      const skip = hasPerk(p, 'freelance') ? 0 : p.insured ? 1 : 2;
      const cost = p.insured ? 0 : finance(s, p).expenses;
      p.skip += skip;
      pay(s, p, -cost);
      const lost = skip === 0 ? 'Вольный график спасает: ходы не пропускаются.' : skip === 1 ? 'Пропуск одного хода.' : 'Пропуск двух ходов.';
      result(s, 'bad', p.insured ? `Сокращение. Страховка покрыла расходы. ${lost}` : `Сокращение. Месяц без зарплаты стоит ${M(cost)}. ${lost}`);
      log(s, p, p.insured ? 'попадает под сокращение, страховка выручает' : `попадает под сокращение и теряет ${M(cost)}`, 'bad');
      return;
    }
  }
}

function landPlateau(s: GameState, p: Player): void {
  const t = s.turn;
  const space = PLATEAU[p.pos];
  const side = p.plateau!;
  switch (space) {
    case 'income':
      t.stage = 'end';
      result(s, 'good', `Доход в Сити: ${M(side.income)}.`);
      return;
    case 'project':
      table(s, 'project', draw(s, 'project', (id) => s.players.some((o) => o.plateau?.projects.some((x) => x.id === id))));
      t.stage = 'project';
      return;
    case 'peak':
      if (PEAK_SPACES[PEAKS.findIndex((k) => k.id === p.peakId)] === p.pos) {
        t.stage = 'end';
        result(s, 'plain', `Ваша башня перед вами. До вершины не хватает ${M(PEAK_COST - p.cash)}.`);
        return;
      }
      table(s, 'event', draw(s, 'event'));
      t.stage = 'event';
      return;
    case 'event':
      table(s, 'event', draw(s, 'event'));
      t.stage = 'event';
      return;
    case 'slide':
      if (side.projects.length === 0) {
        t.stage = 'end';
        result(s, 'plain', 'Свет мигнул и вернулся: проектов у вас пока нет.');
      } else t.stage = 'slide';
      return;
    case 'audit': {
      const fee = Math.round(Math.max(0, p.cash) * (hasSkill(p, 'books') ? 0.12 : 0.25));
      t.stage = 'end';
      pay(s, p, -fee);
      result(s, 'bad', `Сборы и штрафы: ${M(fee)}.${hasSkill(p, 'books') ? ' Бухучёт уменьшил сумму вдвое.' : ''}`);
      log(s, p, `проходит проверку и платит ${M(fee)}`, 'bad');
      return;
    }
    case 'fund':
      t.stage = 'fund';
      return;
  }
}

// ─── Рынок ───────────────────────────────────────────────────────────────────

function applyEffect(s: GameState, e: MarketEffect): void {
  const t = s.turn;
  const everyone = inValley(s);
  t.pending = [];
  t.stage = 'end';
  switch (e.do) {
    case 'buyer':
    case 'premium': {
      const owners = everyone.filter((p) => p.holdings.some((h) => buyerPrice(s, p, h, e) !== null));
      if (owners.length === 0) return result(s, 'plain', 'Продавать пока нечего: такого имущества ни у кого нет.');
      t.pending = owners.map((p) => p.id);
      t.stage = 'market';
      return;
    }
    case 'rent': {
      let n = 0;
      for (const p of everyone) for (const h of p.holdings) if (h.kind === e.kind) (h.flow += Math.round((e.add * shareOf(h)) / 100)), n++;
      return result(s, n ? 'good' : 'plain', n ? `Каждый такой объект теперь приносит на ${M(e.add)} в месяц больше.` : 'Такого имущества пока ни у кого нет.');
    }
    case 'repair': {
      let n = 0;
      for (const p of everyone) {
        const share = p.holdings.reduce((sum, h) => sum + (h.kind === e.kind ? shareOf(h) : 0), 0);
        if (!share) continue;
        n++;
        if (hasPerk(p, 'handy')) {
          log(s, p, 'чинит всё своими руками', 'good');
          continue;
        }
        const cost = Math.round((e.cost * share) / 100);
        pay(s, p, -cost);
        log(s, p, `платит за ремонт ${M(cost)}`, 'bad');
      }
      return result(s, n ? 'bad' : 'plain', n ? `Ремонт стоит ${M(e.cost)} за каждый объект.` : 'Такого имущества пока ни у кого нет, обошлось.');
    }
    case 'split':
      for (const p of everyone) {
        const lot = p.stocks[e.ticker];
        if (lot) lot.qty *= e.ratio;
      }
      return result(s, 'good', `У всех владельцев акций «${TICKERS[e.ticker].name}» стало в ${e.ratio} раза больше.`);
    case 'dividend': {
      let n = 0;
      for (const p of everyone) {
        const lot = p.stocks[e.ticker];
        if (!lot) continue;
        n++;
        pay(s, p, lot.qty * e.perShare);
        log(s, p, `получает дивиденды ${M(lot.qty * e.perShare)}`, 'good');
      }
      return result(s, n ? 'good' : 'plain', n ? `Выплата ${M(e.perShare)} на каждую акцию «${TICKERS[e.ticker].name}».` : 'Этих акций пока ни у кого нет.');
    }
    case 'salary':
      for (const p of everyone) p.salary += Math.round((p.salary * e.pct) / 1000) * 10;
      return result(s, 'good', `Зарплата у всех в городе выросла на ${e.pct}%.`);
    case 'living':
      for (const p of everyone) p.living += Math.round((p.living * e.pct) / 1000) * 10;
      return result(s, 'bad', `Расходы на жизнь у всех в городе выросли на ${e.pct}%.`);
    case 'weather':
      setWeather(s, e.to);
      return result(s, 'plain', WEATHER[e.to].text);
    case 'will':
      for (const p of everyone) p.will = Math.min(MAX_WILL, p.will + e.add);
      return result(s, 'good', 'У всех в городе плюс одна воля.');
  }
}

// ─── Сделки ──────────────────────────────────────────────────────────────────

function showDeal(s: GameState, deck: 'small' | 'big', id: string): void {
  const t = s.turn;
  table(s, deck, id);
  const card = cardById(id);
  t.stage = 'deal';
  t.actor = t.player;
  t.pending = [t.player];
  if (card.type === 'notice') return applyEffect(s, card.effect);
  if (card.type === 'stock') {
    const q = s.quotes[card.ticker];
    q.push(card.price);
    if (q.length > 12) q.shift();
    for (const p of inValley(s)) if (p.id !== t.player && p.stocks[card.ticker]) t.pending.push(p.id);
  }
}

function settle(s: GameState, id: PlayerId): void {
  const t = s.turn;
  t.pending = t.pending.filter((x) => x !== id);
  if (t.pending.length > 0) return;
  if (t.stage === 'market') {
    for (const [deal, votes] of Object.entries(t.votes ?? {})) {
      const owner = ownersOf(s, deal)[0];
      if (owner && Object.values(votes).includes(true)) log(s, null, `Партнёры не договорились, «${owner.h.title}» остаётся у них`);
    }
  }
  t.stage = 'end';
}

// ─── Партнёры ────────────────────────────────────────────────────────────────

/** Все приглашённые ответили: решение снова за организатором. */
function closeInvite(s: GameState): void {
  const t = s.turn;
  t.stage = 'deal';
  t.pending = [t.actor];
}

/** Сделка не состоялась: взносы возвращаются партнёрам. */
function refundPool(s: GameState): void {
  const pool = s.turn.pool;
  if (!pool) return;
  for (const [id, sum] of Object.entries(pool.paid)) pay(s, player(s, id), sum);
  s.turn.pool = null;
}

const marketEffect = (s: GameState): MarketEffect | null => {
  const card = s.turn.card ? cardById(s.turn.card.id) : null;
  return card?.type === 'market' || card?.type === 'notice' ? card.effect : null;
};

/** Кому из партнёров цена не покроет его часть долга. Продажа не должна загонять в минус. */
function shortOf(s: GameState, deal: string): Player | null {
  const effect = marketEffect(s);
  return (effect && ownersOf(s, deal).find(({ p, h }) => p.cash + (buyerPrice(s, p, h, effect) ?? 0) - h.debt < 0)?.p) || null;
}

/** Осталось ли игроку что решать по карточке покупателя. */
function undecided(s: GameState, p: Player): boolean {
  const effect = marketEffect(s);
  return !!effect && p.holdings.some((h) => buyerPrice(s, p, h, effect) !== null && (!h.deal || s.turn.votes?.[h.deal]?.[p.id] === undefined));
}

function dropHolding(s: GameState, p: Player, h: Holding): void {
  p.holdings = p.holdings.filter((x) => x.id !== h.id);
  s.offers = s.offers.filter((o) => o.holdingId !== h.id);
}

/** Имущество продано целиком, каждый партнёр получает за свою долю. */
function sellShared(s: GameState, deal: string): void {
  const effect = marketEffect(s)!;
  const owners = ownersOf(s, deal);
  delete s.turn.votes![deal];
  log(s, null, `Партнёры продают «${owners[0].h.title}»`, 'good');
  for (const { p, h } of owners) {
    const net = (buyerPrice(s, p, h, effect) ?? 0) - h.debt;
    dropHolding(s, p, h);
    p.stats.earnedOnSales += net - h.down;
    pay(s, p, net);
    log(s, p, `получает за долю ${shareOf(h)}% ${M(net)}`, net >= h.down ? 'good' : 'bad');
  }
  for (const { p } of owners) if (s.turn.pending.includes(p.id) && !undecided(s, p)) settle(s, p.id);
}

/** Доли перешли из рук в руки: согласных могло стать больше половины. */
function recount(s: GameState): void {
  if (s.turn.stage !== 'market') return;
  for (const deal of Object.keys(s.turn.votes ?? {})) if (tally(s, deal).passed && !shortOf(s, deal)) sellShared(s, deal);
}

const named = (h: Holding) => (h.deal ? `долю ${shareOf(h)}% в «${h.title}»` : `«${h.title}»`);

/** Купленная доля складывается с той, что уже была. Собрал все 100%, владеешь один. */
function receive(s: GameState, p: Player, h: Holding): void {
  const mine = h.deal ? p.holdings.find((x) => x.deal === h.deal) : undefined;
  if (!mine) {
    p.holdings.push(h);
    return;
  }
  s.offers = s.offers.filter((o) => o.holdingId !== mine.id);
  for (const k of ['price', 'down', 'debt', 'flow'] as const) mine[k] += h[k];
  mine.share = shareOf(mine) + shareOf(h);
  if (mine.share === 100) {
    delete mine.share;
    delete mine.deal;
  }
}

function borrow(s: GameState, p: Player, sum: unknown): void {
  const amount = int(sum, LOAN_STEP, 10_000_000);
  if (amount % LOAN_STEP) fail('Сумма должна делиться на шаг кредита.');
  if (amount > maxLoan(s, p)) fail('Банк столько не даст: платёж съест весь денежный поток.');
  p.loan += amount;
  pay(s, p, amount);
  log(s, p, `берёт кредит ${M(amount)}`);
}

function closeAuction(s: GameState): void {
  const t = s.turn;
  const a = t.auction!;
  const seats = s.players.map((p) => p.id);
  const from = seats.indexOf(t.player);
  // При равных ставках право у того, кто ходит раньше.
  const distance = (id: PlayerId) => (seats.indexOf(id) - from + seats.length) % seats.length;
  const best = Object.entries(a.bids).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1] || distance(x[0]) - distance(y[0]))[0];
  t.auctioned = true;
  t.auction = null;
  t.stage = 'deal';
  if (!best) {
    t.actor = t.player;
    t.pending = [t.player];
    emit(s, { k: 'auction', p: null, amount: 0 });
    log(s, null, 'Торги закончились без ставок');
    return;
  }
  const winner = player(s, best[0]);
  const seller = player(s, t.player);
  pay(s, winner, -best[1]);
  pay(s, seller, best[1]);
  t.actor = winner.id;
  t.pending = [winner.id];
  emit(s, { k: 'auction', p: winner.id, amount: best[1] });
  log(s, winner, `забирает право на сделку за ${M(best[1])}`, 'good');
}

// ─── Действия игрока ─────────────────────────────────────────────────────────

const int = (n: unknown, min: number, max: number): number => {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) fail('Неверное число.');
  return n as number;
};

/** Меняет партию на месте. Ошибки бросает до первых изменений. */
export function mutate(s: GameState, id: PlayerId, a: Action): void {
  if (s.phase !== 'play') fail('Партия сейчас не идёт.');
  const p = player(s, id);
  if (p.left) fail('Вы вышли из партии.');
  const t = s.turn;
  const mine = t.player === id;
  const need = (stage: Turn['stage'], who: PlayerId = t.player) => {
    if (t.stage !== stage || who !== id) fail('Сейчас это сделать нельзя.');
  };
  const awaited = (stage: Turn['stage']) => {
    if (t.stage !== stage || !t.pending.includes(id)) fail('Сейчас это сделать нельзя.');
  };

  switch (a.t) {
    case 'roll':
      need('roll');
      if (p.cash < 0) fail('Сначала выйдите из минуса.');
      return roll(s, p, a.dice);

    case 'cross': {
      if (!mine || (t.stage !== 'roll' && t.stage !== 'end')) fail('Подняться в Сити можно только в свой ход.');
      if (p.track !== 'valley') fail('Вы уже в Сити.');
      if (!finance(s, p).free) fail('Пассивный доход пока меньше расходов.');
      if (p.cash < 0) fail('Сначала выйдите из минуса.');
      const income = plateauIncome(s, p);
      const percent = Math.round(finance(s, p).freedom * 100);
      p.stats.crossedOnTurn = p.stats.turns;
      p.stats.passive.push(finance(s, p).passive);
      emit(s, { k: 'cross', p: id });
      log(s, p, `поднимается в Сити со свободой ${percent}%`, 'good');
      if (s.settings.mode === 'short') return finish(s, p);
      p.track = 'plateau';
      p.pos = 0;
      p.plateau = { income, base: income, projects: [] };
      p.stocks = {};
      p.holdings = [];
      p.loan = 0;
      p.insured = false;
      p.skip = 0;
      p.freeDice = 0;
      s.offers = s.offers.filter((o) => o.from !== id && o.to !== id);
      pay(s, p, income);
      result(s, 'good', `Доход в Сити ${M(income)} в месяц. Ваша башня: «${peakById(p.peakId).name}».`);
      return;
    }

    case 'deck': {
      need('chooseDeck');
      if (a.deck !== 'small' && a.deck !== 'big') fail('Нет такой колоды.');
      if (hasSkill(p, 'analysis')) {
        const notice = (cid: string) => cardById(cid).type === 'notice';
        const first = draw(s, a.deck, notice);
        const second = draw(s, a.deck, notice);
        t.choices = [first, second];
        t.card = { deck: a.deck, id: first };
        t.stage = 'pickCard';
        return;
      }
      return showDeal(s, a.deck, draw(s, a.deck));
    }

    case 'pick': {
      need('pickCard');
      const i = int(a.index, 0, 1);
      const deck = t.card!.deck as 'small' | 'big';
      const chosen = t.choices[i];
      s.discards[deck].push(t.choices[1 - i]);
      t.choices = [];
      return showDeal(s, deck, chosen);
    }

    case 'buy': {
      awaited('deal');
      if (t.actor !== id) fail('Решение принимает другой игрок.');
      const card = cardById(t.card!.id);
      if (card.type === 'stock') {
        const qty = int(a.qty, 1, 1_000_000);
        const cost = qty * card.price;
        if (cost > p.cash) fail('Не хватает денег.');
        const lot = p.stocks[card.ticker] ?? { qty: 0, cost: 0 };
        p.stocks[card.ticker] = { qty: lot.qty + qty, cost: lot.cost + cost };
        p.stats.deals++;
        pay(s, p, -cost);
        log(s, p, `покупает акции «${TICKERS[card.ticker].name}»: ${qty} шт. по ${M(card.price)}`);
        return;
      }
      if (card.type === 'asset') {
        const partners = partnersIn(t.pool);
        const share = 100 - takenShare(t.pool);
        const own = holdingFor(s, p, card, `h${s.nextId}`, share);
        if (own.down > p.cash) fail(partners.length ? 'Не хватает на вашу часть взноса.' : 'Не хватает на первый взнос.');
        s.nextId++;
        if (!partners.length) {
          p.holdings.push(own);
          p.stats.deals++;
          pay(s, p, -own.down);
          log(s, p, `покупает «${card.title}»: взнос ${M(own.down)}, поток ${M(own.flow)}`, 'good');
          result(s, 'good', `Сделка закрыта. Взнос ${M(own.down)}, поток ${M(own.flow)} в месяц.`);
          return settle(s, id);
        }
        const deal = `d${s.nextId++}`;
        p.holdings.push({ ...own, deal });
        p.stats.deals++;
        pay(s, p, -own.down);
        for (const [pid, part] of partners) {
          const o = player(s, pid);
          o.holdings.push({ ...holdingFor(s, o, card, `h${s.nextId++}`, part), down: t.pool!.paid[pid], deal });
          o.stats.deals++;
        }
        const list = [[id, share] as const, ...partners].map(([pid, part]) => `${player(s, pid).name} ${part}%`).join(', ');
        t.pool = null;
        log(s, null, `«${card.title}» куплено вместе: ${list}`, 'good');
        result(s, 'good', `Куплено вместе: ${list}.`);
        return settle(s, id);
      }
      if (card.type === 'gamble') {
        if (card.cost > p.cash) fail('Не хватает денег.');
        pay(s, p, -card.cost);
        const d = die(s);
        const won = d >= card.need;
        t.gamble = { die: d, won };
        p.stats.deals++;
        emit(s, { k: 'gamble', p: id, die: d, won });
        if (won) pay(s, p, card.win);
        result(s, won ? 'good' : 'bad', won ? `Выпало ${d}. Получилось! Возвращается ${M(card.win)}.` : `Выпало ${d}. Не вышло, ${M(card.cost)} потеряны.`);
        log(s, p, won ? `рискует и получает ${M(card.win)}` : `рискует и теряет ${M(card.cost)}`, won ? 'good' : 'bad');
        return settle(s, id);
      }
      return fail('Это нельзя купить.');
    }

    case 'pass': {
      awaited('deal');
      if (t.actor !== id) fail('Решение принимает другой игрок.');
      const card = cardById(t.card!.id);
      if (card.type === 'stock') fail('Нажмите «Готово».');
      const back = partnersIn(t.pool).length > 0;
      refundPool(s);
      log(s, p, `отказывается от сделки «${card.title}»`);
      result(s, 'plain', back ? 'Сделка не состоялась, взносы вернулись партнёрам.' : 'Сделка уходит другим людям.');
      return settle(s, id);
    }

    case 'auction': {
      awaited('deal');
      const card = cardById(t.card!.id);
      if (card.type !== 'asset') fail('На торги выставляют только имущество.');
      if (!mine || t.actor !== id || t.auctioned) fail('Торги уже прошли.');
      if (partnersIn(t.pool).length) fail('Партнёры уже внесли деньги за эту сделку.');
      const min = int(a.min, 0, 1_000_000);
      const others = inValley(s).filter((o) => o.id !== id && o.cash >= Math.max(min, 1));
      if (others.length === 0) fail('Сейчас некому предложить сделку.');
      t.auction = { min, bids: {} };
      t.stage = 'auction';
      t.pending = others.map((o) => o.id);
      log(s, p, 'выставляет сделку на торги');
      return;
    }

    case 'bid': {
      awaited('auction');
      const amount = int(a.amount, 0, 1_000_000);
      if (amount > 0) {
        if (amount < t.auction!.min) fail('Ставка меньше начальной.');
        if (amount > p.cash) fail('Не хватает денег.');
      }
      t.auction!.bids[id] = amount;
      t.pending = t.pending.filter((x) => x !== id);
      if (t.pending.length === 0) closeAuction(s);
      return;
    }

    case 'invite': {
      awaited('deal');
      const card = cardById(t.card!.id);
      if (card.type !== 'asset') return fail('Вместе покупают только имущество.');
      if (t.actor !== id) fail('Решение принимает другой игрок.');
      if (t.pool) fail('Партнёров по этой сделке вы уже звали.');
      const keep = int(a.keep, SHARE_STEP, 100 - SHARE_STEP);
      if (keep % SHARE_STEP) fail(`Доля должна делиться на ${SHARE_STEP}%.`);
      if (!Array.isArray(a.to)) fail('Выберите партнёров.');
      const guests = s.players.filter((o) => o.id !== id && a.to.includes(o.id) && canJoin(s, o, card));
      if (guests.length === 0) fail('Выберите партнёров, которым хватит денег хотя бы на малую долю.');
      t.pool = { invited: guests.map((o) => o.id), keep, shares: {}, paid: {} };
      t.stage = 'partners';
      t.pending = [...t.pool.invited];
      log(s, p, `зовёт купить «${card.title}» вместе: ${guests.map((o) => o.name).join(', ')}`);
      return;
    }

    case 'join': {
      awaited('partners');
      const pool = t.pool!;
      const card = cardById(t.card!.id) as AssetCard;
      const share = int(a.share, 0, 100);
      const loan = a.loan === undefined ? 0 : int(a.loan, LOAN_STEP, 10_000_000);
      if (share % SHARE_STEP) fail(`Доля должна делиться на ${SHARE_STEP}%.`);
      if (share > freeShare(pool)) fail(`Осталось только ${freeShare(pool)}%.`);
      if (share > 0) {
        const down = downFor(s, p, card, share);
        if (down > p.cash + loan) fail('Не хватает денег на эту долю.');
        if (loan) borrow(s, p, loan);
        pay(s, p, -down);
        pool.paid[id] = down;
        log(s, p, `берёт долю ${share}% и вносит ${M(down)}`, 'good');
      } else log(s, p, 'отказывается от доли');
      pool.shares[id] = share;
      t.pending = t.pending.filter((x) => x !== id);
      if (t.pending.length === 0 || freeShare(pool) < SHARE_STEP) closeInvite(s);
      return;
    }

    case 'closeInvite':
      if (t.stage !== 'partners' || t.actor !== id) fail('Сейчас это сделать нельзя.');
      return closeInvite(s);

    case 'vote': {
      awaited('market');
      const h = p.holdings.find((x) => x.deal && x.deal === a.deal) ?? fail('Это имущество уже не ваше.');
      if (buyerPrice(s, p, h, marketEffect(s)!) === null) fail('Покупателю нужно другое.');
      const votes = ((t.votes ??= {})[a.deal] ??= {});
      const before = votes[id];
      votes[id] = a.yes === true;
      if (tally(s, a.deal).passed) {
        const short = shortOf(s, a.deal);
        if (short) {
          if (before === undefined) delete votes[id];
          else votes[id] = before;
          fail(short.id === id ? 'Цена не покроет вашу часть долга.' : `Цена не покроет долг игрока ${short.name}, продать нельзя.`);
        }
        return sellShared(s, a.deal);
      }
      log(s, p, a.yes ? `за продажу «${h.title}», доля ${shareOf(h)}%` : `против продажи «${h.title}», доля ${shareOf(h)}%`);
      if (!undecided(s, p)) settle(s, id);
      return;
    }

    case 'sellStock': {
      awaited('deal');
      const card = cardById(t.card!.id);
      if (card.type !== 'stock') return fail('Сейчас акции не продаются.');
      const lot = p.stocks[card.ticker];
      if (!lot) return fail('У вас нет этих акций.');
      const qty = int(a.qty, 1, lot.qty);
      const basis = Math.round((lot.cost * qty) / lot.qty);
      if (qty === lot.qty) delete p.stocks[card.ticker];
      else p.stocks[card.ticker] = { qty: lot.qty - qty, cost: lot.cost - basis };
      const gain = qty * card.price;
      p.stats.earnedOnSales += gain - basis;
      pay(s, p, gain);
      log(s, p, `продаёт акции «${TICKERS[card.ticker].name}»: ${qty} шт. за ${M(gain)}`, gain >= basis ? 'good' : 'bad');
      return;
    }

    case 'sell': {
      awaited('market');
      const card = cardById(t.card!.id);
      if (card.type !== 'market' && card.type !== 'notice') return fail('Сейчас нет покупателя.');
      const h = p.holdings.find((x) => x.id === a.holdingId) ?? fail('Это имущество уже не ваше.');
      const price = buyerPrice(s, p, h, card.effect);
      if (price === null) return fail('Покупателю нужно другое.');
      if (h.deal) fail('Общее имущество продают голосованием.');
      const net = price - h.debt;
      if (p.cash + net < 0) fail('Цена не покроет ипотеку за этот объект.');
      dropHolding(s, p, h);
      p.stats.earnedOnSales += net - h.down;
      pay(s, p, net);
      log(s, p, `продаёт «${h.title}» и получает ${M(net)}`, net >= h.down ? 'good' : 'bad');
      if (!undecided(s, p)) settle(s, id);
      return;
    }

    case 'done':
      if (t.stage === 'market') {
        awaited('market');
        // Кто закрыл карточку молча, тот против продажи общего имущества.
        const effect = marketEffect(s)!;
        for (const h of p.holdings) {
          if (h.deal && buyerPrice(s, p, h, effect) !== null) ((t.votes ??= {})[h.deal] ??= {})[id] ??= false;
        }
      } else {
        awaited('deal');
        if (cardById(t.card!.id).type !== 'stock') fail('Сначала решите, что делать со сделкой.');
      }
      return settle(s, id);

    case 'want': {
      need('want');
      const card = cardById(t.card!.id) as WantCard;
      if (card.type === 'accident') {
        const free = p.insured || (card.repair && hasPerk(p, 'handy'));
        if (free) result(s, 'good', p.insured ? 'Страховка всё покрыла.' : 'Починили своими руками, бесплатно.');
        else {
          pay(s, p, -card.cost);
          result(s, 'bad', `Непредвиденный расход ${M(card.cost)}.`);
        }
        log(s, p, free ? `«${card.title}»: обходится без расходов` : `«${card.title}»: платит ${M(card.cost)}`, free ? 'good' : 'bad');
      } else if (card.type === 'tempt') {
        const cost = temptCost(p, card.cost);
        if (a.how === 'will') {
          if (p.will < 1) fail('Воля закончилась.');
          p.will--;
          p.stats.refused++;
          result(s, 'good', 'Соблазн прошёл мимо. Минус одна воля.');
          log(s, p, `проходит мимо соблазна «${card.title}»`, 'good');
        } else if (a.how === 'credit') {
          p.debts.card.principal += cost;
          p.debts.card.payment += creditPayment(cost);
          p.stats.wantsSpent += cost;
          result(s, 'bad', `Покупка на кредитку: долг ${M(cost)}, платёж больше на ${M(creditPayment(cost))} в месяц.`);
          log(s, p, `берёт на кредитку «${card.title}»`, 'bad');
        } else if (a.how === 'cash') {
          if (cost > p.cash) fail('Не хватает денег. Можно взять на кредитку.');
          pay(s, p, -cost);
          p.stats.wantsSpent += cost;
          result(s, 'plain', `Куплено за ${M(cost)}. Радость есть, денег меньше.`);
          log(s, p, `покупает «${card.title}» за ${M(cost)}`);
        } else fail('Нет такого варианта.');
      } else fail('Выберите вариант.');
      t.stage = 'end';
      return;
    }

    case 'option': {
      const card = t.card ? cardById(t.card.id) : null;
      if (t.stage === 'want' && mine && card?.type === 'choice') {
        const i = int(a.index, 0, card.options.length - 1);
        const o = card.options[i];
        if (!canChoose(p, card, i)) fail((o.will ?? 0) < 0 ? 'Не хватает воли.' : 'Не хватает денег.');
        p.will = Math.max(0, Math.min(MAX_WILL, p.will + (o.will ?? 0)));
        p.skip += o.skip ?? 0;
        p.living = Math.max(0, p.living + (o.living ?? 0));
        p.salary += o.salary ?? 0;
        pay(s, p, o.cash ?? 0);
        const good = (o.cash ?? 0) > 0 || (o.will ?? 0) > 0 || (o.salary ?? 0) > 0 || (o.living ?? 0) < 0;
        result(s, good ? 'good' : 'plain', `Решение: ${o.label.toLowerCase()}.`);
        log(s, p, `«${card.title}»: ${o.label.toLowerCase()}`);
        t.stage = 'end';
        return;
      }
      if (t.stage === 'event' && mine && card?.type === 'event') {
        const o = card.options[int(a.index, 0, card.options.length - 1)];
        const side = p.plateau!;
        const cash = Math.round((side.income * (o.cashPct ?? 0)) / 100);
        if (o.flowPct && cash < 0 && p.cash + cash < 0) fail('Не хватает денег.');
        const change = Math.max(-p.cash, cash);
        const flow = Math.round((side.income * (o.flowPct ?? 0)) / 100 / 100) * 100;
        side.income += flow;
        p.skip += o.skip ?? 0;
        p.freeDice += o.dice ?? 0;
        pay(s, p, change);
        const parts = [change ? `деньги ${M(change)}` : '', flow ? `доход ${M(flow)} в месяц` : '', o.skip ? 'пропуск хода' : ''].filter(Boolean).join(', ');
        result(s, change < 0 || o.skip ? 'bad' : change > 0 || flow > 0 || o.dice ? 'good' : 'plain', parts ? `${o.label}: ${parts}.` : `${o.label}.`);
        log(s, p, `«${card.title}»: ${o.label.toLowerCase()}`);
        t.stage = 'end';
        return;
      }
      return fail('Сейчас это сделать нельзя.');
    }

    case 'learn': {
      need('school');
      if (a.skill === null) {
        result(s, 'plain', 'Учёба подождёт.');
      } else {
        if (!SKILL_IDS.includes(a.skill)) fail('Нет такого навыка.');
        if (hasSkill(p, a.skill)) fail('Этот навык уже есть.');
        const price = skillPrice(p);
        if (price > p.cash) fail('Не хватает денег на обучение.');
        p.skills.push(a.skill);
        pay(s, p, -price);
        result(s, 'good', `Новый навык «${SKILLS[a.skill].title}». ${SKILLS[a.skill].text}`);
        log(s, p, `осваивает навык «${SKILLS[a.skill].title}»`, 'good');
      }
      t.stage = 'end';
      return;
    }

    case 'donate': {
      if (!mine || (t.stage !== 'rest' && t.stage !== 'fund')) fail('Сейчас это сделать нельзя.');
      if (a.yes) {
        const sum = donationFor(s, p);
        if (sum > p.cash) fail('Не хватает денег.');
        pay(s, p, -sum);
        p.freeDice = DONATION_TURNS;
        p.stats.donated += sum;
        result(s, 'good', `Помощь дошла: ${M(sum)}. Три хода вы сами выбираете, сколько кубиков бросать.`);
        log(s, p, `помогает другим и отдаёт ${M(sum)}`, 'good');
      } else result(s, 'plain', t.stage === 'rest' ? 'Отдохнули и идём дальше. Плюс одна воля.' : 'В другой раз.');
      t.stage = 'end';
      return;
    }

    case 'loan':
      return borrow(s, p, a.amount);

    case 'repay': {
      if (p.track !== 'valley') fail('В Сити долгов нет.');
      if (a.debt === 'loan') {
        const amount = int(a.amount, 1, p.loan);
        if (amount > p.cash) fail('Не хватает денег.');
        p.loan -= amount;
        pay(s, p, -amount);
        log(s, p, p.loan ? `гасит часть кредита: ${M(amount)}` : 'полностью гасит кредит банка', 'good');
        return;
      }
      if (!['home', 'study', 'car', 'card'].includes(a.debt)) fail('Нет такого долга.');
      const d = p.debts[a.debt];
      if (!d.principal) fail('Этот долг уже закрыт.');
      if (d.principal > p.cash) fail('Такой долг закрывают целиком, а денег не хватает.');
      const sum = d.principal;
      p.debts[a.debt] = { principal: 0, payment: 0 };
      pay(s, p, -sum);
      const names = { home: 'ипотеку', study: 'кредит на учёбу', car: 'автокредит', card: 'кредитку' };
      log(s, p, `закрывает ${names[a.debt]}`, 'good');
      return;
    }

    case 'insure': {
      if (p.track !== 'valley' || hasPerk(p, 'immune')) fail('Страховка вам не нужна.');
      if (mine && t.stage !== 'roll' && t.stage !== 'end') fail('Сначала решите, что делать с карточкой.');
      if (a.on === p.insured) return;
      if (a.on) {
        const fee = insuranceFee(p);
        if (fee > p.cash) fail('Не хватает денег на первый взнос.');
        p.insured = true;
        pay(s, p, -fee);
        log(s, p, 'оформляет страховку');
      } else {
        p.insured = false;
        log(s, p, 'отказывается от страховки');
      }
      return;
    }

    case 'dump': {
      if (p.cash >= 0) fail('Срочный выкуп доступен, только если вы в минусе.');
      const h = p.holdings.find((x) => x.id === a.holdingId) ?? fail('Это имущество уже не ваше.');
      dropHolding(s, p, h);
      pay(s, p, dumpPrice(h));
      log(s, p, `срочно отдаёт банку ${named(h)} за ${M(dumpPrice(h))}`, 'bad');
      return;
    }

    case 'dumpStock': {
      if (p.cash >= 0) fail('Срочный выкуп доступен, только если вы в минусе.');
      if (!TICKER_IDS.includes(a.ticker)) fail('Нет таких акций.');
      const lot = p.stocks[a.ticker] ?? fail('У вас нет этих акций.');
      const qty = int(a.qty, 1, lot.qty);
      const basis = Math.round((lot.cost * qty) / lot.qty);
      if (qty === lot.qty) delete p.stocks[a.ticker];
      else p.stocks[a.ticker] = { qty: lot.qty - qty, cost: lot.cost - basis };
      pay(s, p, qty * dumpStockPrice(s.quotes, a.ticker));
      log(s, p, `срочно продаёт акции «${TICKERS[a.ticker].name}»`, 'bad');
      return;
    }

    case 'bankrupt': {
      if (p.cash >= 0) fail('Вы не в минусе.');
      if (p.cash + rescueValue(s, p) >= 0) fail('Ещё можно выбраться: возьмите кредит или продайте имущество.');
      p.stocks = {};
      p.holdings = [];
      s.offers = s.offers.filter((o) => o.from !== id);
      p.loan = 0;
      p.debts.card = { principal: 0, payment: 0 };
      p.debts.car = { principal: 0, payment: 0 };
      if (!hasPerk(p, 'immune')) p.insured = false;
      p.skip += 1;
      p.stats.bankruptcies++;
      pay(s, p, -p.cash + Math.round(p.salary / 2));
      emit(s, { k: 'bankrupt', p: id });
      log(s, p, 'начинает заново: имущество ушло банку, мелкие долги списаны', 'bad');
      return;
    }

    case 'give': {
      const amount = int(a.amount, 1, 10_000_000);
      const to = player(s, a.to);
      if (to.id === id || to.left) fail('Выберите другого игрока.');
      if (to.track !== p.track) fail('Переводить деньги можно только на своём кольце.');
      if (amount > p.cash) fail('Не хватает денег.');
      pay(s, p, -amount);
      pay(s, to, amount);
      log(s, p, `переводит ${M(amount)} игроку ${to.name}`);
      return;
    }

    case 'offer': {
      const to = player(s, a.to);
      if (to.id === id || to.left || to.track !== 'valley' || p.track !== 'valley') fail('Этому игроку продать нельзя.');
      const h = p.holdings.find((x) => x.id === a.holdingId) ?? fail('Это имущество уже не ваше.');
      const price = int(a.price, 0, 10_000_000);
      s.offers = s.offers.filter((o) => o.holdingId !== h.id);
      s.offers.push({ id: `o${s.nextId++}`, from: id, to: to.id, holdingId: h.id, price });
      log(s, p, `предлагает ${named(h)} игроку ${to.name} за ${M(price)}`);
      return;
    }

    case 'offerReply': {
      const o = s.offers.find((x) => x.id === a.id) ?? fail('Предложение уже не действует.');
      if (o.from === id && !a.accept) {
        s.offers = s.offers.filter((x) => x.id !== o.id);
        return;
      }
      if (o.to !== id) fail('Это предложение не вам.');
      const from = player(s, o.from);
      if (!a.accept) {
        s.offers = s.offers.filter((x) => x.id !== o.id);
        log(s, p, `отказывается от предложения игрока ${from.name}`);
        return;
      }
      const h = from.holdings.find((x) => x.id === o.holdingId) ?? fail('Предложение уже не действует.');
      if (o.price > p.cash) fail('Не хватает денег.');
      s.offers = s.offers.filter((x) => x.id !== o.id);
      dropHolding(s, from, h);
      from.stats.earnedOnSales += o.price - h.down;
      receive(s, p, { ...h, down: o.price });
      p.stats.deals++;
      pay(s, p, -o.price);
      pay(s, from, o.price);
      log(s, p, `покупает ${named(h)} у игрока ${from.name} за ${M(o.price)}`, 'good');
      recount(s);
      return;
    }

    case 'invest': {
      need('project');
      const card = cardById(t.card!.id);
      if (card.type !== 'project') return fail('Это не проект.');
      if (card.cost > p.cash) fail('Не хватает денег на проект.');
      pay(s, p, -card.cost);
      p.stats.deals++;
      if (card.need) {
        const d = die(s);
        const won = d >= card.need;
        t.gamble = { die: d, won };
        emit(s, { k: 'gamble', p: id, die: d, won });
        if (!won) {
          result(s, 'bad', `Выпало ${d}, нужно было от ${card.need}. Вложение потеряно.`);
          log(s, p, `рискует с проектом «${card.title}» и теряет ${M(card.cost)}`, 'bad');
          t.stage = 'end';
          return;
        }
      }
      p.plateau!.projects.push({ id: card.id, title: card.title, flow: card.flow, cost: card.cost });
      p.plateau!.income += card.flow;
      result(s, 'good', `Проект запущен. Доход в Сити вырос до ${M(p.plateau!.income)}.`);
      log(s, p, `запускает проект «${card.title}», доход растёт на ${M(card.flow)}`, 'good');
      t.stage = 'end';
      return;
    }

    case 'claim': {
      need('peak');
      if (p.cash < PEAK_COST) fail('Пока не хватает денег.');
      pay(s, p, -PEAK_COST);
      log(s, p, `на вершине башни «${peakById(p.peakId).name}»: ${peakById(p.peakId).dream}`, 'good');
      return finish(s, p);
    }

    case 'slide': {
      need('slide');
      const side = p.plateau!;
      if (a.how === 'pay') {
        const sum = Math.round(side.income * 0.5);
        if (sum > p.cash) fail('Не хватает денег.');
        pay(s, p, -sum);
        result(s, 'bad', `Аварийная бригада успела. Это стоило ${M(sum)}.`);
        log(s, p, `спасает проекты от блэкаута за ${M(sum)}`);
      } else if (a.how === 'lose') {
        const weakest = [...side.projects].sort((x, y) => x.flow - y.flow)[0];
        side.projects = side.projects.filter((x) => x !== weakest);
        side.income -= weakest.flow;
        result(s, 'bad', `Без света закрылся проект «${weakest.title}».`);
        log(s, p, `теряет в блэкауте проект «${weakest.title}»`, 'bad');
      } else fail('Нет такого варианта.');
      t.stage = 'end';
      return;
    }

    case 'endTurn': {
      if (!mine) fail('Сейчас ходит другой игрок.');
      if (t.stage === 'project' || t.stage === 'peak') {
        // Отказ от проекта или подъёма на вершину.
        if (t.stage === 'peak') {
          landPlateau(s, p);
          return;
        }
        result(s, 'plain', 'Проект подождёт другого случая.');
        t.stage = 'end';
        return;
      }
      need('end');
      const broke = s.players.find((o) => !o.left && o.cash < 0);
      if (broke) fail(broke.id === id ? 'Сначала выйдите из минуса.' : `Ждём: ${broke.name} выходит из минуса.`);
      if (p.track === 'valley') {
        p.stats.passive.push(finance(s, p).passive);
      }
      return nextTurn(s);
    }

    default:
      return fail('Неизвестное действие.');
  }
}

/** Можно ли выбрать вариант на развилке. Самый дешёвый доступен всегда, чтобы не застрять. */
export function canChoose(p: Player, card: Extract<WantCard, { type: 'choice' }>, i: number): boolean {
  const o = card.options[i];
  if ((o.will ?? 0) < 0 && p.will < 1) return false;
  const cash = o.cash ?? 0;
  if (cash >= 0 || p.cash + cash >= 0) return true;
  return cash === Math.max(...card.options.map((x) => x.cash ?? 0));
}

/** Кого сейчас ждёт игра. */
export function waitingFor(s: GameState | PublicState): PlayerId[] {
  if (s.phase !== 'play') return [];
  const t = s.turn;
  if (t.stage === 'deal' || t.stage === 'market' || t.stage === 'auction' || t.stage === 'partners') return t.pending;
  if (t.stage === 'end' || t.stage === 'roll') {
    const broke = s.players.filter((p) => !p.left && p.cash < 0).map((p) => p.id);
    if (broke.length) return broke;
  }
  return [t.player];
}

/** Безопасная версия: при ошибке исходная партия не меняется. */
export function apply(s: GameState, id: PlayerId, a: Action): GameState {
  const next = structuredClone(s);
  mutate(next, id, a);
  next.version = s.version + 1;
  return next;
}

/** Что можно показать игроку. Чужие ставки и карточки на выбор скрыты. */
export function publicView(s: GameState, viewer: PlayerId | null): PublicState {
  const { rng: _r, decks: _d, discards: _x, nextId: _n, ...rest } = s;
  const t = rest.turn;
  const turn: Turn = { ...t };
  if (t.auction) {
    const bids: Record<PlayerId, number> = {};
    for (const [who, v] of Object.entries(t.auction.bids)) if (who === viewer) bids[who] = v;
    turn.auction = { min: t.auction.min, bids };
  }
  if (t.stage === 'pickCard' && viewer !== t.player) {
    turn.choices = [];
    turn.card = null;
  }
  return { ...rest, turn };
}

export const isAsset = (c: { type: string }): c is AssetCard => c.type === 'asset';
