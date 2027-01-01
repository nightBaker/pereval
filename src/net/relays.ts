import { Mqtt, type Broker } from './mqtt.ts';
import type { Frame } from './pipe.ts';
import { randomId, seal, unseal, type Keys } from './secret.ts';

/** Все посредники разом. Обычные письма идут через самого быстрого, повторы и приветствия через всех. */
export class Relays {
  private list: Mqtt[];

  constructor(brokers: Broker[], private keys: Keys, topics: string[], onFrame: (f: Frame, from: Mqtt) => void, onState: (from: Mqtt) => void) {
    const id = `pv${randomId(8)}`;
    const got = (bytes: Uint8Array, from: Mqtt) =>
      void unseal(keys.key, bytes).then((f) => {
        if (f && typeof f === 'object' && typeof (f as Frame).k === 'string') onFrame(f as Frame, from);
      });
    this.list = brokers.map((b) => new Mqtt(b, id, topics, got, onState));
  }

  get up(): boolean {
    return this.list.some((m) => m.open);
  }

  send(topic: string, f: Frame, prefer: Mqtt | null): void {
    void seal(this.keys.key, f).then((bytes) => this.raw(topic, bytes, prefer));
  }

  raw(topic: string, bytes: Uint8Array, prefer: Mqtt | null): void {
    if (prefer?.open) prefer.send(topic, bytes);
    else for (const m of this.list) m.send(topic, bytes);
  }

  wake(): void {
    for (const m of this.list) m.wake();
  }

  close(): void {
    for (const m of this.list) m.close();
  }
}
