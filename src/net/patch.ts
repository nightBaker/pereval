/**
 * Разница между двумя снимками партии. Снимок весит 15 КБ, а меняется за ход несколько чисел,
 * поэтому по сети уходит только разница.
 */
export type Patch =
  | [0, unknown]
  /** Объект: что изменилось и какие поля исчезли. */
  | [1, Record<string, Patch>, string[]?]
  /** Массив: сколько убрать с начала, сколько элементов стало, что изменилось, что добавлено в конец. */
  | [2, number, number, Record<string, Patch>, unknown[]];

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
const plain = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (plain(a) && plain(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
  }
  return false;
}

/** null, если разницы нет. Оба снимка должны быть чистым JSON. */
export function diff(a: unknown, b: unknown): Patch | null {
  if (a === b) return null;
  if (Array.isArray(a) && Array.isArray(b)) {
    // Журнал и события растут с конца и обрезаются с начала.
    let skip = 0;
    if (b.length && a.length && !same(a[0], b[0])) {
      const at = a.findIndex((x) => same(x, b[0]));
      if (at > 0) skip = at;
    }
    const kept = Math.min(a.length - skip, b.length);
    const inner: Record<string, Patch> = {};
    for (let i = 0; i < kept; i++) {
      const d = diff(a[i + skip], b[i]);
      if (d) inner[i] = d;
    }
    if (!skip && a.length === b.length && !Object.keys(inner).length) return null;
    return smaller([2, skip, kept, inner, b.slice(kept)], b);
  }
  if (plain(a) && plain(b)) {
    const inner: Record<string, Patch> = {};
    const gone = Object.keys(a).filter((k) => !(k in b));
    for (const k of Object.keys(b)) {
      const d = k in a ? diff(a[k], b[k]) : ([0, b[k]] as Patch);
      if (d) inner[k] = d;
    }
    if (!gone.length && !Object.keys(inner).length) return null;
    return gone.length ? [1, inner, gone] : [1, inner];
  }
  return [0, b];
}

const smaller = (p: Patch, whole: unknown): Patch => (JSON.stringify(p).length > JSON.stringify(whole).length + 4 ? [0, whole] : p);

/** Возвращает новый снимок, старый не трогает. */
export function patch(a: unknown, p: Patch): unknown {
  if (p[0] === 0) return p[1];
  if (p[0] === 1) {
    const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
    for (const k of p[2] ?? []) delete out[k];
    for (const k of Object.keys(p[1])) out[k] = patch(out[k], p[1][k]);
    return out;
  }
  const [, skip, kept, inner, tail] = p;
  const out = (a as unknown[]).slice(skip, skip + kept);
  for (const k of Object.keys(inner)) out[Number(k)] = patch(out[Number(k)], inner[k]);
  return out.concat(tail);
}

export const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T & Json as T;
