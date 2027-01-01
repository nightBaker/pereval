import type { Broker } from '../net/mqtt.ts';

/** Только для проверок на своём компьютере: ?brokers=1881,1882 вместо публичных посредников и ?pace=0.1 для быстрых ботов. */
const here = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const ask = (name: string) => (here ? new RegExp(`[?&]${name}=([\\d.,]+)`).exec(location.search)?.[1] : undefined);

export const localBrokers = (): Broker[] | undefined => ask('brokers')?.split(',').map((p) => ({ name: p, url: `ws://localhost:${p}` }));
export const localPace = (): number | undefined => (ask('pace') ? Number(ask('pace')) : undefined);
