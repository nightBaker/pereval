/** Самый простой клиент MQTT 3.1.1 поверх WebSocket: подписка, отправка, пульс, переподключение. */
export interface Broker {
  name: string;
  url: string;
}

/** Бесплатные посредники, которые открыты для всех. Если один не отвечает, работают остальные. */
export const BROKERS: Broker[] = [
  { name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { name: 'Mosquitto', url: 'wss://test.mosquitto.org:8081/mqtt' },
  { name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
];

const PULSE = 20_000;
const PATIENCE = 10_000;

const text = (s: string) => {
  const b = new TextEncoder().encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};

export class Mqtt {
  open = false;
  private ws: WebSocket | null = null;
  private buf = new Uint8Array(0);
  private tries = 0;
  private heard = 0;
  private asked = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pulse: ReturnType<typeof setInterval>;
  private closed = false;

  constructor(readonly broker: Broker, private id: string, private topics: string[], private onData: (bytes: Uint8Array, from: Mqtt) => void, private onState: (from: Mqtt) => void) {
    this.pulse = setInterval(() => this.check(), 2000);
    this.connect();
  }

  send(topic: string, payload: Uint8Array): boolean {
    if (!this.open) return false;
    const head = text(topic);
    const body = new Uint8Array(head.length + payload.length);
    body.set(head);
    body.set(payload, head.length);
    this.packet(0x30, body);
    return true;
  }

  /** Телефон проснулся или вернулся интернет: мёртвое соединение меняем сразу, живое проверяем. */
  wake(): void {
    if (this.closed) return;
    if (!this.ws || this.ws.readyState > 1) {
      this.tries = 0;
      this.connect();
    } else if (this.open) this.ask(3000);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.pulse);
    this.drop();
  }

  private limit = PATIENCE;
  private ask(limit: number): void {
    if (this.asked) return;
    this.asked = Date.now();
    this.limit = limit;
    this.packet(0xc0, new Uint8Array(0));
  }

  private check(): void {
    const now = Date.now();
    if (!this.ws) return;
    if (this.asked ? now - this.asked > this.limit : !this.open && now - this.heard > PATIENCE) return this.fail();
    if (this.open && !this.asked && now - this.heard > PULSE) this.ask(PATIENCE);
  }

  private connect(): void {
    this.drop();
    if (this.closed) return;
    this.heard = Date.now();
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.broker.url, ['mqtt']);
    } catch {
      return this.fail();
    }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => this.packet(0x10, new Uint8Array([...text('MQTT'), 4, 2, 0, 60, ...text(`${this.id}${Math.floor(Math.random() * 1e6)}`)]));
    ws.onmessage = (e) => ws === this.ws && this.read(new Uint8Array(e.data as ArrayBuffer));
    ws.onclose = () => ws === this.ws && this.fail();
  }

  private drop(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const ws = this.ws;
    this.ws = null;
    this.buf = new Uint8Array(0);
    this.asked = 0;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = null;
      try {
        ws.close();
      } catch {
        // Уже закрыт.
      }
    }
    if (this.open) {
      this.open = false;
      this.onState(this);
    }
  }

  private fail(): void {
    this.drop();
    if (!this.closed) this.retry = setTimeout(() => this.connect(), Math.min(20_000, 800 * 2 ** this.tries++));
  }

  private packet(head: number, body: Uint8Array): void {
    if (!this.ws || this.ws.readyState !== 1) return;
    const size: number[] = [];
    let n = body.length;
    do {
      const d = n % 128;
      n = Math.floor(n / 128);
      size.push(n ? d | 128 : d);
    } while (n);
    const out = new Uint8Array(1 + size.length + body.length);
    out[0] = head;
    out.set(size, 1);
    out.set(body, 1 + size.length);
    this.ws.send(out.buffer as ArrayBuffer);
  }

  private read(part: Uint8Array): void {
    this.heard = Date.now();
    this.asked = 0;
    let buf = part;
    if (this.buf.length) {
      buf = new Uint8Array(this.buf.length + part.length);
      buf.set(this.buf);
      buf.set(part, this.buf.length);
    }
    for (;;) {
      let i = 1;
      let n = 0;
      let mul = 1;
      let more = buf.length > 1;
      while (more && i < buf.length) {
        const b = buf[i++];
        n += (b & 127) * mul;
        mul *= 128;
        more = !!(b & 128);
      }
      if (buf.length < 2 || more || buf.length < i + n) break;
      const kind = buf[0] >> 4;
      const body = buf.subarray(i, i + n);
      buf = buf.subarray(i + n);
      if (kind === 2) {
        if (body[1]) return this.fail();
        this.packet(0x82, new Uint8Array([0, 1, ...this.topics.flatMap((t) => [...text(t), 0])]));
      } else if (kind === 9) {
        if (body[2] === 128) return this.fail();
        this.tries = 0;
        this.open = true;
        this.onState(this);
      } else if (kind === 3) {
        const skip = 2 + ((body[0] << 8) | body[1]);
        this.onData(body.slice(skip), this);
      }
    }
    this.buf = buf.slice();
  }
}
