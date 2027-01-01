/* eslint-disable @typescript-eslint/no-explicit-any */
/** Чего не хватает браузерам телевизоров 2018–2020 годов (Chromium 63–76). */
const define = (proto: any, name: string, value: unknown) => {
  if (!proto[name]) Object.defineProperty(proto, name, { value, writable: true, configurable: true });
};

define(Array.prototype, 'flat', function (this: unknown[], depth = 1): unknown[] {
  return this.reduce<unknown[]>((acc, x) => acc.concat(Array.isArray(x) && depth > 1 ? (x as any).flat(depth - 1) : x), []);
});
define(Array.prototype, 'flatMap', function (this: unknown[], f: (x: unknown, i: number) => unknown): unknown[] {
  return this.reduce<unknown[]>((acc, x, i) => acc.concat(f(x, i)), []);
});
define(Object, 'fromEntries', (list: Iterable<[string, unknown]>) => {
  const o: Record<string, unknown> = {};
  for (const [k, v] of list) o[k] = v;
  return o;
});
// Preact 11 планирует перерисовку через queueMicrotask, а он появился только в Chromium 71.
if (!window.queueMicrotask) window.queueMicrotask = (f: () => void) => void Promise.resolve().then(f);
if (typeof (window as any).globalThis === 'undefined') (window as any).globalThis = window;
// Партия без сервера идёт прямо в браузере телевизора, а копировать объекты он умеет только с Chromium 98.
if (typeof window.structuredClone !== 'function') window.structuredClone = ((x: unknown) => JSON.parse(JSON.stringify(x))) as typeof structuredClone;

export {};
