import type { ClientMessage, RoomInfo, ServerMessage } from '../shared/protocol.ts';
import type { PublicState } from '../shared/types.ts';

export type LinkStatus = 'connecting' | 'online' | 'offline';

/** Канал до партии. На сервере это WebSocket, в демо комната живёт прямо в браузере. */
export interface Link {
  send(m: ClientMessage): void;
  close(): void;
}

export interface LinkHandlers {
  onOpen(): void;
  onMessage(m: ServerMessage): void;
  onStatus(s: LinkStatus): void;
  /** Пояснение для игрока, пока связь не налажена. Пустая строка убирает его. */
  onNotice?(text: string): void;
}

/** Держит соединение: переподключается сам и быстро просыпается вместе с телефоном. */
export function openSocket(h: LinkHandlers): Link {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let retry = 0;
  let heard = Date.now();

  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

  const connect = () => {
    if (closed) return;
    clearTimeout(retry);
    h.onStatus('connecting');
    const sock = new WebSocket(url);
    ws = sock;
    heard = Date.now();
    sock.onopen = () => {
      if (sock !== ws) return;
      attempt = 0;
      h.onStatus('online');
      h.onOpen();
    };
    sock.onmessage = (e) => {
      if (sock !== ws) return;
      heard = Date.now();
      h.onMessage(JSON.parse(String(e.data)) as ServerMessage);
    };
    sock.onclose = () => {
      if (sock !== ws || closed) return;
      ws = null;
      h.onStatus('offline');
      retry = window.setTimeout(connect, Math.min(5000, 400 * 2 ** attempt++));
    };
  };

  const drop = () => {
    const sock = ws;
    ws = null;
    if (sock) {
      sock.onclose = null;
      sock.close();
    }
  };
  const pulse = window.setInterval(() => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (Date.now() - heard > 25_000) {
      drop();
      h.onStatus('offline');
      connect();
    } else ws.send('{"m":"ping"}');
  }, 8000);
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    if (!ws || ws.readyState > 1 || Date.now() - heard > 12_000) {
      drop();
      attempt = 0;
      connect();
    }
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  connect();

  return {
    send(m) {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
    },
    close() {
      closed = true;
      clearInterval(pulse);
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      drop();
    },
  };
}

export type OpenLink = (h: LinkHandlers) => Link;

export interface Snapshot {
  s: PublicState;
  room: RoomInfo;
  /** Когда снимок пришёл: от этого времени считаются таймеры. */
  at: number;
}

/** Хранилище на случай, когда браузер запрещает localStorage. */
const memory: Record<string, string> = {};
export const vault = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory[key] ?? null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      memory[key] = value;
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      delete memory[key];
    }
  },
};
