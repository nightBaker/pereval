import type { ComponentChildren } from 'preact';
import { memo } from 'preact/compat';
import { PEAKS, PEAK_SPACES, PLATEAU, PLAYER_COLORS, SPACE_INFO, VALLEY, streetAt } from '../shared/data.ts';
import { PLATEAU_CELLS, VALLEY_CELLS, seat, type Cell } from '../shared/track.ts';
import type { PublicState } from '../shared/types.ts';
import { Mark, Piece, SPACE_COLORS, SPACE_ICONS } from '../ui/icons.tsx';
import type { Walk } from '../ui/playback.ts';

const rem = (n: number) => `${Math.round(n * 10) / 100}rem`;
const box = (c: Cell) => ({ left: rem(c.x), top: rem(c.y), width: rem(c.w), height: rem(c.h) });

/** Внешний круг. У сделок цветная полоса квартала со стороны середины, у остальных крупный знак. */
const Valley = memo(function Valley() {
  return (
    <>
      {VALLEY.map((space, i) => {
        const cell = VALLEY_CELLS[i];
        const street = streetAt(i);
        const Icon = SPACE_ICONS[space];
        const corner = cell.side === 'corner';
        return (
          <div key={i} class={`cell ${cell.side} ${street ? 'street' : space}`} style={box(cell)}>
            {street && <i class="band" style={{ background: street.color }} />}
            <div class="cell-in">
              {street ? (
                <>
                  <b>{street.name}</b>
                  <Icon size="3.4rem" color={SPACE_COLORS.deal} strokeWidth={2} />
                  <span>Сделка</span>
                </>
              ) : (
                <>
                  <Icon size={corner ? '6rem' : '5rem'} color={SPACE_COLORS[space]} strokeWidth={corner ? 1.9 : 2} />
                  <b>{SPACE_INFO[space].title}</b>
                  {corner && <span>{i === 0 ? '← Старт' : 'Ваш поток'}</span>}
                </>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
});

/** Внутренний круг. Вершина игрока помечена его цветом. */
function Plateau({ s }: { s: PublicState }) {
  return (
    <>
      {PLATEAU.map((space, i) => {
        const Icon = SPACE_ICONS[space];
        const peak = PEAKS[PEAK_SPACES.indexOf(i)];
        const owner = peak && s.players.find((p) => p.peakId === peak.id && !p.left);
        const c = owner ? PLAYER_COLORS[owner.color] : null;
        return (
          <div key={i} class={`cell up ${PLATEAU_CELLS[i].side} ${space}`} style={{ ...box(PLATEAU_CELLS[i]), ...(c ? { background: c.hex, color: c.ink } : {}) }}>
            <div class="cell-in">
              <Icon size="3.2rem" color={c ? c.ink : SPACE_COLORS[space]} strokeWidth={2.1} />
              <b>{peak ? peak.name : SPACE_INFO[space].title}</b>
            </div>
          </div>
        );
      })}
    </>
  );
}

export const DECKS = [
  { title: 'Малые сделки', color: '#1F5FAF' },
  { title: 'Крупные сделки', color: '#5B2A86' },
  { title: 'Рынок', color: '#14708F' },
  { title: 'Хотелки', color: '#C94A06' },
];

/** Середина доски без карточки: название игры и колоды рубашкой вверх. */
export function Middle({ children }: { children?: ComponentChildren }) {
  return (
    <div class="middle">
      <div class="wordmark">
        <Mark class="mark" />
        <h1>Перевал</h1>
      </div>
      {children}
      <div class="decks">
        {DECKS.map((d) => (
          <div key={d.title} class="deck" style={{ '--deck': d.color }}>
            <span>{d.title}</span>
          </div>
        ))}
      </div>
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
      <Valley />
      {full && <Plateau s={s} />}
      {active && <div class="spot" style={box(cellOf(active))} />}
      {here.map((p) => {
        const w = place.get(p.id)!;
        const mates = groups[`${w.track}${w.pos}`];
        const at = seat(cellOf(w), w.track === 'valley' && streetAt(w.pos) ? 'above' : 'below', mates.indexOf(p.id), mates.length);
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
