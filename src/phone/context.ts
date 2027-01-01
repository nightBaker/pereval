import type { ClientMessage } from '../shared/protocol.ts';
import type { Action, CurrencyId, Player, PublicState } from '../shared/types.ts';
import { fill, money } from '../ui/format.ts';
import type { Snapshot } from '../ui/socket.ts';

/** Всё, что нужно экранам телефона. */
export interface Ctx {
  snap: Snapshot;
  s: PublicState;
  me: Player;
  host: boolean;
  busy: boolean;
  act(...a: Action[]): void;
  send(m: ClientMessage): void;
  $: (n: number, plus?: boolean) => string;
  text: (t: string) => string;
}

export function makeCtx(snap: Snapshot, me: Player, busy: boolean, send: (m: ClientMessage) => void): Ctx {
  const c: CurrencyId = snap.s.settings.currency;
  return {
    snap, s: snap.s, me, busy, send,
    host: snap.s.hostId === me.id,
    act: (...list) => list.forEach((a) => send({ m: 'act', a, v: snap.s.version })),
    $: (n, plus) => money(n, c, plus),
    text: (t) => fill(t, c),
  };
}
