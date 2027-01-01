import { afterEach, describe, expect, it } from 'vitest';
import { startBroker } from '../scripts/broker.mjs';
import { openGuest } from '../src/net/guest.ts';
import { Host } from '../src/net/host.ts';
import { copy, diff, patch } from '../src/net/patch.ts';
import { Pipe } from '../src/net/pipe.ts';
import { CODE_LENGTH, cleanCode, deriveKeys, newCode, randomId, randomSeed, seal, unseal } from '../src/net/secret.ts';
import { publicView } from '../src/shared/engine.ts';
import type { ServerMessage } from '../src/shared/protocol.ts';
import { Room, type RoomSave } from '../src/shared/room.ts';
import type { Link, LinkStatus } from '../src/ui/socket.ts';

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function until(ok: () => unknown, what: string, ms = 9000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`Не дождались: ${what}`);
    await wait(20);
  }
}

describe('код партии', () => {
  it('понимает русские буквы, пробелы и регистр', () => {
    expect(cleanCode(' к7мр зхст ')).toBe('K7MPXCT');
    expect(cleanCode('k7mp-3xct')).toBe('K7MP3XCT');
  });
  it('случайный код читается обратно без потерь', () => {
    for (let i = 0; i < 50; i++) {
      const c = newCode();
      expect(c).toHaveLength(CODE_LENGTH);
      expect(cleanCode(c.toLowerCase())).toBe(c);
    }
  });
  it('чужой код не открывает письмо', async () => {
    const [a, b] = await Promise.all([deriveKeys('K7MP3XCT', 1000), deriveKeys('K7MP3XCA', 1000)]);
    expect(a.topic).not.toBe(b.topic);
    const box = await seal(a.key, { secret: 1 });
    expect(await unseal(a.key, box)).toEqual({ secret: 1 });
    expect(await unseal(b.key, box)).toBeNull();
  });
});

describe('разница снимков', () => {
  it('сходится на целой партии ботов и весит намного меньше снимка', async () => {
    const room = new Room('TEST', { secret: randomId, seed: () => 5, pace: 0 });
    let last: unknown = null;
    let mine: unknown = null;
    let whole = 0;
    let small = 0;
    let bad = 0;
    room.attachTv({ send: (m) => {
      if (m.m !== 'state') return;
      const fresh = copy(m);
      const text = JSON.stringify(fresh);
      const d = last ? diff(last, fresh) : null;
      const before = JSON.stringify(mine);
      const next = d ? patch(mine, JSON.parse(JSON.stringify(d))) : last ? mine : fresh;
      if (JSON.stringify(mine) !== before) bad++;
      mine = next;
      last = fresh;
      if (JSON.stringify(sorted(mine)) !== JSON.stringify(sorted(fresh))) bad++;
      whole += text.length;
      small += JSON.stringify(d ?? '').length;
    } }, [], room.key);
    for (let i = 0; i < 6; i++) room.handle([...(room as unknown as { seats: Set<{ client: never }> }).seats][0].client, { m: 'bot', add: true });
    room.handle([...(room as unknown as { seats: Set<{ client: never }> }).seats][0].client, { m: 'start' });
    await until(() => room.state.phase === 'over', 'конец партии', 20_000);
    room.close();
    expect(bad).toBe(0);
    expect(small).toBeLessThan(whole / 8);
  }, 25_000);
});

const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x);

describe('надёжная очередь', () => {
  it('доставляет всё по порядку и по одному разу, даже если половина писем теряется', () => {
    const got: number[] = [];
    let now = 0;
    let n = 0;
    let seed = 7;
    const lose = (_: number) => (seed = (seed * 16807) % 2147483647) % 2 === 0;
    const b: Pipe = new Pipe((f) => void (lose(n++) || a.acked(f.a)), (d) => got.push(d as number));
    const a: Pipe = new Pipe((f) => {
      if (lose(n++) || f.k !== 'd') return;
      b.receive(f.n!, f.d);
      if (n % 3 === 0) b.receive(f.n!, f.d);
    }, () => {});
    for (let i = 1; i <= 40; i++) a.send(i);
    now = Date.now();
    for (let i = 0; i < 400 && a.backlog; i++) {
      now += 500;
      a.tick(now);
      b.tick(now);
    }
    expect(got).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(a.backlog).toBe(0);
  });
});

// ─── Телевизор и телефоны через посредника ───────────────────────────────────

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const f of cleanup.splice(0).reverse()) await f();
});

async function broker(loss = 0) {
  const b = startBroker(0, { loss });
  await b.ready;
  cleanup.push(() => b.stop());
  return b;
}
const at = (...list: { port: number }[]) => list.map((b, i) => ({ name: `б${i}`, url: `ws://127.0.0.1:${b.port}` }));

async function tv(brokers: ReturnType<typeof at>, save?: RoomSave) {
  const room = new Room(save?.state.code ?? newCode(), { secret: randomId, seed: randomSeed, pace: 0 }, save);
  const screen = { send() {} };
  room.attachTv(screen, [], room.key);
  const host = await Host.start(room, { brokers });
  cleanup.push(() => (host.close(), room.close()));
  return { room, host, screen };
}

function phone(code: string, brokers: ReturnType<typeof at>, name: string, token?: string) {
  const p = { status: '' as LinkStatus | '', token: token ?? '', id: '', state: null as Extract<ServerMessage, { m: 'state' }> | null, errors: [] as string[], opens: 0, link: null as unknown as Link, close() {} };
  p.link = openGuest(() => code, { brokers })({
    onOpen() {
      p.opens++;
      p.link.send(p.token ? { m: 'resume', code, token: p.token } : { m: 'join', code, name });
    },
    onMessage(m) {
      if (m.m === 'hello' && m.role === 'player') {
        p.token = m.token;
        p.id = m.id;
      } else if (m.m === 'state') p.state = m;
      else if (m.m === 'error') p.errors.push(m.text);
    },
    onStatus: (s) => (p.status = s),
  });
  p.close = () => p.link.close();
  cleanup.push(p.close);
  return p;
}

const equal = (p: ReturnType<typeof phone>, room: Room) => JSON.stringify(sorted(p.state?.s)) === JSON.stringify(sorted(copy(publicView(room.state, p.id))));

describe('партия без сервера', () => {
  it('телефоны входят, ходят и видят одно и то же', async () => {
    const b = await broker();
    const t = await tv(at(b));
    const a = phone(t.room.code, at(b), 'Аня');
    await until(() => a.state, 'Аня вошла');
    const v = phone(t.room.code, at(b), 'Вера');
    await until(() => v.state && a.state?.s.players.length === 2, 'Вера вошла');
    a.link.send({ m: 'start' });
    await until(() => v.state?.s.phase === 'play', 'старт');
    const first = [a, v].find((p) => p.id === t.room.state.turn.player)!;
    first.link.send({ m: 'act', a: { t: 'roll', dice: 1 }, v: first.state!.s.version });
    await until(() => t.room.state.turn.stage !== 'roll', 'бросок');
    await until(() => equal(a, t.room) && equal(v, t.room), 'снимки сошлись');
    expect(a.errors).toEqual([]);
    // Посредник не видит ни имён, ни кода.
    const wire = b.seen.join('');
    expect(wire).not.toContain(t.room.code);
    expect(wire).not.toContain('players');
  }, 15_000);

  it('переживает потерю писем и отказ одного посредника', async () => {
    const good = await broker(0.35);
    const bad = await broker(0.2);
    const both = at(bad, good);
    const t = await tv(both);
    const a = phone(t.room.code, both, 'Аня');
    await until(() => a.state, 'Аня вошла');
    for (let i = 0; i < 3; i++) a.link.send({ m: 'bot', add: true });
    await until(() => a.state?.s.players.length === 4, 'боты', 12_000);
    await bad.stop();
    a.link.send({ m: 'start' });
    a.link.send({ m: 'auto', id: a.id, on: true });
    await until(() => a.state && a.state.s.round >= 2, 'второй круг', 20_000);
    t.room.detach(t.screen);
    await wait(50);
    expect(a.errors).toEqual([]);
  }, 40_000);

  it('телевизор перезагрузился: телефон сам возвращается на своё место', async () => {
    const b = await broker();
    const t = await tv(at(b));
    const a = phone(t.room.code, at(b), 'Аня');
    await until(() => a.state, 'Аня вошла');
    a.link.send({ m: 'bot', add: true });
    a.link.send({ m: 'start' });
    await until(() => a.state?.s.phase === 'play', 'старт');
    const save = copy(t.room.save());
    t.host.close();
    t.room.close();
    const opens = a.opens;
    const again = await tv(at(b), save);
    await until(() => a.opens > opens && equal(a, again.room), 'возвращение');
    expect(again.room.state.players.filter((p) => !p.bot)).toHaveLength(1);
    expect(a.status).toBe('online');
  }, 20_000);

  it('страницу телефона закрыли и открыли снова', async () => {
    const b = await broker();
    const t = await tv(at(b));
    const a = phone(t.room.code, at(b), 'Аня');
    await until(() => a.state, 'Аня вошла');
    a.close();
    const back = phone(t.room.code, at(b), 'Аня', a.token);
    await until(() => back.state, 'Аня вернулась');
    expect(back.id).toBe(a.id);
    expect(t.room.state.players).toHaveLength(1);
  }, 15_000);
});
