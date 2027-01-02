import { PEAK_COST, PLAYER_COLORS, peakById, professionById } from '../shared/data.ts';
import { finance } from '../shared/finance.ts';
import type { CurrencyId, Player } from '../shared/types.ts';
import { money, percent, shortMoney } from '../ui/format.ts';
import { Piece } from '../ui/icons.tsx';
import type { Snapshot } from '../ui/socket.ts';
import { Skyline } from '../ui/city.tsx';
import { Towers } from '../ui/towers.tsx';
import type { TvContext } from './app.tsx';

const W = 880;
const H = 430;
const BOX = { l: 140, r: 212, t: 18, b: 48 };

function niceStep(max: number): number {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
  return [1, 2, 2.5, 5, 10].map((k) => k * pow).find((k) => k >= raw) ?? raw;
}

/** Пассивный доход в городе по ходам: видно, кто и когда ускорился. */
function PassiveChart({ players, c }: { players: Player[]; c: CurrencyId }) {
  const lines = players.filter((p) => p.stats.passive.length > 1);
  const turns = Math.max(2, ...lines.map((p) => p.stats.passive.length));
  const peak = Math.max(100, ...lines.map((p) => Math.max(...p.stats.passive)));
  const low = Math.min(0, ...lines.map((p) => Math.min(...p.stats.passive)));
  const step = niceStep(peak);
  const top = Math.ceil(peak / step) * step;
  const x = (i: number) => BOX.l + (i / (turns - 1)) * (W - BOX.l - BOX.r);
  const y = (v: number) => H - BOX.b - ((v - low) / (top - low)) * (H - BOX.t - BOX.b);
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-6; v += step) ticks.push(v);

  // Подписи у концов линий раздвигаем, чтобы не налезали друг на друга.
  const ends = lines
    .map((p) => ({ p, i: p.stats.passive.length - 1, v: p.stats.passive[p.stats.passive.length - 1], ly: 0 }))
    .sort((a, b) => y(a.v) - y(b.v));
  ends.forEach((e, k) => (e.ly = k === 0 ? y(e.v) : Math.max(y(e.v), ends[k - 1].ly + 29)));
  const over = ends.length ? ends[ends.length - 1].ly - (H - BOX.b) : 0;
  if (over > 0) for (const e of ends) e.ly -= over;

  return (
    <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Пассивный доход каждого игрока по ходам">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={BOX.l} x2={W - BOX.r} y1={y(v)} y2={y(v)} class={v === 0 ? 'axis' : 'grid'} />
          <text x={BOX.l - 12} y={y(v) + 8} text-anchor="end">
            {shortMoney(v, c)}
          </text>
        </g>
      ))}
      <text x={BOX.l} y={H - 12}>
        1 ход
      </text>
      <text x={W - BOX.r} y={H - 12} text-anchor="end">
        {turns} ход
      </text>
      {lines.map((p) => (
        <path key={p.id} d={p.stats.passive.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')} stroke={PLAYER_COLORS[p.color].hex} class="line" />
      ))}
      {ends.map((e) => (
        <g key={e.p.id}>
          <line x1={x(e.i) + 8} y1={y(e.v)} x2={W - BOX.r + 16} y2={e.ly} class="lead" />
          <circle cx={x(e.i)} cy={y(e.v)} r="6" fill={PLAYER_COLORS[e.p.color].hex} class="dot" />
          <rect x={W - BOX.r + 18} y={e.ly - 7} width="14" height="14" fill={PLAYER_COLORS[e.p.color].hex} />
          <text x={W - BOX.r + 40} y={e.ly + 8} class="name">
            {e.p.name}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function Finish({ snap, ctx }: { snap: Snapshot; ctx: TvContext }) {
  const { s } = snap;
  const c = s.settings.currency;
  const order = s.ranking.map((id) => s.players.find((p) => p.id === id)!).filter(Boolean);
  const winner = s.players.find((p) => p.id === s.winner);
  const claimed = winner && s.settings.mode === 'full' && winner.plateau && !s.lastRound;
  const peak = winner ? peakById(winner.peakId) : null;

  const headline = !winner
    ? 'Партия закончена'
    : claimed
      ? `${winner.name} на вершине!`
      : s.lastRound
        ? `${winner.name} ближе всех к цели`
        : `${winner.name} поднимается в Сити!`;
  const sub = claimed ? `Башня «${peak!.name}». ${peak!.dream}: ${peak!.text[0].toLowerCase()}${peak!.text.slice(1)}` : s.lastRound ? 'Время вышло, места по итогам последнего круга.' : 'Пассивный доход покрыл все расходы. Теперь работать необязательно.';

  const note = (p: Player): string => {
    if (p.left) return 'вышел из игры';
    if (p.plateau) return `Сити, доход ${money(p.plateau.income, c)}, до вершины ${percent(Math.min(1, Math.max(0, p.id === s.winner && claimed ? PEAK_COST : p.cash) / PEAK_COST))}`;
    return `свобода ${percent(finance(s, p).freedom)}, пассивный доход ${money(finance(s, p).passive, c)}`;
  };
  const most = (pick: (p: Player) => number) => [...order].sort((a, b) => pick(b) - pick(a))[0];
  const awards = [
    { title: 'Больше всех сделок', p: most((p) => p.stats.deals), v: (p: Player) => String(p.stats.deals), n: (p: Player) => p.stats.deals },
    { title: 'Заработано на продажах', p: most((p) => p.stats.earnedOnSales), v: (p: Player) => money(p.stats.earnedOnSales, c), n: (p: Player) => p.stats.earnedOnSales },
    { title: 'Железная воля', p: most((p) => p.stats.refused), v: (p: Player) => `отказов: ${p.stats.refused}`, n: (p: Player) => p.stats.refused },
    { title: 'Главный по хотелкам', p: most((p) => p.stats.wantsSpent), v: (p: Player) => money(p.stats.wantsSpent, c), n: (p: Player) => p.stats.wantsSpent },
  ].filter((a) => a.p && a.n(a.p) > 0);

  return (
    <div class="finish">
      <Skyline />
      <header>
        {winner && <Piece color={winner.color} />}
        <div>
          <h1>{headline}</h1>
          <p>{sub}</p>
          {ctx.control && (
            <button class="tv-button" autoFocus onClick={() => ctx.send({ m: 'rematch' })}>
              Сыграть ещё
            </button>
          )}
        </div>
        <Towers s={s} />
      </header>
      <section class="finish-list">
        <h2>Места</h2>
        <ol>
          {order.map((p, i) => (
            <li key={p.id}>
              <span class="seat-no">{i + 1}</span>
              <Piece color={p.color} />
              <span class="seat-name">
                <b>{p.name}</b>
                <small>
                  {professionById(p.professionId)?.title}, {note(p)}
                </small>
              </span>
            </li>
          ))}
        </ol>
      </section>
      <section class="finish-chart">
        <h2>Пассивный доход в городе</h2>
        <PassiveChart players={order} c={c} />
        <ul class="awards">
          {awards.map((a) => (
            <li key={a.title}>
              <span>{a.title}</span>
              <b>{a.p.name}</b>
              <span>{a.v(a.p)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
