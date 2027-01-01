import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startApp } from '../src/server/app.ts';
import type { ClientMessage, ServerMessage } from '../src/shared/protocol.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pereval-'));
const publicDir = path.join(dir, 'public');
fs.mkdirSync(publicDir);
for (const page of ['tv', 'phone']) fs.writeFileSync(path.join(publicDir, `${page}.html`), page);
fs.writeFileSync(path.join(dir, 'secret.txt'), 'secret');
const launch = () => startApp({ port: 0, host: '127.0.0.1', publicDir, dataDir: path.join(dir, 'data'), pace: 0 });
let app = await launch();
afterAll(async () => {
  await app.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function connect(first: ClientMessage) {
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`);
  const got: ServerMessage[] = [];
  const wake: (() => void)[] = [];
  ws.on('message', (d) => {
    got.push(JSON.parse(String(d)));
    wake.splice(0).forEach((f) => f());
  });
  await new Promise((r) => ws.once('open', r));
  const until = async <K extends ServerMessage['m']>(m: K, ok: (x: Extract<ServerMessage, { m: K }>) => boolean = () => true) => {
    for (;;) {
      const hit = got.find((x) => x.m === m && ok(x as Extract<ServerMessage, { m: K }>));
      if (hit) return hit as Extract<ServerMessage, { m: K }>;
      await new Promise<void>((r) => wake.push(r));
    }
  };
  const say = (m: ClientMessage) => ws.send(JSON.stringify(m));
  say(first);
  return { ws, until, say };
}

it('страницы: телевизору карта, телефону игрок, наружу ничего лишнего', async () => {
  const get = async (p: string, ua = '') => {
    const r = await fetch(`http://127.0.0.1:${app.port}${p}`, { headers: { 'User-Agent': ua } });
    return `${r.status} ${(await r.text()).slice(0, 5)}`;
  };
  expect(await get('/')).toBe('200 tv');
  expect(await get('/', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('200 phone');
  expect(await get('/', 'Mozilla/5.0 (SMART-TV; Linux; Tizen 5.0) AppleWebKit/537.36')).toBe('200 tv');
  expect(await get('/j/1234')).toBe('200 phone');
  for (const bad of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/%00', '/%']) expect(await get(bad)).toMatch(/^40[04]/);
});

it('партия переживает перезапуск сервера', async () => {
  const tv = await connect({ m: 'tv' });
  const hello = await tv.until('hello');
  if (hello.role !== 'tv') throw new Error();
  const anna = await connect({ m: 'join', code: hello.code, name: 'Анна' });
  const me = await anna.until('hello');
  if (me.role !== 'player') throw new Error();
  tv.say({ m: 'bot', add: true });
  await tv.until('state', (x) => x.s.players.length === 2);
  anna.say({ m: 'start' });
  await anna.until('state', (x) => x.s.phase === 'play' && x.s.turn.player === me.id);
  await app.stop();
  app = await launch();
  const back = await connect({ m: 'resume', code: hello.code, token: me.token });
  const s = await back.until('state');
  expect(s.s.phase).toBe('play');
  expect(s.s.players.map((p) => p.name)).toContain('Анна');
  const screen = await connect({ m: 'tv', code: hello.code, key: hello.key });
  expect(await screen.until('hello')).toMatchObject({ code: hello.code, key: hello.key });
});

it('чужой код и неверный пропуск', async () => {
  const c = await connect({ m: 'join', code: '0000', name: 'Вера' });
  expect((await c.until('error')).text).toContain('Партии с таким кодом нет');
  c.ws.send('не json');
  c.ws.send('null');
  c.say({ m: 'ping' });
  await c.until('pong');
});
