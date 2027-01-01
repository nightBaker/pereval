/** Геометрия поля. Доска квадратная, 1040 × 1040, счёт клеток идёт от правого нижнего угла по часовой стрелке. */
export const BOARD = 1040;

export type Side = 'corner' | 'bottom' | 'left' | 'top' | 'right';
export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
  side: Side;
}

/** Кольцо клеток по краю квадрата: четыре угла и поровну клеток на каждой стороне. */
function ring(count: number, size: number, depth: number, inset: number): Cell[] {
  const per = count / 4;
  const step = (size - 2 * depth) / (per - 1);
  const far = size - depth;
  return Array.from({ length: count }, (_, i) => {
    const side = Math.floor(i / per);
    const k = i % per;
    const at = (x: number, y: number, w: number, h: number, s: Side): Cell => ({ x: x + inset, y: y + inset, w, h, side: s });
    if (k === 0) return at(side === 0 || side === 3 ? far : 0, side < 2 ? far : 0, depth, depth, 'corner');
    if (side === 0) return at(far - k * step, far, step, depth, 'bottom');
    if (side === 1) return at(0, far - k * step, depth, step, 'left');
    if (side === 2) return at(depth + (k - 1) * step, 0, step, depth, 'top');
    return at(far, depth + (k - 1) * step, depth, step, 'right');
  });
}

/** Внешний круг, «Долина»: 8 клеток на сторону. */
export const VALLEY_DEPTH = 136;
export const VALLEY_CELLS = ring(28, BOARD, VALLEY_DEPTH, 0);

/** Внутренний круг, «Плато»: 7 клеток на сторону. */
const PLATEAU_INSET = 150;
const PLATEAU_DEPTH = 86;
export const PLATEAU_CELLS = ring(24, BOARD - 2 * PLATEAU_INSET, PLATEAU_DEPTH, PLATEAU_INSET);

/** Отступ до свободной середины доски: с внутренним кругом и без него. */
export const CENTER_TIGHT = PLATEAU_INSET + PLATEAU_DEPTH + 10;
export const CENTER_WIDE = VALLEY_DEPTH + 12;

/** Места фишек на одной клетке. Пока фишек мало, они стоят на знаке и не закрывают название, потом занимают всю клетку. */
export function seat(cell: Cell, label: 'above' | 'below', i: number, n: number): { x: number; y: number; size: number } {
  // Сколько места по высоте занимает название: у улиц оно сверху, у остальных клеток под знаком.
  const big = cell.h > 120;
  const taken = label === 'below' ? cell.h / 2 - (cell.side === 'corner' && big ? 9 : big ? 17 : 10) : cell.side === 'bottom' ? 60 : cell.side === 'top' ? 36 : 48;
  const band = label === 'above' && (cell.side === 'left' || cell.side === 'right') ? 28 : 0;
  const x = cell.x + (cell.side === 'right' ? band : 0);
  const w = cell.w - band;
  const plan = (top: number, h: number) => {
    let best = { cols: 1, size: 0, top, h };
    for (let cols = 1; cols <= n; cols++) {
      const size = Math.min(62, (w - 6) / cols - 4, h / Math.ceil(n / cols) - 4);
      if (size > best.size) best = { cols, size, top, h };
    }
    return best;
  };
  const clear = label === 'below' ? plan(4, cell.h - taken - 4) : plan(taken, cell.h - taken - 2);
  const p = clear.size >= 38 ? clear : plan(3, cell.h - 6);
  const rows = Math.ceil(n / p.cols);
  const pitch = p.size + 4;
  const inRow = Math.min(p.cols, n - Math.floor(i / p.cols) * p.cols);
  return {
    x: x + w / 2 + ((i % p.cols) - (inRow - 1) / 2) * pitch,
    y: cell.y + p.top + p.h / 2 + (Math.floor(i / p.cols) - (rows - 1) / 2) * pitch,
    size: p.size,
  };
}
