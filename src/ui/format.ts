import { CURRENCIES } from '../shared/data.ts';
import type { CurrencyId } from '../shared/types.ts';

const NB = '\u00A0';
const group = (n: number) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, NB);

/** Сумма в выбранной валюте. Внутри игры все суммы в условных единицах. */
export function money(n: number, c: CurrencyId, plus = false): string {
  const { sign, factor } = CURRENCIES[c];
  const v = Math.round(n * factor);
  return `${v < 0 ? '−' : plus && v > 0 ? '+' : ''}${group(v)}${NB}${sign}`;
}

/** Короткая запись для тесных мест: 12,5 тыс. */
export function shortMoney(n: number, c: CurrencyId): string {
  const { sign, factor } = CURRENCIES[c];
  const v = Math.round(n * factor);
  const abs = Math.abs(v);
  const sgn = v < 0 ? '−' : '';
  const cut = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');
  if (abs >= 1_000_000) return `${sgn}${cut(abs / 1_000_000)}${NB}млн${NB}${sign}`;
  if (abs >= 100_000) return `${sgn}${group(Math.round(abs / 1000))}${NB}тыс.${NB}${sign}`;
  return money(n, c);
}

/** Подставляет суммы в тексты журнала: ⟦500⟧ превращается в «500 $». */
export const fill = (text: string, c: CurrencyId) => text.replace(/⟦(-?\d+)⟧/g, (_, n: string) => money(Number(n), c));

export const percent = (x: number) => `${Math.floor(x * 100 + 1e-9)}%`;

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (x: number) => (x < 10 ? `0${x}` : String(x));
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
