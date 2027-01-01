import type { Action, PlayerId, PublicState, Settings } from './types.ts';

/** Что телевизор и телефон отправляют серверу. */
export type ClientMessage =
  | { m: 'tv'; code?: string; key?: string }
  | { m: 'join'; code: string; name: string }
  | { m: 'resume'; code: string; token: string }
  | { m: 'profile'; patch: { name?: string; color?: number; peakId?: string; professionId?: string | null; ready?: boolean } }
  | { m: 'settings'; patch: Partial<Settings> }
  | { m: 'bot'; add: true }
  | { m: 'kick'; id: PlayerId }
  | { m: 'auto'; id: PlayerId; on: boolean }
  | { m: 'start' }
  /** force: закончить партию, которая ещё идёт. */
  | { m: 'rematch'; force?: boolean }
  | { m: 'leave' }
  | { m: 'act'; a: Action; v: number }
  | { m: 'ping' };

/** Сведения о комнате, которых нет в самой партии. */
export interface RoomInfo {
  online: PlayerId[];
  tvs: number;
  /** Таймер решения: сколько всего и сколько осталось, в миллисекундах. */
  timer: { total: number; left: number } | null;
  /** До конца партии по времени, в миллисекундах. */
  limitLeft: number | null;
}

/** Что сервер отправляет им. */
export type ServerMessage =
  | { m: 'hello'; role: 'tv'; code: string; key: string; urls: string[] }
  | { m: 'hello'; role: 'player'; code: string; token: string; id: PlayerId }
  | { m: 'state'; s: PublicState; room: RoomInfo }
  /** fatal: место потеряно. replaced: оно открыто в другой вкладке, пропуск ещё действует. */
  | { m: 'error'; text: string; fatal?: boolean; replaced?: boolean }
  | { m: 'pong' };
