import fs from 'node:fs';
import path from 'node:path';
import type { RoomSave } from '../shared/room.ts';

/** Партии лежат в папке данных по одному файлу, чтобы пережить перезапуск. */
export class Store {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private pending = new Map<string, () => RoomSave>();

  constructor(private dir: string | null) {
    if (!dir) return;
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      console.warn(`Не получилось создать папку ${dir}: партии не будут сохраняться.`);
      this.dir = null;
    }
  }

  private file(code: string) {
    return path.join(this.dir!, `${code}.json`);
  }

  load(): RoomSave[] {
    if (!this.dir) return [];
    const list: RoomSave[] = [];
    for (const name of fs.readdirSync(this.dir)) {
      if (!/^\d{4}\.json$/.test(name)) continue;
      try {
        list.push(JSON.parse(fs.readFileSync(path.join(this.dir, name), 'utf8')) as RoomSave);
      } catch {
        console.warn(`Файл ${name} не читается, пропускаю.`);
      }
    }
    return list;
  }

  /** Запись не чаще раза в секунду на комнату. */
  later(code: string, get: () => RoomSave): void {
    if (!this.dir) return;
    this.pending.set(code, get);
    if (this.timers.has(code)) return;
    this.timers.set(code, setTimeout(() => this.flush(code), 1000));
  }

  private flush(code: string): void {
    clearTimeout(this.timers.get(code));
    this.timers.delete(code);
    const get = this.pending.get(code);
    this.pending.delete(code);
    if (!get || !this.dir) return;
    const tmp = `${this.file(code)}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(get()));
      fs.renameSync(tmp, this.file(code));
    } catch (e) {
      console.warn(`Партия ${code} не сохранилась: ${(e as Error).message}`);
    }
  }

  remove(code: string): void {
    clearTimeout(this.timers.get(code));
    this.timers.delete(code);
    this.pending.delete(code);
    if (this.dir) fs.rmSync(this.file(code), { force: true });
  }

  flushAll(): void {
    for (const code of [...this.pending.keys()]) this.flush(code);
  }
}
