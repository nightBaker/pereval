/** То, что ходит между телевизором и телефоном. */
export interface Frame {
  /** Сеанс телефона. Новый сеанс начинается, когда телефон надолго пропадал или телевизор перезагрузился. */
  s: string;
  /** hi: телефон просится. ok: принят. gone: такого сеанса нет. d: данные. a: подтверждение. p: пульс. bye: ушёл. up: телевизор снова здесь. old: версии не сошлись. */
  k: 'hi' | 'ok' | 'gone' | 'd' | 'a' | 'p' | 'bye' | 'up' | 'old';
  /** Куда отвечать телефону. */
  c?: string;
  v?: number;
  n?: number;
  a?: number;
  d?: unknown;
}

/** Меняется, когда старый телевизор и новый телефон перестают понимать друг друга. */
export const PROTOCOL = 2;

/**
 * Надёжная очередь поверх ненадёжных путей: сообщения доходят по одному разу и по порядку,
 * даже если дорога по пути сменилась, а часть писем потерялась.
 */
export class Pipe {
  private out = 0;
  private inn = 0;
  private unacked: { n: number; d: unknown; at: number; tries: number }[] = [];
  private early = new Map<number, unknown>();
  private ackDue = 0;

  constructor(private transmit: (f: { k: 'd' | 'a'; n?: number; a: number; d?: unknown }, again: boolean) => void, private deliver: (d: unknown) => void) {}

  get backlog(): number {
    return this.unacked.length;
  }

  send(d: unknown): void {
    const n = ++this.out;
    this.unacked.push({ n, d, at: Date.now(), tries: 0 });
    this.ackDue = 0;
    this.transmit({ k: 'd', n, a: this.inn, d }, false);
  }

  /** Номер последнего принятого письма: едет с каждым ответом. */
  get seen(): number {
    return this.inn;
  }

  acked(a: number | undefined): void {
    if (typeof a !== 'number') return;
    while (this.unacked.length && this.unacked[0].n <= a) this.unacked.shift();
  }

  receive(n: number, d: unknown): void {
    if (!this.ackDue) this.ackDue = Date.now() + 60;
    if (n <= this.inn || n > this.inn + 500) return;
    this.early.set(n, d);
    while (this.early.has(this.inn + 1)) {
      const next = this.early.get(++this.inn);
      this.early.delete(this.inn);
      this.deliver(next);
    }
  }

  /** Вызывается несколько раз в секунду: подтверждает принятое и повторяет потерянное. */
  tick(now: number): void {
    let sent = 0;
    for (const m of this.unacked) {
      if (now - m.at < Math.min(4000, 1100 + 500 * m.tries)) continue;
      m.at = now;
      m.tries++;
      this.ackDue = 0;
      this.transmit({ k: 'd', n: m.n, a: this.inn, d: m.d }, true);
      if (++sent >= 6) break;
    }
    if (this.ackDue && now >= this.ackDue) {
      this.ackDue = 0;
      this.transmit({ k: 'a', a: this.inn }, false);
    }
  }

  /** После смены пути не ждём: всё недошедшее уходит заново с ближайшим тиком. */
  hurry(): void {
    for (const m of this.unacked) m.at = 0;
  }
}
