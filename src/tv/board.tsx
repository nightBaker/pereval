import { memo } from 'preact/compat';
import { PEAKS, PEAK_SPACES, PLATEAU, PLAYER_COLORS, SPACE_INFO, VALLEY } from '../shared/data.ts';
import { MAP_H, MAP_W, PASS, PLATEAU_POINTS, VALLEY_POINTS, type Point } from '../shared/track.ts';
import type { PlateauSpace, Player, PublicState, TrackId, ValleySpace } from '../shared/types.ts';
import { Prism, SPACE_COLORS, SPACE_ICONS } from '../ui/icons.tsx';
import type { Walk } from '../ui/playback.ts';

const R = 30;

/** Линии дистанции не заходят внутрь кружков, как на настоящей спортивной карте. */
function legs(points: Point[]): string {
  let d = '';
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = (R + 3) / len;
    const f = (n: number) => n.toFixed(1);
    d += `M${f(a[0] + (b[0] - a[0]) * k)} ${f(a[1] + (b[1] - a[1]) * k)}L${f(b[0] - (b[0] - a[0]) * k)} ${f(b[1] - (b[1] - a[1]) * k)}`;
  });
  return d;
}
const COURSE = legs(VALLEY_POINTS) + legs(PLATEAU_POINTS);
const PASS_LINE = PASS.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('');

const LABELS: { x: number; y: number; text: string; kind: 'water' | 'place' | 'area' }[] = [
  { x: 432, y: 826, text: 'р. Получка', kind: 'water' },
  { x: 1008, y: 796, text: 'оз. Заначка', kind: 'water' },
  { x: 1160, y: 860, text: 'бол. Рассрочка', kind: 'water' },
  { x: 560, y: 704, text: 'Сберегинск', kind: 'place' },
  { x: 1010, y: 240, text: 'оз. Тихое', kind: 'water' },
];

const Ring = memo(function Ring({ full }: { full: boolean }) {
  const nodes: { key: string; p: Point; space: ValleySpace | PlateauSpace; dim: boolean }[] = [
    ...VALLEY.map((space, i) => ({ key: `v${i}`, p: VALLEY_POINTS[i], space, dim: false })),
    ...PLATEAU.map((space, i) => ({ key: `p${i}`, p: PLATEAU_POINTS[i], space, dim: !full })),
  ];
  return (
    <svg class="ring" viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-hidden="true">
      {LABELS.map((l) => (
        <text key={l.text} x={l.x} y={l.y} class={`map-label ${l.kind}`} text-anchor="middle">
          {l.text}
        </text>
      ))}
      <path d={COURSE} class="course" />
      <path d={PASS_LINE} class="course pass" />
      {nodes.map(({ key, p: [x, y], space, dim }) => {
        const Icon = SPACE_ICONS[space];
        return (
          <g key={key} opacity={dim ? 0.55 : 1}>
            <circle cx={x} cy={y} r={R} class="node" />
            {(space === 'peak' || key === 'v0') && <circle cx={x} cy={y} r={R - 6} class="node-inner" />}
            <Icon x={x - 17} y={y - 17} size={34} color={SPACE_COLORS[space]} strokeWidth={2.3} />
          </g>
        );
      })}
    </svg>
  );
});

/** Подписи вершин: снаружи кольца, чтобы не закрывать пункты. */
function PeakNames({ s }: { s: PublicState }) {
  return (
    <>
      {PEAKS.map((peak, i) => {
        const [x, y] = PLATEAU_POINTS[PEAK_SPACES[i]];
        const owner = s.players.find((p) => p.peakId === peak.id && !p.left);
        // У боковых пунктов подпись внутри кольца, у остальных над или под ним.
        const place =
          x > 1230 ? { left: x - 40, top: y, shift: 'translate(-100%, -50%)' } : y < 240 ? { left: x, top: y - 36, shift: 'translate(-50%, -100%)' } : { left: x, top: y + 36, shift: 'translate(-50%, 0)' };
        return (
          <div key={peak.id} class={`peak ${owner ? 'owned' : ''}`} style={{ left: `${place.left / 10}rem`, top: `${place.top / 10}rem`, transform: place.shift }}>
            {owner && <i style={{ background: PLAYER_COLORS[owner.color].hex }} />}
            {peak.name}
          </div>
        );
      })}
    </>
  );
}

const VALLEY_LEGEND: ValleySpace[] = ['pay', 'deal', 'market', 'want', 'school', 'rest', 'family', 'storm'];
const PLATEAU_LEGEND: PlateauSpace[] = ['income', 'project', 'peak', 'event', 'slide', 'audit', 'fund'];

function Legend({ track }: { track: TrackId }) {
  const list = track === 'valley' ? VALLEY_LEGEND : PLATEAU_LEGEND;
  return (
    <div class={`legend legend-${track}`}>
      {list.map((space) => {
        const Icon = SPACE_ICONS[space];
        return (
          <span key={space}>
            <Icon size="2.8rem" color={SPACE_COLORS[space]} strokeWidth={2.3} />
            {SPACE_INFO[space].title}
          </span>
        );
      })}
    </div>
  );
}

/** Места фишек на одном пункте: до четырёх в ряд над кружком, остальные вторым рядом. */
function offset(i: number, n: number): Point {
  const row = Math.floor(i / 4);
  const inRow = Math.min(4, n - row * 4);
  return [(i - row * 4 - (inRow - 1) / 2) * 32, -34 - row * 34];
}

export function Board({ s, walk, full }: { s: PublicState; walk: Walk | null; full: boolean }) {
  const place = (p: Player) => (walk && walk.p === p.id ? walk : { track: p.track, pos: p.pos });
  const here = s.players.filter((p) => !p.left);
  const groups: Record<string, string[]> = {};
  for (const p of here) {
    const w = place(p);
    const key = `${w.track}${w.pos}`;
    groups[key] = [...(groups[key] ?? []), p.id];
  }
  const someoneUp = here.some((p) => p.track === 'plateau');
  return (
    <div class="board">
      <Ring full={full} />
      {full && <PeakNames s={s} />}
      <Legend track={someoneUp && full ? 'plateau' : 'valley'} />
      {here.map((p) => {
        const w = place(p);
        const mates = groups[`${w.track}${w.pos}`];
        const [x, y] = (w.track === 'valley' ? VALLEY_POINTS : PLATEAU_POINTS)[w.pos];
        const [dx, dy] = offset(mates.indexOf(p.id), mates.length);
        const c = PLAYER_COLORS[p.color];
        const on = s.turn.player === p.id;
        return (
          <div key={p.id} class={`token ${on ? 'on' : ''}`} style={{ transform: `translate(${(x + dx) / 10}rem, ${(y + dy) / 10}rem)` }}>
            <Prism color={c.hex} ink={c.ink} name={p.name} />
          </div>
        );
      })}
    </div>
  );
}
