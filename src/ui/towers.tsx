import { PEAK_COST, PLAYER_COLORS } from '../shared/data.ts';
import { finance } from '../shared/finance.ts';
import type { Player, PublicState } from '../shared/types.ts';
import { Piece } from './icons.tsx';

const INK = '#131C28';
const ROWS = 14;
const COLS = 4;
const TOP = 46;
const STEP = 12;
const BASE = TOP + 8 + ROWS * STEP;

/** Макушки башен: у каждой мечты своя. Ширина 64, стоят на высоте 46. */
const CROWNS: Record<string, string> = {
  surf: 'M10 46V30c8 0 8-10 18-10 12 0 14 12 26 8v18z',
  sail: 'M10 46C12 28 26 12 54 6v40z',
  bell: 'M10 46V30L32 8l22 22v16z',
  lens: 'M10 46V38h5a17 17 0 0 1 34 0h5v8z',
  paw: 'M10 46V16l13 12h18l13-12v30z',
  vine: 'M10 46V36h8V26h9v-9h10v9h9v10h8v10z',
  chord: 'M10 46V14l44 20v12z',
  pole: 'M10 46V34h12l6-8 2-18h4l2 18 6 8h12v12z',
};

/** Путь к цели от 0 до 1. В длинной партии нижняя половина башни это город, верхняя «Сити». */
export function climb(s: PublicState, p: Player): number {
  const free = Math.max(0, Math.min(1, finance(s, p).freedom));
  if (s.settings.mode === 'short') return free;
  if (!p.plateau) return free / 2;
  if (s.winner === p.id && !s.lastRound) return 1;
  return 0.5 + Math.max(0, Math.min(1, p.cash / PEAK_COST)) / 2;
}

/** Башня игрока. Свет горит до того этажа, куда он уже поднялся. */
export function Tower({ peak, color, level, half }: { peak: string; color: number; level: number; half?: boolean }) {
  const c = PLAYER_COLORS[color].hex;
  const lit = Math.round(level * ROWS);
  const row = (r: number) => Array.from({ length: COLS }, (_, i) => `M${16 + i * 8.6} ${BASE - 4 - r * STEP - 7}h6v7h-6z`).join('');
  const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => row(a + i)).join('');
  return (
    <svg class="tower" viewBox={`0 0 64 ${BASE}`} stroke={INK} stroke-width="2" stroke-linejoin="round" aria-hidden="true">
      <path d={CROWNS[peak] ?? CROWNS.bell} fill={level >= 1 ? '#FFC21A' : c} />
      <path d={`M10 46h44v${BASE - TOP}H10z`} fill="#24496F" />
      <path d={range(lit, ROWS)} fill="#16304D" stroke="none" />
      <path d={range(0, lit)} fill="#FFD45C" stroke="none" />
      {half && <path d={`M6 ${BASE - (ROWS / 2) * STEP - 5.5}h52`} stroke={c} stroke-width="4" />}
    </svg>
  );
}

/** Макушка башни отдельно: знак в списке, где выбирают мечту. */
export const Crown = ({ peak }: { peak: string }) => (
  <svg class="crown" viewBox="4 2 56 56" stroke={INK} stroke-width="3" stroke-linejoin="round" aria-hidden="true">
    <path d={CROWNS[peak]} fill="#FFC21A" />
    <path d="M10 46h44v11H10z" fill="#24496F" />
  </svg>
);

/** Башня с фишкой на её нынешней высоте. */
export function Climb({ s, p }: { s: PublicState; p: Player }) {
  const level = climb(s, p);
  return (
    <div class="tower-box">
      <Tower peak={p.peakId} color={p.color} level={level} half={s.settings.mode === 'full'} />
      <span class="lift" style={{ bottom: `${(level * ((ROWS * STEP) / BASE) * 100).toFixed(1)}%` }}>
        <Piece color={p.color} />
      </span>
    </div>
  );
}

/** Гонка к вершине: башни всех игроков рядом, фишка едет вверх вместе со светом в окнах. */
export function Towers({ s }: { s: PublicState }) {
  const list = s.players.filter((p) => !p.left);
  return (
    <div class={`towers towers-${list.length > 6 ? 'many' : list.length > 4 ? 'some' : 'few'}`}>
      {list.map((p) => (
        <Climb key={p.id} s={s} p={p} />
      ))}
    </div>
  );
}
