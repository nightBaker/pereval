/** Общие типы игры. Здесь нет ничего, что зависит от браузера или Node. */

export type PlayerId = string;

// ─── Поле ────────────────────────────────────────────────────────────────────

export type ValleySpace = 'pay' | 'deal' | 'want' | 'market' | 'school' | 'rest' | 'family' | 'storm';
export type PlateauSpace = 'income' | 'peak' | 'project' | 'event' | 'slide' | 'audit' | 'fund';
export type TrackId = 'valley' | 'plateau';

// ─── Имущество ───────────────────────────────────────────────────────────────

export type Ticker = 'SOYKA' | 'GRIB' | 'LUNA' | 'KEDR';

export type AssetKind =
  | 'garage'
  | 'studio'
  | 'flat'
  | 'house'
  | 'land'
  | 'building'
  | 'shop'
  | 'kiosk'
  | 'business';

export interface Holding {
  id: string;
  cardId: string;
  kind: AssetKind;
  title: string;
  price: number;
  down: number;
  debt: number;
  flow: number;
  units: number;
  /** Доля в процентах, если имущество купили вместе. Деньги выше посчитаны уже на эту долю. */
  share?: number;
  /** Номер общей покупки: одинаковый у всех партнёров. */
  deal?: string;
}

export interface StockLot {
  qty: number;
  /** Сколько всего заплачено за текущий пакет. */
  cost: number;
}

// ─── Карточки ────────────────────────────────────────────────────────────────

export type DeckId = 'small' | 'big' | 'market' | 'want' | 'project' | 'event';

interface CardBase {
  id: string;
  title: string;
  text: string;
}

export interface StockCard extends CardBase {
  type: 'stock';
  ticker: Ticker;
  price: number;
}

export interface AssetCard extends CardBase {
  type: 'asset';
  kind: AssetKind;
  price: number;
  down: number;
  flow: number;
  units?: number;
}

export interface GambleCard extends CardBase {
  type: 'gamble';
  cost: number;
  /** Минимальное значение на кубике, при котором ставка выигрывает. */
  need: number;
  win: number;
}

export interface NoticeCard extends CardBase {
  type: 'notice';
  effect: MarketEffect;
}

export type MarketEffect =
  | { do: 'buyer'; kind: AssetKind; offer: number; perUnit?: boolean }
  | { do: 'premium'; kind: AssetKind; pct: number }
  | { do: 'rent'; kind: AssetKind; add: number }
  | { do: 'repair'; kind: AssetKind; cost: number }
  | { do: 'split'; ticker: Ticker; ratio: number }
  | { do: 'dividend'; ticker: Ticker; perShare: number }
  | { do: 'salary'; pct: number }
  | { do: 'living'; pct: number }
  | { do: 'weather'; to: WeatherId }
  | { do: 'will'; add: number };

export interface MarketCard extends CardBase {
  type: 'market';
  effect: MarketEffect;
}

export interface ChoiceOption {
  label: string;
  hint?: string;
  cash?: number;
  will?: number;
  skip?: number;
  /** Изменение ежемесячных расходов на жизнь. */
  living?: number;
  /** Изменение зарплаты. */
  salary?: number;
}

export type WantCard =
  | (CardBase & { type: 'tempt'; cost: number })
  | (CardBase & { type: 'accident'; cost: number; repair?: boolean })
  | (CardBase & { type: 'choice'; options: ChoiceOption[] });

export interface ProjectCard extends CardBase {
  type: 'project';
  cost: number;
  flow: number;
  /** Если задано, после оплаты бросают кубик: нужно не меньше этого числа. */
  need?: number;
}

export interface PlateauEventCard extends CardBase {
  type: 'event';
  /** Доли месячного дохода на плато. */
  options: { label: string; hint?: string; cashPct?: number; flowPct?: number; dice?: number; skip?: number }[];
}

export type AnyCard =
  | StockCard
  | AssetCard
  | GambleCard
  | NoticeCard
  | MarketCard
  | WantCard
  | ProjectCard
  | PlateauEventCard;

// ─── Персонажи ───────────────────────────────────────────────────────────────

export type DebtId = 'home' | 'study' | 'car' | 'card';
export type SkillId = 'talks' | 'analysis' | 'books' | 'restraint';

export type PerkId =
  | 'shortcut'
  | 'immune'
  | 'scholar'
  | 'handy'
  | 'cook'
  | 'freelance'
  | 'skill'
  | 'network'
  | 'engineer'
  | 'trusted';

export interface Debt {
  principal: number;
  payment: number;
}

export interface Profession {
  id: string;
  title: string;
  salary: number;
  taxes: number;
  living: number;
  childCost: number;
  savings: number;
  debts: Record<DebtId, Debt>;
  perk: PerkId;
  perkTitle: string;
  perkText: string;
  startSkill?: SkillId;
}

export interface Peak {
  id: string;
  /** Название вершины на карте. */
  name: string;
  /** Мечта, которая ждёт на вершине. */
  dream: string;
  text: string;
  height: number;
}

// ─── Погода ──────────────────────────────────────────────────────────────────

export type WeatherId = 'clear' | 'tailwind' | 'fog' | 'ice' | 'thaw' | 'rain' | 'heat';

export interface WeatherDef {
  id: WeatherId;
  title: string;
  text: string;
  /** Ставка банка в месяц. */
  rate: number;
  /** Множитель цены, которую платят покупатели. */
  buyers: number;
  /** Множитель первого взноса. */
  down: number;
  /** Множитель расходов на жизнь. */
  living: number;
}

// ─── Игрок ───────────────────────────────────────────────────────────────────

export interface PlateauSide {
  /** Ежемесячный доход на плато. */
  income: number;
  /** Доход в момент выхода на плато. */
  base: number;
  projects: { id: string; title: string; flow: number; cost: number }[];
}

export interface PlayerStats {
  turns: number;
  deals: number;
  earnedOnSales: number;
  interestPaid: number;
  wantsSpent: number;
  refused: number;
  donated: number;
  bankruptcies: number;
  /** Пассивный доход в конце каждого своего хода. */
  passive: number[];
  crossedOnTurn: number | null;
}

export interface Player {
  id: PlayerId;
  name: string;
  color: number;
  bot: boolean;
  /** Ходит автопилот: игрок отошёл или отключился. */
  auto: boolean;
  ready: boolean;
  left: boolean;
  professionId: string | null;
  peakId: string;

  track: TrackId;
  pos: number;
  cash: number;
  salary: number;
  taxes: number;
  living: number;
  childCost: number;
  children: number;
  debts: Record<DebtId, Debt>;
  loan: number;
  insured: boolean;
  will: number;
  skills: SkillId[];
  stocks: Partial<Record<Ticker, StockLot>>;
  holdings: Holding[];
  skip: number;
  /** Сколько ближайших ходов можно выбирать число кубиков. */
  freeDice: number;
  plateau: PlateauSide | null;
  stats: PlayerStats;
}

// ─── Ход ─────────────────────────────────────────────────────────────────────

export type Stage =
  | 'roll'
  | 'chooseDeck'
  | 'pickCard'
  | 'deal'
  | 'auction'
  | 'partners'
  | 'market'
  | 'want'
  | 'school'
  | 'rest'
  | 'project'
  | 'peak'
  | 'event'
  | 'slide'
  | 'fund'
  | 'end';

export type Tone = 'good' | 'bad' | 'plain';

export interface TurnResult {
  tone: Tone;
  text: string;
}

/** Приглашение купить имущество вместе. */
export interface Pool {
  invited: PlayerId[];
  /** Сколько процентов организатор в любом случае оставляет себе. */
  keep: number;
  /** Кто какую долю взял, 0 означает отказ. */
  shares: Record<PlayerId, number>;
  /** Уже внесённые деньги. Вернутся, если сделка не состоится. */
  paid: Record<PlayerId, number>;
}

export interface Turn {
  no: number;
  player: PlayerId;
  stage: Stage;
  dice: number[];
  /** Карточка на столе. */
  card: { deck: DeckId; id: string } | null;
  /** Карточки на выбор при навыке «Аналитика». */
  choices: string[];
  /** Кто принимает решение по карточке (обычно тот, кто ходит). */
  actor: PlayerId;
  /** Кто ещё должен ответить. */
  pending: PlayerId[];
  auction: { min: number; bids: Record<PlayerId, number> } | null;
  /** Торги по этой карточке уже были, второй раз их не объявить. */
  auctioned: boolean;
  /** Совместная покупка по этой карточке. */
  pool?: Pool | null;
  /** Голоса партнёров о продаже общего имущества: номер покупки, игрок, согласен ли. */
  votes?: Record<string, Record<PlayerId, boolean>>;
  /** Бросок по рискованной карточке. */
  gamble: { die: number; won: boolean } | null;
  result: TurnResult | null;
  /** Во время этого движения игрок дошёл до своей вершины. */
  reachedPeak: boolean;
}

// ─── События для анимации и журнал ───────────────────────────────────────────

export type GameEvent = { seq: number } & (
  | { k: 'turn'; p: PlayerId }
  | { k: 'roll'; p: PlayerId; dice: number[] }
  | { k: 'move'; p: PlayerId; track: TrackId; path: number[] }
  | { k: 'money'; p: PlayerId; amount: number }
  | { k: 'card'; deck: DeckId; id: string }
  | { k: 'gamble'; p: PlayerId; die: number; won: boolean }
  | { k: 'auction'; p: PlayerId | null; amount: number }
  | { k: 'weather'; id: WeatherId }
  | { k: 'cross'; p: PlayerId }
  | { k: 'bankrupt'; p: PlayerId }
  | { k: 'win'; p: PlayerId }
  | { k: 'chime'; tone: Tone }
);

export interface LogEntry {
  seq: number;
  p: PlayerId | null;
  text: string;
  tone: Tone;
}

// ─── Настройки и партия ──────────────────────────────────────────────────────

export type CurrencyId = 'usd' | 'eur' | 'rub' | 'kzt';

export interface Settings {
  /** short: победа на перевале. full: нужно покорить свою вершину. */
  mode: 'short' | 'full';
  currency: CurrencyId;
  /** Секунд на решение, 0 без ограничения. */
  timer: 0 | 45 | 90 | 150;
  professions: 'random' | 'choice';
  /** Минут на партию, 0 без ограничения. */
  limit: 0 | 45 | 60 | 90 | 120;
}

export interface Offer {
  id: string;
  from: PlayerId;
  to: PlayerId;
  holdingId: string;
  price: number;
}

export interface GameState {
  version: number;
  code: string;
  phase: 'lobby' | 'play' | 'over';
  hostId: PlayerId | null;
  settings: Settings;
  players: Player[];
  turn: Turn;
  round: number;
  lastRound: boolean;
  weather: { now: WeatherId; next: WeatherId; left: number };
  quotes: Record<Ticker, number[]>;
  offers: Offer[];
  winner: PlayerId | null;
  ranking: PlayerId[];
  log: LogEntry[];
  events: GameEvent[];
  seq: number;

  // Только для сервера: в публичный вид не попадает.
  rng: number;
  decks: Record<DeckId, string[]>;
  discards: Record<DeckId, string[]>;
  nextId: number;
}

/** То, что получает телевизор или телефон. */
export type PublicState = Omit<GameState, 'rng' | 'decks' | 'discards' | 'nextId'>;

/** Достаточно для расчётов: подходит и полное состояние, и публичное. */
export interface Climate {
  weather: { now: WeatherId };
}

// ─── Действия ────────────────────────────────────────────────────────────────

export type Action =
  | { t: 'roll'; dice?: number }
  | { t: 'cross' }
  | { t: 'deck'; deck: 'small' | 'big' }
  | { t: 'pick'; index: number }
  | { t: 'buy'; qty?: number }
  | { t: 'pass' }
  | { t: 'auction'; min: number }
  | { t: 'bid'; amount: number }
  | { t: 'invite'; to: PlayerId[]; keep: number }
  | { t: 'join'; share: number; loan?: number }
  | { t: 'closeInvite' }
  | { t: 'vote'; deal: string; yes: boolean }
  | { t: 'sellStock'; qty: number }
  | { t: 'sell'; holdingId: string }
  | { t: 'done' }
  | { t: 'want'; how: 'cash' | 'credit' | 'will' }
  | { t: 'option'; index: number }
  | { t: 'learn'; skill: SkillId | null }
  | { t: 'donate'; yes: boolean }
  | { t: 'loan'; amount: number }
  | { t: 'repay'; debt: DebtId | 'loan'; amount: number }
  | { t: 'insure'; on: boolean }
  | { t: 'dump'; holdingId: string }
  | { t: 'dumpStock'; ticker: Ticker; qty: number }
  | { t: 'bankrupt' }
  | { t: 'give'; to: PlayerId; amount: number }
  | { t: 'offer'; to: PlayerId; holdingId: string; price: number }
  | { t: 'offerReply'; id: string; accept: boolean }
  | { t: 'invest' }
  | { t: 'claim' }
  | { t: 'slide'; how: 'pay' | 'lose' }
  | { t: 'endTurn' };
