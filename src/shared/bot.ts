import { cardById } from './cards.ts';
import { LOAN_STEP, MAX_WILL, PEAK_COST, TICKERS, TICKER_IDS } from './data.ts';
import { canChoose, diceOptions } from './engine.ts';
import {
  bankRate, buyerPrice, donationFor, downFor, dumpPrice, finance, flowFor, insuranceFee, maxLoan, skillPrice, temptCost,
} from './finance.ts';
import { SHARE_STEP, canJoin, freeShare, ownersOf, partnersIn, takenShare } from './partners.ts';
import type { Action, AssetCard, GameState, MarketEffect, Player, PlayerId, SkillId } from './types.ts';

/** Сколько занять, чтобы хватило на сумму. null, если банк столько не даст. */
function loanToReach(s: GameState, p: Player, sum: number): number | null {
  if (p.cash >= sum) return 0;
  const need = Math.ceil((sum - p.cash) / LOAN_STEP) * LOAN_STEP;
  return need <= maxLoan(s, p) ? need : null;
}

const tens = (n: number) => Math.max(0, Math.floor(n / SHARE_STEP) * SHARE_STEP);

/** Какую долю игрок потянет на свои деньги, с небольшим запасом на жизнь. */
function affordable(s: GameState, p: Player, card: AssetCard): number {
  const spare = card.flow > 0 ? (p.cash - 300) * 0.85 : p.cash * 0.35;
  return Math.min(100, tens((spare / Math.max(1, downFor(s, p, card))) * 100));
}

/** Хорошая ли это доля: доходная вещь или участок, который ждёт своего покупателя. */
const worthSharing = (s: GameState, p: Player, card: AssetCard) => card.kind === 'land' || flowFor(p, card) / Math.max(1, downFor(s, p, card)) >= 0.025;

/** Кого позвать в долю, если одному не потянуть. null, если денег не хватит и вместе. */
function gather(s: GameState, p: Player, card: AssetCard): Action | null {
  const own = Math.min(100 - SHARE_STEP, affordable(s, p, card));
  if (own < SHARE_STEP || flowFor(p, card) <= 0 || !worthSharing(s, p, card)) return null;
  const guests = s.players.filter((o) => o.id !== p.id && canJoin(s, o, card) && (!o.auto || affordable(s, o, card) >= SHARE_STEP));
  const reach = guests.reduce((sum, o) => sum + affordable(s, o, card), own);
  return reach >= 100 ? { t: 'invite', to: guests.map((o) => o.id), keep: own } : null;
}

/** Стоит ли брать имущество: доходность должна перекрывать цену кредита. */
function worthBuying(s: GameState, p: Player, card: AssetCard, share = 100): { ok: boolean; loan: number } {
  const down = downFor(s, p, card, share);
  const loan = loanToReach(s, p, down);
  if (loan === null) return { ok: false, loan: 0 };
  const flow = flowFor(p, card, share);
  if (card.kind === 'land') return { ok: loan === 0 && p.cash > down * 1.6, loan };
  if (flow <= 0) return { ok: loan === 0 && p.cash > down * 3 && finance(s, p).cashflow > 400, loan };
  const extra = loan * Math.max(bankRate(s, p), 0.1);
  return { ok: flow / Math.max(1, down) >= 0.02 && flow > extra * 1.15, loan };
}

/** Не загонит ли продажа общего имущества кого-то из партнёров в минус. */
const canSell = (s: GameState, deal: string, effect: MarketEffect) =>
  ownersOf(s, deal).every(({ p, h }) => p.cash + (buyerPrice(s, p, h, effect) ?? 0) - h.debt >= 0);

/**
 * Решение за бота или за игрока, который отошёл.
 * Возвращает null, если от этого игрока сейчас ничего не ждут.
 */
export function botAction(s: GameState, id: PlayerId): Action | null {
  if (s.phase !== 'play') return null;
  const p = s.players.find((x) => x.id === id);
  if (!p || p.left) return null;
  const t = s.turn;
  const mine = t.player === id;

  if (p.cash < 0) return rescue(s, p);

  const offer = s.offers.find((o) => o.to === id);
  if (offer) {
    const from = s.players.find((x) => x.id === offer.from);
    const h = from?.holdings.find((x) => x.id === offer.holdingId);
    const fair = !!h && p.cash >= offer.price + 300 && h.flow > 0 && h.flow / Math.max(1, offer.price) >= 0.03;
    return { t: 'offerReply', id: offer.id, accept: fair };
  }

  if (t.stage === 'auction' && t.pending.includes(id)) {
    const card = cardById(t.card!.id) as AssetCard;
    const spare = p.cash - downFor(s, p, card);
    const yieldRate = flowFor(p, card) / Math.max(1, card.down);
    const top = Math.floor(Math.min(spare, card.down * 0.12) / 50) * 50;
    return { t: 'bid', amount: yieldRate >= 0.03 && top >= Math.max(50, t.auction!.min) ? top : 0 };
  }

  if (t.stage === 'partners' && t.pending.includes(id)) {
    const card = cardById(t.card!.id) as AssetCard;
    // Автопилот не связывает ушедшего игрока чужими планами.
    const share = p.bot && worthSharing(s, p, card) ? Math.min(freeShare(t.pool!), affordable(s, p, card)) : 0;
    return { t: 'join', share };
  }

  if (t.stage === 'market' && t.pending.includes(id)) {
    const card = cardById(t.card!.id);
    if (card.type !== 'market' && card.type !== 'notice') return { t: 'done' };
    for (const h of p.holdings) {
      const price = buyerPrice(s, p, h, card.effect);
      if (price === null || (h.deal && t.votes?.[h.deal]?.[id] !== undefined)) continue;
      const net = price - h.debt;
      // Продаём, если прибыль заменит поток этого объекта примерно на два с половиной года.
      const sell = net > h.down && (h.flow <= 0 || net / h.flow >= 42);
      if (h.deal) return { t: 'vote', deal: h.deal, yes: sell && canSell(s, h.deal, card.effect) };
      if (sell) return { t: 'sell', holdingId: h.id };
    }
    return { t: 'done' };
  }

  if (t.stage === 'deal' && t.pending.includes(id)) {
    const card = cardById(t.card!.id);
    if (card.type === 'stock') {
      const info = TICKERS[card.ticker];
      const lot = p.stocks[card.ticker];
      const level = (card.price - info.low) / (info.high - info.low);
      if (lot && level >= 0.55 && card.price > lot.cost / lot.qty) return { t: 'sellStock', qty: lot.qty };
      if (t.actor === id && !t.result && level <= 0.3 && !t.gamble) {
        const qty = Math.floor((p.cash * 0.6) / card.price / 10) * 10;
        const already = lot ? lot.cost / lot.qty === card.price : false;
        if (qty >= 10 && !already) return { t: 'buy', qty };
      }
      return { t: 'done' };
    }
    if (card.type === 'gamble') return p.cash > card.cost * 3 ? { t: 'buy' } : { t: 'pass' };
    if (card.type === 'asset') {
      const shared = partnersIn(t.pool).length > 0;
      const v = worthBuying(s, p, card, 100 - takenShare(t.pool));
      if (v.ok) return v.loan > 0 ? { t: 'loan', amount: v.loan } : { t: 'buy' };
      if (shared) return { t: 'pass' };
      if (p.bot && !t.pool) {
        const call = gather(s, p, card);
        if (call) return call;
      }
      const canAuction = mine && t.actor === id && !t.auctioned && s.players.some((o) => o.id !== id && !o.left && o.track === 'valley' && o.cash >= downFor(s, o, card) + 50);
      return canAuction && card.flow > 0 ? { t: 'auction', min: 0 } : { t: 'pass' };
    }
    return { t: 'pass' };
  }

  if (!mine) return null;
  const f = finance(s, p);

  switch (t.stage) {
    case 'roll': {
      if (p.track === 'valley' && f.free) return { t: 'cross' };
      if (p.track === 'valley' && !p.insured && f.cashflow > insuranceFee(p) * 8 && p.cash > insuranceFee(p) * 6) return { t: 'insure', on: true };
      const options = diceOptions(p);
      return { t: 'roll', dice: options.includes(2) ? 2 : options[0] };
    }
    case 'chooseDeck':
      return { t: 'deck', deck: p.cash + maxLoan(s, p) * 0.5 >= 9000 ? 'big' : 'small' };
    case 'pickCard': {
      const value = (cid: string) => {
        const c = cardById(cid);
        if (c.type === 'asset') return worthBuying(s, p, c).ok ? 100 + (flowFor(p, c) / Math.max(1, downFor(s, p, c))) * 1000 : 0;
        if (c.type === 'stock') {
          const info = TICKERS[c.ticker];
          return c.price <= info.low + (info.high - info.low) * 0.3 ? 110 : 1;
        }
        return 2;
      };
      return { t: 'pick', index: value(t.choices[0]) >= value(t.choices[1]) ? 0 : 1 };
    }
    case 'want': {
      const card = cardById(t.card!.id);
      if (card.type === 'tempt') {
        const cost = temptCost(p, card.cost);
        if (p.will > 0 && (cost >= 300 || p.will >= MAX_WILL)) return { t: 'want', how: 'will' };
        return { t: 'want', how: p.cash >= cost ? 'cash' : 'credit' };
      }
      if (card.type === 'choice') {
        let best = 0;
        let bestValue = -Infinity;
        card.options.forEach((o, i) => {
          if (!canChoose(p, card, i)) return;
          const willValue = (o.will ?? 0) > 0 && p.will >= MAX_WILL ? 0 : (o.will ?? 0) * 400;
          const v = (o.cash ?? 0) + willValue + (o.salary ?? 0) * 15 - (o.living ?? 0) * 25 - (o.skip ?? 0) * Math.max(300, f.cashflow * 0.5);
          if (v > bestValue) [best, bestValue] = [i, v];
        });
        return { t: 'option', index: best };
      }
      return { t: 'want', how: 'cash' };
    }
    case 'school': {
      const order: SkillId[] = p.taxes >= 900 ? ['books', 'talks', 'analysis', 'restraint'] : ['talks', 'analysis', 'books', 'restraint'];
      const next = order.find((k) => !p.skills.includes(k));
      return { t: 'learn', skill: next && p.cash >= skillPrice(p) + 400 ? next : null };
    }
    case 'rest':
    case 'fund':
      return { t: 'donate', yes: p.cash > donationFor(s, p) * 3 };
    case 'project': {
      const card = cardById(t.card!.id);
      if (card.type !== 'project') return { t: 'endTurn' };
      const chance = card.need ? (7 - card.need) / 6 : 1;
      const remaining = PEAK_COST - p.cash;
      const months = (card.cost / (card.flow * chance)) * 1.2;
      const monthsLeft = remaining / Math.max(1, p.plateau!.income);
      return p.cash >= card.cost && months < monthsLeft ? { t: 'invest' } : { t: 'endTurn' };
    }
    case 'peak':
      return { t: 'claim' };
    case 'event': {
      const card = cardById(t.card!.id);
      if (card.type !== 'event') return { t: 'endTurn' };
      let best = 0;
      let bestValue = -Infinity;
      card.options.forEach((o, i) => {
        if (o.flowPct && (o.cashPct ?? 0) < 0 && p.cash < (p.plateau!.income * -(o.cashPct ?? 0)) / 100) return;
        const v = (o.cashPct ?? 0) + (o.flowPct ?? 0) * 6 + (o.dice ?? 0) * 8 - (o.skip ?? 0) * 110;
        if (v > bestValue) [best, bestValue] = [i, v];
      });
      return { t: 'option', index: best };
    }
    case 'slide': {
      const weakest = Math.min(...p.plateau!.projects.map((x) => x.flow));
      const sum = Math.round(p.plateau!.income * 0.5);
      return { t: 'slide', how: p.cash >= sum && weakest * 4 > sum ? 'pay' : 'lose' };
    }
    case 'end': {
      const other = s.players.find((o) => !o.left && o.cash < 0);
      if (other) return null;
      if (p.track === 'valley') {
        if (f.free) return { t: 'cross' };
        if (p.loan > 0 && p.cash > 1500) return { t: 'repay', debt: 'loan', amount: Math.min(p.loan, Math.floor((p.cash - 1000) / 100) * 100) };
        for (const d of ['card', 'car'] as const) {
          const debt = p.debts[d];
          if (debt.principal > 0 && p.cash > debt.principal * 1.8 + 1500) return { t: 'repay', debt: d, amount: debt.principal };
        }
      }
      return { t: 'endTurn' };
    }
    default:
      return null;
  }
}

function rescue(s: GameState, p: Player): Action {
  const need = Math.ceil(-p.cash / LOAN_STEP) * LOAN_STEP;
  if (need <= maxLoan(s, p)) return { t: 'loan', amount: need };
  for (const ticker of TICKER_IDS) {
    const lot = p.stocks[ticker];
    if (lot) return { t: 'dumpStock', ticker, qty: lot.qty };
  }
  const h = [...p.holdings].sort((a, b) => dumpPrice(a) - dumpPrice(b));
  const enough = h.find((x) => dumpPrice(x) >= -p.cash) ?? h[h.length - 1];
  if (enough) return { t: 'dump', holdingId: enough.id };
  const rest = maxLoan(s, p);
  if (rest >= LOAN_STEP && p.cash + rest >= 0) return { t: 'loan', amount: rest };
  return { t: 'bankrupt' };
}
