import { randomBytes, randomInt } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { GameError } from '../shared/engine.ts';
import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';
import { Room, type Client } from '../shared/room.ts';
import { joinOrigins } from './net.ts';
import { StaticFiles } from './static.ts';
import { Store } from './store.ts';

export interface AppOptions {
  port: number;
  host?: string;
  publicDir: string;
  dataDir: string | null;
  publicUrl?: string;
  pace?: number;
  grace?: number;
  maxRooms?: number;
}

const DAY = 24 * 3600_000;
const MOBILE = /(android(?!.*(tv|aft|bravia|shield)).*mobile|iphone|ipod|windows phone)/i;

export async function startApp(opts: AppOptions) {
  const files = new StaticFiles(opts.publicDir);
  const store = new Store(opts.dataDir);
  const rooms = new Map<string, Room>();
  const maxRooms = opts.maxRooms ?? 500;

  const roomOptions = {
    secret: () => randomBytes(18).toString('base64url'),
    seed: () => randomInt(2 ** 31),
    onChange: (room: Room) => store.later(room.code, () => room.save()),
    pace: opts.pace,
    grace: opts.grace,
  };

  for (const save of store.load()) {
    if (Date.now() - save.touched > DAY) {
      store.remove(save.state.code);
      continue;
    }
    const room = new Room(save.state.code, roomOptions, save);
    rooms.set(room.code, room);
    room.wake();
  }

  const newRoom = (): Room => {
    if (rooms.size >= maxRooms) throw new GameError('Сервер занят: открыто слишком много партий. Попробуйте позже.');
    for (;;) {
      const code = String(randomInt(1000, 10000));
      if (rooms.has(code)) continue;
      const room = new Room(code, roomOptions);
      rooms.set(code, room);
      return room;
    }
  };

  const sweep = setInterval(() => {
    for (const room of rooms.values()) {
      if (!room.empty) continue;
      const idle = Date.now() - room.touched;
      const unused = room.state.players.length === 0;
      if (idle > DAY || (unused && idle > 15 * 60_000)) {
        room.close();
        rooms.delete(room.code);
        store.remove(room.code);
      }
    }
  }, 60_000);

  // ─── Страницы ──────────────────────────────────────────────────────────────

  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
    let path = '/';
    try {
      path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    } catch {
      return void res.writeHead(400).end();
    }
    if (path === '/health') return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, rooms: rooms.size }));
    if (path === '/') path = MOBILE.test(String(req.headers['user-agent'] ?? '')) ? '/phone.html' : '/tv.html';
    else if (path === '/tv' || path === '/tv/') path = '/tv.html';
    else if (path === '/p' || path === '/p/' || /^\/j\/\d{4}\/?$/.test(path)) path = '/phone.html';
    if (files.send(path, req, res)) return;
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Такой страницы нет. Телевизор: /tv, телефон: /p');
  });

  // ─── Соединения ────────────────────────────────────────────────────────────

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024, perMessageDeflate: { threshold: 2048 } });

  wss.on('connection', (ws: WebSocket, req) => {
    let room: Room | null = null;
    let misses = 0;
    let budget = 40;
    const refill = setInterval(() => (budget = Math.min(40, budget + 10)), 1000);
    let alive = true;
    const beat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 20_000);
    ws.on('pong', () => (alive = true));

    const client: Client = {
      send: (m: ServerMessage) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
      },
    };
    const refuse = (text: string, fatal = false) => client.send({ m: 'error', text, fatal });
    const secure = req.headers['x-forwarded-proto'] === 'https';
    const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '');

    ws.on('message', (raw) => {
      alive = true;
      if (--budget < 0) return;
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.m === 'ping') return client.send({ m: 'pong' });
      try {
        if (msg.m === 'tv') {
          room?.detach(client);
          const known = typeof msg.code === 'string' ? rooms.get(msg.code) : undefined;
          room = known ?? newRoom();
          const port = (server.address() as AddressInfo).port;
          return room.attachTv(client, joinOrigins(host, secure, port, opts.publicUrl), known ? msg.key : room.key);
        }
        if (msg.m === 'join' || msg.m === 'resume') {
          const target = rooms.get(String(msg.code));
          if (!target) {
            if (++misses > 12) return ws.close();
            return refuse('Партии с таким кодом нет. Проверьте цифры на экране.', msg.m === 'resume');
          }
          if (msg.m === 'resume') {
            if (!target.resume(client, String(msg.token))) return refuse('Войдите в партию заново.', true);
          } else target.join(client, String(msg.name ?? ''));
          room = target;
          return;
        }
        room?.handle(client, msg);
      } catch (e) {
        if (e instanceof GameError) return refuse(e.message);
        console.error('Ошибка при обработке сообщения:', e);
        refuse('Что-то пошло не так. Попробуйте ещё раз.');
      }
    });
    ws.on('close', () => {
      clearInterval(refill);
      clearInterval(beat);
      room?.detach(client);
    });
    ws.on('error', () => ws.terminate());
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, opts.host ?? '0.0.0.0', resolve);
  });

  return {
    port: (server.address() as AddressInfo).port,
    rooms,
    async stop() {
      clearInterval(sweep);
      store.flushAll();
      for (const room of rooms.values()) room.close();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
