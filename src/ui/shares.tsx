import { PLAYER_COLORS } from '../shared/data.ts';
import { ownersOf, shareOf, takenShare, tally } from '../shared/partners.ts';
import type { Player, PublicState } from '../shared/types.ts';
import { Piece } from './icons.tsx';

export interface Slice {
  p: Player;
  share: number;
}

/** Полоса долей: у каждого партнёра кусок своего цвета, свободное и ушедшее банку заштриховано. */
export function SharesBar({ list, rest, pieces }: { list: Slice[]; rest?: string; pieces?: boolean }) {
  const free = 100 - list.reduce((a, x) => a + x.share, 0);
  return (
    <div class="shares" role="img" aria-label={[...list.map((x) => `${x.p.name} ${x.share}%`), ...(free > 0 && rest ? [`${rest} ${free}%`] : [])].join(', ')}>
      {list.map(({ p, share }) => (
        <span key={p.id} class={share < 20 ? 'slim' : undefined} style={{ width: `${share}%`, background: PLAYER_COLORS[p.color].hex, color: PLAYER_COLORS[p.color].ink }}>
          {pieces && share >= 20 && <Piece color={p.color} />}
          {share}%
        </span>
      ))}
      {free > 0 && (
        <span class={free < 20 ? 'free slim' : 'free'} style={{ width: `${free}%` }}>
          {free}%
        </span>
      )}
    </div>
  );
}

/** Доли в открытой сделке: сначала организатор, потом партнёры. Пока выбирают, у организатора только его часть. */
export function poolSlices(s: PublicState): Slice[] {
  const { pool, actor, stage } = s.turn;
  const owner = s.players.find((p) => p.id === actor);
  if (!pool || !owner) return [];
  const own = stage === 'partners' ? pool.keep : 100 - takenShare(pool);
  return [{ p: owner, share: own }, ...s.players.filter((p) => pool.shares[p.id] > 0).map((p) => ({ p, share: pool.shares[p.id] }))];
}

export const ownerSlices = (s: PublicState, deal: string): Slice[] => ownersOf(s, deal).map(({ p, h }) => ({ p, share: shareOf(h) }));

/** Как идёт голосование о продаже. */
export function voteText(s: PublicState, deal: string): string {
  const v = tally(s, deal);
  if (!v.yes && !v.no) return `Нужно согласие владельцев больше чем ${v.total / 2}%`;
  return `За продажу ${v.yes}%, против ${v.no}%, нужно больше ${v.total / 2}%`;
}
