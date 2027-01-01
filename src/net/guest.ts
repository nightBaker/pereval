import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';
import type { Link, LinkHandlers, LinkStatus, OpenLink } from '../ui/socket.ts';
import { BROKERS, type Broker, type Mqtt } from './mqtt.ts';
import { patch, type Patch } from './patch.ts';
import { Peer, canPeer } from './peer.ts';
import { PROTOCOL, Pipe, type Frame } from './pipe.ts';
import { Relays } from './relays.ts';
import { deriveKeys, randomId, seal, type Keys } from './secret.ts';

const HELLO = 900;
/** Телевизор молчит столько времени: показываем, что связи нет. */
const QUIET = 9000;
const SLOW = 9000;
const GIVE_UP = 20_000;

/** Телефон без сервера: находит телевизор по коду партии. find отдаёт код из адреса или из памяти, пустая строка означает, что его введут руками. */
export function openGuest(find: () => string, opts: { brokers?: Broker[] } = {}): OpenLink {
  return (h: LinkHandlers): Link => new Guest(h, find(), opts.brokers ?? BROKERS);
}

class Guest implements Link {
  private keys: Keys | null = null;
  private relays: Relays | null = null;
  private cid = randomId();
  private sid = '';
  private phase: 'idle' | 'opening' | 'open' = 'idle';
  private since = 0;
  private said = 0;
  private heard = 0;
  private via: Mqtt | null = null;
  private pipe!: Pipe;
  private peer: Peer | null = null;
  private peerSaid = 0;
  private snapshot: unknown = null;
  private joining: ClientMessage | null = null;
  private code = '';
  private status: LinkStatus | '' = '';
  private slow = false;
  private bye: Uint8Array | null = null;
  private closed = false;
  private beat = setInterval(() => this.tick(), 250);

  constructor(private h: LinkHandlers, code: string, private brokers: Broker[]) {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.awake);
      window.addEventListener('online', this.awake);
      window.addEventListener('pagehide', this.leave);
      window.addEventListener('pageshow', this.awake);
    }
    queueMicrotask(() => {
      if (code) return void this.begin(code);
      // Код ещё не известен: форма входа уже должна работать.
      this.set('online');
      this.h.onOpen();
    });
  }

  send(m: ClientMessage): void {
    if (m.m === 'join' && (this.phase !== 'open' || m.code !== this.code)) {
      this.joining = m;
      if (m.code !== this.code || this.phase === 'idle') void this.begin(m.code);
      return;
    }
    if (this.phase === 'open') this.pipe.send({ m });
  }

  close(): void {
    this.closed = true;
    clearInterval(this.beat);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.awake);
      window.removeEventListener('online', this.awake);
      window.removeEventListener('pagehide', this.leave);
      window.removeEventListener('pageshow', this.awake);
    }
    this.leave();
    this.hangUp();
    this.relays?.close();
  }

  // ─── Вход ──────────────────────────────────────────────────────────────────

  private async begin(code: string): Promise<void> {
    this.code = code;
    this.phase = 'opening';
    this.since = Date.now();
    this.set('connecting');
    this.relays?.close();
    this.relays = null;
    const keys = await deriveKeys(code);
    if (this.closed || this.code !== code) return;
    this.keys = keys;
    this.relays = new Relays(this.brokers, keys, [`pereval/${keys.topic}/${this.cid}`, `pereval/${keys.topic}/all`], (f, from) => this.relayed(f, from), (from) => from.open && this.phase === 'opening' && this.hello());
    this.knock();
  }

  /** Новый сеанс: старый телевизор уже забыл. */
  private knock(): void {
    this.hangUp();
    this.sid = randomId();
    this.snapshot = null;
    this.pipe = new Pipe((f, again) => this.transmit({ s: this.sid, c: this.cid, ...f }, again), (d) => this.message(d));
    this.phase = 'opening';
    this.since = Date.now();
    this.said = 0;
    this.bye = null;
    this.set('connecting');
    const sid = this.sid;
    void seal(this.keys!.key, { s: sid, k: 'bye', c: this.cid }).then((b) => sid === this.sid && (this.bye = b));
    this.hello();
  }

  private hello(): void {
    this.said = Date.now();
    this.relays?.send(this.tv, { s: this.sid, k: 'hi', c: this.cid, v: PROTOCOL }, null);
  }

  private get tv(): string {
    return `pereval/${this.keys!.topic}/tv`;
  }

  private set(s: LinkStatus): void {
    if (s === this.status) return;
    this.status = s;
    this.h.onStatus(s);
  }

  private note(slow: boolean): void {
    if (slow === this.slow) return;
    this.slow = slow;
    this.h.onNotice?.(slow ? 'Телевизор пока не отвечает. Проверьте, что игра на нём открыта.' : '');
  }

  // ─── Приём ─────────────────────────────────────────────────────────────────

  private relayed(f: Frame, from: Mqtt): void {
    if (f.k === 'up') {
      if (this.phase === 'opening') this.hello();
      else if (this.phase === 'open') this.ping(true);
      return;
    }
    if (f.s !== this.sid) return;
    if (f.k === 'ok') {
      if (this.phase !== 'opening') return;
      this.via = from;
      this.phase = 'open';
      this.heard = this.said = Date.now();
      this.note(false);
      this.set('online');
      const join = this.joining;
      this.joining = null;
      if (join) this.pipe.send({ m: join });
      else this.h.onOpen();
      return;
    }
    if (f.k === 'gone') {
      if (this.phase === 'open') this.knock();
      return;
    }
    if (f.k === 'old') {
      this.stop((f.v ?? 0) < PROTOCOL ? 'На телевизоре открыта старая версия игры. Обновите там страницу.' : 'Эта страница устарела. Обновите её.');
      return;
    }
    this.via = from;
    this.take(f);
  }

  private take(f: Frame): void {
    if (this.phase !== 'open') return;
    this.heard = Date.now();
    this.set('online');
    this.pipe.acked(f.a);
    if (f.k === 'd') this.pipe.receive(f.n ?? 0, f.d);
  }

  private message(d: unknown): void {
    const box = d as { m?: ServerMessage; p?: Patch; r?: string; i?: number; sdp?: string };
    if (box.r === 'offer') return void this.answerPeer(box.i ?? 0, String(box.sdp));
    if (box.p) {
      this.snapshot = patch(this.snapshot, box.p);
      this.h.onMessage(this.snapshot as ServerMessage);
    } else if (box.m) {
      if (box.m.m === 'state') this.snapshot = box.m;
      this.h.onMessage(box.m);
    }
  }

  private async answerPeer(no: number, sdp: string): Promise<void> {
    this.hangUp();
    if (!canPeer()) return this.pipe.send({ r: 'no' });
    const pipe = this.pipe;
    try {
      const peer: Peer = new Peer({
        frame: (t) => {
          const f = JSON.parse(t) as Frame;
          if (f.s === this.sid) this.take(f);
        },
        up: () => this.ping(false),
        down: () => {
          if (this.peer !== peer) return;
          this.peer = null;
          this.pipe.hurry();
          this.ping(true);
        },
      });
      this.peer = peer;
      const answer = await peer.answer(sdp);
      if (this.peer === peer && pipe === this.pipe) pipe.send({ r: 'answer', i: no, sdp: answer });
    } catch {
      this.hangUp();
    }
  }

  private hangUp(): void {
    const peer = this.peer;
    this.peer = null;
    peer?.close();
  }

  // ─── Отправка ──────────────────────────────────────────────────────────────

  private transmit(f: Frame, again: boolean): void {
    const direct = this.peer?.alive;
    if (direct) this.peer!.send(JSON.stringify(f));
    if (!direct || again) this.relays?.send(this.tv, f, again ? null : this.via);
  }

  private ping(everywhere: boolean): void {
    if (this.phase !== 'open') return;
    this.said = Date.now();
    const f: Frame = { s: this.sid, k: 'p', c: this.cid, a: this.pipe.seen };
    if (this.peer?.open) this.peer.send(JSON.stringify(f));
    if (everywhere || !this.peer?.alive) this.relays?.send(this.tv, f, everywhere ? null : this.via);
  }

  private tick(): void {
    const now = Date.now();
    if (this.phase === 'opening') {
      if (this.relays && now - this.said > HELLO) this.hello();
      if (now - this.since > SLOW) this.note(true);
      if (this.joining && now - this.since > GIVE_UP) this.stop('Телевизор не отвечает. Проверьте код и откройте игру на телевизоре.');
      return;
    }
    if (this.phase !== 'open') return;
    const quiet = now - this.heard;
    if (quiet > QUIET) this.set('offline');
    this.note(quiet > QUIET + 6000);
    if (this.peer?.open && now - this.peerSaid > 2500) {
      this.peerSaid = now;
      this.peer.send(JSON.stringify({ s: this.sid, k: 'p', a: this.pipe.seen }));
      // По запасному пути тоже иногда отзываемся, чтобы он был готов.
      if (now - this.said > 20_000) this.ping(false);
    } else if (!this.peer?.alive && now - this.said > (quiet > 5000 ? 1500 : 4000)) this.ping(quiet > 5000);
    this.pipe.tick(now);
  }

  /** Войти не вышло: возвращаемся к форме с кодом. */
  private stop(text: string): void {
    this.joining = null;
    this.phase = 'idle';
    this.code = '';
    this.relays?.close();
    this.relays = null;
    this.note(false);
    this.set('online');
    this.h.onMessage({ m: 'error', text });
  }

  // ─── Сон и пробуждение ─────────────────────────────────────────────────────

  private awake = (): void => {
    if (document.visibilityState !== 'visible' || !this.relays) return;
    this.relays.wake();
    if (this.phase === 'opening') return this.hello();
    if (this.phase !== 'open') return;
    this.pipe.hurry();
    this.ping(true);
  };

  /** Страницу закрывают: телевизор узнаёт об этом сразу. */
  private leave = (): void => {
    if (this.phase !== 'open') return;
    this.peer?.send(JSON.stringify({ s: this.sid, k: 'bye' }));
    if (this.bye) this.relays?.raw(this.tv, this.bye, null);
  };
}
