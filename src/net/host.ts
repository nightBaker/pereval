import { GameError } from '../shared/engine.ts';
import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';
import type { Client, Room } from '../shared/room.ts';
import { BROKERS, type Broker, type Mqtt } from './mqtt.ts';
import { copy, diff } from './patch.ts';
import { Peer, canPeer } from './peer.ts';
import { PROTOCOL, Pipe, type Frame } from './pipe.ts';
import { Relays } from './relays.ts';
import { deriveKeys, type Keys } from './secret.ts';

/** Телефон молчит столько времени: считаем, что он не на связи. */
const SILENCE = 15_000;
/** Через сколько снова пробовать прямую связь. */
const RETRY = [12_000, 15_000, 30_000, 60_000];

interface Guest {
  sid: string;
  cid: string;
  client: Client;
  pipe: Pipe;
  heard: number;
  via: Mqtt | null;
  last: unknown;
  budget: number;
  peer: Peer | null;
  offer: number;
  tries: number;
  nextTry: number;
  pinged: number;
}

/** Телевизор держит партию у себя и принимает телефоны: напрямую, а если не вышло, через посредников. */
export class Host {
  private guests = new Map<string, Guest>();
  private relays: Relays;
  private beat: ReturnType<typeof setInterval>;
  private was = false;

  static async start(room: Room, opts: { brokers?: Broker[]; onNet?(up: boolean): void } = {}): Promise<Host> {
    return new Host(room, await deriveKeys(room.code), opts);
  }

  private constructor(private room: Room, private keys: Keys, private opts: { brokers?: Broker[]; onNet?(up: boolean): void }) {
    this.relays = new Relays(opts.brokers ?? BROKERS, keys, [`pereval/${keys.topic}/tv`], (f, from) => this.relayed(f, from), (from) => {
      // Телефоны могли ждать, пока телевизор вернётся.
      if (from.open) this.relays.send(`pereval/${keys.topic}/all`, { s: '', k: 'up' }, from);
      if (this.relays.up !== this.was) this.opts.onNet?.((this.was = this.relays.up));
    });
    this.beat = setInterval(() => this.tick(), 250);
  }

  /** Сколько телефонов сейчас связано напрямую и через посредников. */
  get paths(): { direct: number; relay: number } {
    const all = [...this.guests.values()];
    const direct = all.filter((g) => g.peer?.alive).length;
    return { direct, relay: all.length - direct };
  }

  wake(): void {
    this.relays.wake();
  }

  close(): void {
    clearInterval(this.beat);
    for (const g of [...this.guests.values()]) this.drop(g);
    this.relays.close();
  }

  // ─── Приём ─────────────────────────────────────────────────────────────────

  private relayed(f: Frame, from: Mqtt): void {
    const g = this.guests.get(f.s);
    if (g) {
      if (f.k === 'hi') return this.relays.send(this.topic(g.cid), { s: g.sid, k: 'ok' }, from);
      g.via = from;
      return this.take(g, f, null);
    }
    if (!/^[a-z0-9]{6,20}$/.test(f.c ?? '') || !/^[a-z0-9]{6,20}$/.test(f.s ?? '')) return;
    if (f.k !== 'hi') {
      if (f.k !== 'bye') this.relays.send(this.topic(f.c!), { s: f.s, k: 'gone' }, from);
      return;
    }
    if (f.v !== PROTOCOL) return this.relays.send(this.topic(f.c!), { s: f.s, k: 'old', v: PROTOCOL }, from);
    if (this.guests.size < 40) this.welcome(f.s, f.c!, from);
  }

  private topic(cid: string): string {
    return `pereval/${this.keys.topic}/${cid}`;
  }

  private welcome(sid: string, cid: string, via: Mqtt): void {
    const now = Date.now();
    const g: Guest = {
      sid, cid, via, heard: now, last: null, budget: 40, peer: null, offer: 0, tries: 0, nextTry: canPeer() ? now + 100 : Infinity, pinged: 0,
      client: { send: (m) => this.tell(g, m) },
      pipe: new Pipe((f, again) => this.transmit(g, { s: sid, ...f }, again), (d) => this.message(g, d)),
    };
    this.guests.set(sid, g);
    this.relays.send(this.topic(cid), { s: sid, k: 'ok' }, via);
  }

  private take(g: Guest, f: Frame, peer: Peer | null): void {
    g.heard = Date.now();
    if (f.k === 'bye') return this.drop(g);
    g.pipe.acked(f.a);
    if (f.k === 'd') g.pipe.receive(f.n ?? 0, f.d);
    else if (f.k === 'p') {
      const answer: Frame = { s: g.sid, k: 'a', a: g.pipe.seen };
      if (peer) peer.send(JSON.stringify(answer));
      else this.relays.send(this.topic(g.cid), answer, g.via);
    }
  }

  private message(g: Guest, d: unknown): void {
    const box = d as { m?: ClientMessage; r?: string; i?: number; sdp?: string };
    if (box?.r === 'answer') {
      if (g.peer && box.i === g.offer) g.peer.accept(String(box.sdp)).catch(() => g.peer?.close());
      return;
    }
    if (box?.r === 'no') {
      g.nextTry = Infinity;
      return g.peer?.close();
    }
    const msg = box?.m;
    if (!msg || typeof msg !== 'object' || --g.budget < 0) return;
    try {
      if (msg.m === 'join') {
        this.room.detach(g.client);
        this.room.join(g.client, String(msg.name ?? ''));
      } else if (msg.m === 'resume') {
        if (!this.room.resume(g.client, String(msg.token))) g.client.send({ m: 'error', text: 'Войдите в партию заново.', fatal: true });
      } else if (msg.m !== 'tv' && msg.m !== 'ping') this.room.handle(g.client, msg);
    } catch (e) {
      if (!(e instanceof GameError)) console.error('Ошибка при обработке сообщения:', e);
      g.client.send({ m: 'error', text: e instanceof GameError ? e.message : 'Что-то пошло не так. Попробуйте ещё раз.' });
    }
  }

  // ─── Отправка ──────────────────────────────────────────────────────────────

  private tell(g: Guest, m: ServerMessage): void {
    if (m.m !== 'state') return g.pipe.send({ m });
    const fresh = copy(m);
    const change = g.last ? diff(g.last, fresh) : null;
    if (g.last && !change) return;
    g.pipe.send(change ? { p: change } : { m: fresh });
    g.last = fresh;
  }

  private transmit(g: Guest, f: Frame, again: boolean): void {
    const direct = g.peer?.alive;
    if (direct) g.peer!.send(JSON.stringify(f));
    if (!direct || again) this.relays.send(this.topic(g.cid), f, again ? null : g.via);
  }

  // ─── Раз в четверть секунды ────────────────────────────────────────────────

  private tick(): void {
    const now = Date.now();
    for (const g of [...this.guests.values()]) {
      if (now - g.heard > SILENCE || g.pipe.backlog > 400) {
        this.drop(g);
        continue;
      }
      g.budget = Math.min(40, g.budget + 2.5);
      g.pipe.tick(now);
      if (g.peer?.open) {
        if (now - g.peer.heard > SILENCE) g.peer.close();
        else if (now - g.pinged > 2500) {
          g.pinged = now;
          g.peer.send(JSON.stringify({ s: g.sid, k: 'a', a: g.pipe.seen }));
        }
      } else if (now >= g.nextTry && now - g.heard < 5000) void this.callPeer(g);
    }
  }

  private async callPeer(g: Guest): Promise<void> {
    g.nextTry = Date.now() + RETRY[Math.min(g.tries++, RETRY.length - 1)];
    g.peer?.close();
    const no = ++g.offer;
    try {
      const peer: Peer = new Peer({
        frame: (t) => {
          const f = JSON.parse(t) as Frame;
          if (f.s === g.sid) this.take(g, f, peer);
        },
        up: () => {
          g.tries = 0;
          g.nextTry = Infinity;
        },
        down: () => {
          if (g.peer !== peer) return;
          g.peer = null;
          if (g.nextTry === Infinity) g.nextTry = Date.now() + 1500;
          g.pipe.hurry();
        },
      });
      g.peer = peer;
      const sdp = await peer.offer();
      if (g.peer === peer && this.guests.has(g.sid)) g.pipe.send({ r: 'offer', i: no, sdp });
    } catch {
      g.peer?.close();
    }
  }

  private drop(g: Guest): void {
    if (!this.guests.delete(g.sid)) return;
    const peer = g.peer;
    g.peer = null;
    peer?.close();
    this.room.detach(g.client);
  }
}
