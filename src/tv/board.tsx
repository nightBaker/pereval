import type { ComponentChildren } from 'preact';
import { memo } from 'preact/compat';
import { PEAKS, PEAK_SPACES, PLATEAU, PLAYER_COLORS, SPACE_INFO, VALLEY, streetAt } from '../shared/data.ts';
import { BOARD, PLATEAU_CELLS, VALLEY_CELLS, seat, type Cell } from '../shared/track.ts';
import type { PublicState, WeatherId } from '../shared/types.ts';
import { PlaceView, Skyline, StreetView, Wordmark } from '../ui/city.tsx';
import { Piece, SPACE_ICONS } from '../ui/icons.tsx';
import type { Walk } from '../ui/playback.ts';
import { Towers } from '../ui/towers.tsx';

const rem = (n: number) => `${Math.round(n * 10) / 100}rem`;
const box = (c: Cell, gap = 0) => ({ left: rem(c.x + gap), top: rem(c.y + gap), width: rem(c.w - 2 * gap), height: rem(c.h - 2 * gap) });

/** Улицы города. У сделок табличка с названием улицы в цвет района, у остальных клеток просто название. */
const Streets = memo(function Streets() {
  return (
    <>
      {VALLEY.map((space, i) => {
        const cell = VALLEY_CELLS[i];
        const street = streetAt(i);
        return (
          <div key={i} class={`cell ${cell.side} ${street ? `street d${Math.floor(i / 7)}` : space}`} style={box(cell, 2)}>
            {street ? <b style={{ background: street.color }}>{street.name}</b> : <b>{SPACE_INFO[space].title}</b>}
            {street && <span>Сделка</span>}
            {cell.side === 'corner' && <span>{i === 0 ? '← Старт' : 'Ваш поток'}</span>}
            {street ? <StreetView name={street.name} /> : <PlaceView space={space} />}
          </div>
        );
      })}
    </>
  );
});

/** Разметка и машины на кольцевой дороге: вид сверху. */
const CARS: [x: number, y: number, turn: number, color: string][] = [
  [425, 152.5, 0, '#FFC21A'], [615, 139.5, 180, '#fff'], [886.5, 420, 90, '#D7263D'], [899.5, 615, 270, '#58B4E8'],
  [640, 886.5, 180, '#fff'], [235, 899.5, 0, '#D7263D'], [139.5, 610, 270, '#FFC21A'], [152.5, 250, 90, '#58B4E8'],
];
const Road = memo(function Road() {
  return (
    <svg class="road" viewBox={`0 0 ${BOARD} ${BOARD}`} aria-hidden="true">
      <rect x="146" y="146" width="748" height="748" rx="10" fill="none" stroke="#FFC21A" stroke-width="1.8" stroke-dasharray="15 11" />
      {[330, 520, 710].map((at) =>
        [`M${at - 16} 146h32`, `M${at - 16} 894h32`, `M146 ${at - 16}v32`, `M894 ${at - 16}v32`].map((d) => (
          <g key={d}>
            <path d={d} stroke="#2B3644" stroke-width="27" />
            <path d={d} stroke="#E9EEF2" stroke-width="22" stroke-dasharray="4 5.4" />
          </g>
        )),
      )}
      {CARS.map(([x, y, turn, color]) => (
        <g key={`${x}${y}`} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <rect x="-10" y="-5" width="20" height="10" rx="3" fill={color} stroke="#131C28" stroke-width="1.4" />
          <rect x="1" y="-3.6" width="4" height="7.2" rx="1" fill="#131C28" />
          <rect x="-7" y="-3.6" width="3" height="7.2" rx="1" fill="#131C28" />
        </g>
      ))}
    </svg>
  );
});

/** Сити: небоскрёбы вокруг центра. Башня игрока помечена его цветом. */
function City({ s }: { s: PublicState }) {
  return (
    <>
      {PLATEAU.map((space, i) => {
        const Icon = SPACE_ICONS[space];
        const peak = PEAKS[PEAK_SPACES.indexOf(i)];
        const owner = peak && s.players.find((p) => p.peakId === peak.id && !p.left);
        const c = owner ? PLAYER_COLORS[owner.color] : null;
        return (
          <div key={i} class={`cell up ${PLATEAU_CELLS[i].side} ${space} ${c ? 'mine' : ''}`} style={{ ...box(PLATEAU_CELLS[i], 2), ...(c ? { background: c.hex, color: c.ink } : {}) }}>
            <Icon size="3.2rem" strokeWidth={2.1} />
            <b>{peak ? peak.name : SPACE_INFO[space].title}</b>
          </div>
        );
      })}
    </>
  );
}

export const DECKS = [
  { title: 'Малые сделки', color: '#1B66B0' },
  { title: 'Крупные сделки', color: '#7A3B8F' },
];

/** Небо над центром города. Оно показывает погоду, то есть состояние экономики. */
export function Sky({ weather }: { weather: WeatherId }) {
  return (
    <div class={`sky sky-${weather}`}>
      {(weather === 'clear' || weather === 'heat' || weather === 'thaw') && <i class="sun" />}
      {weather !== 'clear' && weather !== 'heat' && (
        <svg class="clouds" viewBox="0 0 700 200" aria-hidden="true">
          <path d="M40 92a26 26 0 0 1 8-50 44 44 0 0 1 82-10 34 34 0 0 1 56 20 21 21 0 0 1-4 40zM470 70a20 20 0 0 1 4-39 36 36 0 0 1 68-8 28 28 0 0 1 46 16 16 16 0 0 1-2 31zM300 150a14 14 0 0 1 4-28 26 26 0 0 1 48-6 20 20 0 0 1 32 12 11 11 0 0 1-1 22z" />
        </svg>
      )}
      {(weather === 'rain' || weather === 'ice') && <i class={weather === 'rain' ? 'drops' : 'flakes'} />}
      <Skyline />
      {weather === 'fog' && <i class="mist" />}
    </div>
  );
}

/** Центр города без карточки: название игры, чей ход и башни игроков. */
export function Middle({ s, children }: { s: PublicState; children?: ComponentChildren }) {
  return (
    <div class="middle">
      <Wordmark />
      {children}
      <Towers s={s} />
    </div>
  );
}

export function Board({ s, walk, full, children }: { s: PublicState; walk?: Walk | null; full: boolean; children?: ComponentChildren }) {
  const here = s.players.filter((p) => !p.left);
  const place = new Map(here.map((p) => [p.id, walk && walk.p === p.id ? walk : { track: p.track, pos: p.pos }]));
  const groups: Record<string, string[]> = {};
  for (const [id, w] of place) (groups[`${w.track}${w.pos}`] = groups[`${w.track}${w.pos}`] ?? []).push(id);
  const cellOf = (w: { track: string; pos: number }) => (w.track === 'valley' ? VALLEY_CELLS : PLATEAU_CELLS)[w.pos];
  const active = s.phase === 'play' ? place.get(s.turn.player) : undefined;
  return (
    <div class="board">
      <Road />
      <Streets />
      {full && <City s={s} />}
      {active && <div class="spot" style={box(cellOf(active), 2)} />}
      {here.map((p) => {
        const w = place.get(p.id)!;
        const mates = groups[`${w.track}${w.pos}`];
        const at = seat(cellOf(w), w.track === 'valley' ? 'above' : 'below', mates.indexOf(p.id), mates.length);
        return (
          <div key={p.id} class={`token ${s.phase === 'play' && s.turn.player === p.id ? 'on' : ''}`} style={{ transform: `translate(${rem(at.x)}, ${rem(at.y)})`, fontSize: rem(at.size) }}>
            <Piece color={p.color} />
          </div>
        );
      })}
      {children}
    </div>
  );
}
