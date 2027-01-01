import { downFor, maxLoan } from './finance.ts';
import type { AssetCard, Climate, Holding, Player, PlayerId, Pool, Turn } from './types.ts';

/** Доли выбирают десятыми частями: так взнос и доход всегда делятся без остатка. */
export const SHARE_STEP = 10;

export const shareOf = (h: Holding): number => h.share ?? 100;

/** Сколько процентов уже разобрали партнёры. */
export const takenShare = (pool: Pool | null | undefined): number => (pool ? Object.values(pool.shares).reduce((a, b) => a + b, 0) : 0);
/** Сколько ещё могут взять приглашённые. */
export const freeShare = (pool: Pool): number => 100 - pool.keep - takenShare(pool);

export const partnersIn = (pool: Pool | null | undefined): [PlayerId, number][] => (pool ? Object.entries(pool.shares).filter(([, v]) => v > 0) : []);

/** Хватит ли игроку денег и кредита хотя бы на самую малую долю. */
export function canJoin(c: Climate, p: Player, card: AssetCard): boolean {
  return !p.left && p.track === 'valley' && p.cash >= 0 && p.cash + maxLoan(c, p) >= downFor(c, p, card, SHARE_STEP);
}

/** Кто владеет общим имуществом. Доля, которая ушла банку, больше ничего не решает. */
export function ownersOf(s: { players: Player[] }, deal: string): { p: Player; h: Holding }[] {
  return s.players.flatMap((p) => {
    const h = p.left || p.track !== 'valley' ? undefined : p.holdings.find((x) => x.deal === deal);
    return h ? [{ p, h }] : [];
  });
}

export interface Tally {
  yes: number;
  no: number;
  /** Доли всех, кто ещё владеет имуществом. */
  total: number;
  /** За продажу больше половины. При равенстве имущество остаётся. */
  passed: boolean;
}

export function tally(s: { players: Player[]; turn: Turn }, deal: string): Tally {
  const votes = s.turn.votes?.[deal] ?? {};
  let yes = 0;
  let no = 0;
  let total = 0;
  for (const { p, h } of ownersOf(s, deal)) {
    total += shareOf(h);
    if (votes[p.id] === true) yes += shareOf(h);
    else if (votes[p.id] === false) no += shareOf(h);
  }
  return { yes, no, total, passed: yes * 2 > total };
}
