import { useEffect, useRef, useState } from 'preact/hooks';
import type { GameEvent, PlayerId, TrackId } from '../shared/types.ts';
import type { Snapshot } from './socket.ts';

export interface DiceShow {
  key: number;
  p: PlayerId;
  dice: number[];
  /** Бросок по рискованной карточке. */
  gamble?: boolean;
}
export interface Walk {
  p: PlayerId;
  track: TrackId;
  pos: number;
}
export type Banner = Extract<GameEvent, { k: 'cross' | 'bankrupt' | 'win' | 'weather' | 'auction' }>;
export type MoneyPop = Extract<GameEvent, { k: 'money' }>;

export interface Stage {
  /** Снимок, который сейчас на экране. Отстаёт от сервера, пока идёт анимация. */
  view: Snapshot | null;
  dice: DiceShow | null;
  walk: Walk | null;
  banner: Banner | null;
  pops: MoneyPop[];
  busy: boolean;
}

const ROLL_MS = 1300;
const STEP_MS = 230;
const GAMBLE_MS = 1700;
const BANNER_MS: Record<Banner['k'], number> = { cross: 3200, bankrupt: 2600, win: 0, weather: 1500, auction: 1400 };

/** Ускорение показа для проверок: /tv?speed=10. */
const RATE = typeof location === 'undefined' ? 1 : Math.max(1, Number(/[?&]speed=(\d+)/.exec(location.search)?.[1] ?? 1));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms / RATE));

/**
 * Проигрывает события по порядку: сначала кубики и движение, потом новое состояние.
 * Если накопилась очередь (вкладка спала), показывает сразу последнее.
 */
export function usePlayback(latest: Snapshot | null, onEvent?: (e: GameEvent) => void): Stage {
  const [stage, setStage] = useState<Stage>({ view: null, dice: null, walk: null, banner: null, pops: [], busy: false });
  const queue = useRef<Snapshot[]>([]);
  const running = useRef(false);
  const seen = useRef(-1);
  const hear = useRef(onEvent);
  hear.current = onEvent;

  useEffect(() => {
    if (!latest) return;
    queue.current.push(latest);
    if (!running.current) void play();
  }, [latest]);

  const patch = (p: Partial<Stage>) => setStage((s) => ({ ...s, ...p }));

  async function play() {
    running.current = true;
    while (queue.current.length) {
      const snap = queue.current.shift()!;
      const fresh = seen.current < 0 ? [] : snap.s.events.filter((e) => e.seq > seen.current);
      const last = snap.s.events.length ? snap.s.events[snap.s.events.length - 1].seq : 0;
      seen.current = Math.max(seen.current, last, 0);
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (hidden || queue.current.length > 6) {
        patch({ view: snap, dice: null, walk: null, banner: null, busy: false });
        continue;
      }
      const before = fresh.filter((e) => e.k === 'roll' || e.k === 'move' || e.k === 'gamble');
      if (before.length) patch({ busy: true });
      for (const e of before) {
        if (e.k === 'roll' || e.k === 'gamble') {
          hear.current?.(e);
          patch({ dice: { key: e.seq, p: e.p, dice: e.k === 'roll' ? e.dice : [e.die], gamble: e.k === 'gamble' }, banner: null });
          await wait(e.k === 'roll' ? ROLL_MS : GAMBLE_MS);
        } else if (e.k === 'move') {
          patch({ dice: null });
          for (const pos of e.path) {
            patch({ walk: { p: e.p, track: e.track, pos } });
            hear.current?.({ ...e, path: [pos] });
            await wait(STEP_MS);
          }
          await wait(200);
        }
      }
      const pops = fresh.filter((e): e is MoneyPop => e.k === 'money');
      patch({ view: snap, dice: null, walk: null, busy: false, ...(pops.length ? { pops } : {}) });
      for (const e of fresh) if (e.k !== 'roll' && e.k !== 'move' && e.k !== 'gamble') hear.current?.(e);
      for (const e of fresh) {
        if (e.k !== 'cross' && e.k !== 'bankrupt' && e.k !== 'weather' && e.k !== 'auction') continue;
        patch({ banner: e });
        await wait(BANNER_MS[e.k]);
        patch({ banner: null });
      }
    }
    running.current = false;
  }

  return stage;
}

/** Отсчёт, который тикает локально между снимками сервера. */
export function useCountdown(left: number | null | undefined, at: number | undefined): number | null {
  const [, tick] = useState(0);
  const on = left !== null && left !== undefined && at !== undefined;
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [on]);
  return on ? Math.max(0, left! - (Date.now() - at!)) : null;
}
