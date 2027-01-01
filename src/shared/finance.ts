import { ASSET_INFO, LOAN_STEP, PLATEAU_BASE_INCOME, PLATEAU_MAX_RATIO, TICKERS, TICKER_IDS, WEATHER, professionById } from './data.ts';
import type { AssetCard, Climate, Holding, MarketEffect, PerkId, Player, SkillId, Ticker } from './types.ts';

export const hasPerk = (p: Player, perk: PerkId) => professionById(p.professionId)?.perk === perk;
export const hasSkill = (p: Player, skill: SkillId) => p.skills.includes(skill);

const round10 = (n: number) => Math.round(n / 10) * 10;
const round100 = (n: number) => Math.round(n / 100) * 100;

/** Ставка банка для игрока с учётом погоды. */
export function bankRate(c: Climate, p: Player): number {
  const base = WEATHER[c.weather.now].rate;
  return Math.round((hasPerk(p, 'trusted') ? base - 0.03 : base) * 100) / 100;
}

export function insuranceFee(p: Player): number {
  if (hasPerk(p, 'immune')) return 0;
  return Math.max(50, Math.ceil((p.salary * 0.03) / 10) * 10);
}

export interface Finance {
  salary: number;
  dividends: number;
  estate: number;
  business: number;
  passive: number;
  income: number;
  lines: { id: string; title: string; amount: number }[];
  expenses: number;
  cashflow: number;
  /** Пассивный доход делить на расходы: 1 и больше открывает перевал. */
  freedom: number;
  free: boolean;
  assets: number;
  liabilities: number;
}

export function finance(c: Climate, p: Player): Finance {
  let dividends = 0;
  let stockValue = 0;
  for (const t of TICKER_IDS) {
    const lot = p.stocks[t];
    if (!lot) continue;
    dividends += lot.qty * TICKERS[t].dividend;
    stockValue += lot.cost;
  }
  dividends = Math.floor(dividends);

  let estate = 0;
  let business = 0;
  let holdingsValue = 0;
  let holdingsDebt = 0;
  for (const h of p.holdings) {
    if (ASSET_INFO[h.kind].group === 'estate') estate += h.flow;
    else business += h.flow;
    holdingsValue += h.price;
    holdingsDebt += h.debt;
  }

  const heat = hasPerk(p, 'cook') ? 1 : WEATHER[c.weather.now].living;
  const childCost = hasPerk(p, 'cook') ? Math.round(p.childCost / 2) : p.childCost;
  const lines = [
    { id: 'taxes', title: 'Налоги', amount: hasSkill(p, 'books') ? round10(p.taxes * 0.8) : p.taxes },
    { id: 'living', title: 'Жизнь', amount: round10(p.living * heat) },
    { id: 'home', title: 'Ипотека', amount: p.debts.home.payment },
    { id: 'study', title: 'Кредит на учёбу', amount: p.debts.study.payment },
    { id: 'car', title: 'Автокредит', amount: p.debts.car.payment },
    { id: 'card', title: 'Кредитка', amount: p.debts.card.payment },
    { id: 'loan', title: 'Кредит банка', amount: Math.round(p.loan * bankRate(c, p)) },
    { id: 'children', title: 'Дети', amount: childCost * p.children },
    { id: 'insurance', title: 'Страховка', amount: p.insured ? insuranceFee(p) : 0 },
  ].filter((l) => l.amount > 0);

  const passive = dividends + estate + business;
  const expenses = lines.reduce((s, l) => s + l.amount, 0);
  const income = p.salary + passive;
  const freedom = expenses > 0 ? Math.max(0, passive) / expenses : passive > 0 ? PLATEAU_MAX_RATIO : 0;
  const debts = p.debts.home.principal + p.debts.study.principal + p.debts.car.principal + p.debts.card.principal;

  return {
    salary: p.salary,
    dividends,
    estate,
    business,
    passive,
    income,
    lines,
    expenses,
    cashflow: income - expenses,
    freedom,
    free: passive > 0 && passive >= expenses,
    assets: p.cash + stockValue + holdingsValue,
    liabilities: debts + p.loan + holdingsDebt,
  };
}

/** Сколько ещё банк готов дать: платёж не должен съесть весь денежный поток. */
export function maxLoan(c: Climate, p: Player): number {
  if (p.track !== 'valley') return 0;
  const { cashflow } = finance(c, p);
  const rate = Math.max(bankRate(c, p), 0.1);
  return Math.max(0, Math.floor(cashflow / rate / LOAN_STEP) * LOAN_STEP);
}

const part = (n: number, share: number) => Math.round((n * share) / 100);

/** Первый взнос по карточке для конкретного игрока, целиком или за его долю. */
export function downFor(c: Climate, p: Player, card: AssetCard, share = 100): number {
  const talks = hasSkill(p, 'talks') ? 0.9 : 1;
  return part(round10(card.down * WEATHER[c.weather.now].down * talks), share);
}

/** Сколько карточка будет приносить этому игроку. */
export function flowFor(p: Player, card: AssetCard, share = 100): number {
  const perk = card.flow > 0 && ASSET_INFO[card.kind].group === 'business' && hasPerk(p, 'engineer');
  return part(perk ? round10(card.flow * 1.2) : card.flow, share);
}

/** Каким станет имущество, если игрок купит карточку целиком или в доле. */
export function holdingFor(c: Climate, p: Player, card: AssetCard, id: string, share = 100): Holding {
  const h: Holding = {
    id, cardId: card.id, kind: card.kind, title: card.title, price: part(card.price, share), down: downFor(c, p, card, share),
    debt: part(card.price - card.down, share), flow: flowFor(p, card, share), units: card.units ?? 1,
  };
  return share === 100 ? h : { ...h, share };
}

/** Сколько игрок получит от покупателя с карточки рынка за своё имущество или долю. null, если карточка не про него. */
export function buyerPrice(c: Climate, p: Player, h: Holding, effect: MarketEffect): number | null {
  const share = h.share ?? 100;
  let base: number;
  if (effect.do === 'buyer' && effect.kind === h.kind) base = effect.perUnit ? effect.offer * h.units : effect.offer;
  else if (effect.do === 'premium' && effect.kind === h.kind) base = ((h.price * 100) / share) * (1 + effect.pct / 100);
  else return null;
  const network = ASSET_INFO[h.kind].group === 'estate' && hasPerk(p, 'network') ? 1.1 : 1;
  return part(round100(base * WEATHER[c.weather.now].buyers * network), share);
}

/** Срочный выкуп банком: половина первого взноса. */
export const dumpPrice = (h: Holding) => Math.floor(h.down / 2);

export function dumpStockPrice(quotes: Record<Ticker, number[]>, t: Ticker): number {
  const q = quotes[t];
  return Math.max(1, Math.floor(q[q.length - 1] / 2));
}

export function rescueValue(c: Climate & { quotes: Record<Ticker, number[]> }, p: Player): number {
  let sum = maxLoan(c, p);
  for (const h of p.holdings) sum += dumpPrice(h);
  for (const t of TICKER_IDS) sum += (p.stocks[t]?.qty ?? 0) * dumpStockPrice(c.quotes, t);
  return sum;
}

export function skillPrice(p: Player): number {
  const learned = p.skills.length - (professionById(p.professionId)?.startSkill ? 1 : 0);
  const price = 800 + 600 * Math.max(0, learned);
  return hasPerk(p, 'scholar') ? price / 2 : price;
}

export function donationFor(c: Climate, p: Player): number {
  if (p.plateau) return Math.round((p.plateau.income * 0.1) / 100) * 100;
  return round10(finance(c, p).income * 0.1);
}

/** Доход, с которым игрок начнёт на плато, если перейдёт перевал сейчас. */
export function plateauIncome(c: Climate, p: Player): number {
  const ratio = Math.min(PLATEAU_MAX_RATIO, Math.max(1, finance(c, p).freedom));
  return Math.round((PLATEAU_BASE_INCOME * ratio) / 1000) * 1000;
}

export const temptCost = (p: Player, cost: number) => (hasSkill(p, 'restraint') ? round10(cost / 2) : cost);
/** Ежемесячный платёж, который добавляет покупка на кредитку. */
export const creditPayment = (cost: number) => Math.max(10, round10(cost * 0.05));
