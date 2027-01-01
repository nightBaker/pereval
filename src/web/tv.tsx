import '../ui/polyfill.ts';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Host } from '../net/host.ts';
import { newCode, randomId, randomSeed } from '../net/secret.ts';
import { publicView } from '../shared/engine.ts';
import type { ServerMessage } from '../shared/protocol.ts';
import { Room, type Client, type RoomSave } from '../shared/room.ts';
import { TvApp } from '../tv/app.tsx';
import '../tv/tv.css';
import { Mark } from '../ui/icons.tsx';
import { vault, type OpenLink } from '../ui/socket.ts';
import { localBrokers, localPace } from './local.ts';

/** Телевизор без сервера: партия, боты и таймеры живут в этой вкладке и сохраняются в браузере. */
const STORE = 'pereval.room';
const LOCK = 'pereval.room.tab';
/** Меняется, когда старые сохранения больше не читаются. */
const SAVE = 1;
const HOUR = 3600_000;

function fit() {
  const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  document.documentElement.style.fontSize = `${k * 10}px`;
}
fit();
window.addEventListener('resize', fit);

function load(): RoomSave | null {
  try {
    const box = JSON.parse(vault.get(STORE) ?? 'null') as { v: number; save: RoomSave } | null;
    if (!box || box.v !== SAVE || !box.save.state.players.length) return null;
    publicView(box.save.state, null);
    return box.save;
  } catch {
    return null;
  }
}

/** Одна вкладка на одну партию: иначе телефоны слышали бы два телевизора сразу. */
const tab = randomId();
function busyElsewhere(): boolean {
  try {
    const lock = JSON.parse(vault.get(LOCK) ?? 'null') as { tab: string; at: number } | null;
    return !!lock && lock.tab !== tab && Date.now() - lock.at < 5000;
  } catch {
    return false;
  }
}

function openRoom(save: RoomSave | null, lost: () => void): OpenLink {
  return (h) => {
    let timer = 0;
    const store = () => {
      clearTimeout(timer);
      timer = 0;
      vault.set(STORE, JSON.stringify({ v: SAVE, save: room.save() }));
    };
    const room = new Room(save?.state.code ?? newCode(), { secret: randomId, seed: randomSeed, pace: localPace(), onChange: () => void (timer = timer || window.setTimeout(store, 300)) }, save ?? undefined);
    if (save) room.wake();
    const screen: Client = { send: (m) => queueMicrotask(() => h.onMessage(JSON.parse(JSON.stringify(m)) as ServerMessage)) };
    let host: Host | null = null;
    let net = false;
    const hold = () => vault.set(LOCK, JSON.stringify({ tab, at: Date.now() }));
    hold();
    const beat = window.setInterval(() => {
      if (!busyElsewhere()) return hold();
      // Игру открыли в другой вкладке: здесь она замирает, чтобы партию вёл кто-то один.
      stop();
      lost();
    }, 2000);
    const wake = () => document.visibilityState === 'visible' && host?.wake();
    const leave = () => {
      if (timer) store();
      if (!busyElsewhere()) vault.remove(LOCK);
    };
    const stop = () => {
      clearInterval(beat);
      if (timer) store();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', hold);
      host?.close();
      room.close();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', hold);

    queueMicrotask(() => {
      h.onStatus('online');
      h.onOpen();
    });
    Host.start(room, {
      brokers: localBrokers(),
      onNet: (up) => {
        net = up;
        h.onNotice?.(up ? '' : 'Интернет пропал: новые телефоны пока не войдут. Пробуем ещё раз.');
      },
    }).then((x) => {
      host = x;
      (window as unknown as { pereval: unknown }).pereval = { room, host };
      setTimeout(() => net || h.onNotice?.('Не получается выйти на связь. Проверьте интернет на телевизоре.'), 12_000);
    });
    return {
      send(m) {
        if (m.m === 'tv') room.attachTv(screen, [new URL('p/', location.href.replace(/[?#].*$/, '')).href], room.key);
        else room.handle(screen, m);
      },
      close: stop,
    };
  };
}

function Gate() {
  const [save, setSave] = useState(load);
  const [step, setStep] = useState<'ask' | 'busy' | 'play'>(() => {
    if (busyElsewhere()) return 'busy';
    if (!save) return 'play';
    const idle = Date.now() - save.touched;
    return idle > 3 * HOUR || (save.state.phase === 'over' && idle > HOUR / 2) ? 'ask' : 'play';
  });
  const [open, setOpen] = useState<OpenLink | null>(null);
  const go = (from: RoomSave | null) => {
    setSave(from);
    setOpen(() => openRoom(from, () => (setOpen(null), setStep('busy'))));
    setStep('play');
  };
  useEffect(() => {
    if (step === 'play' && !open) go(save);
  }, []);
  useEffect(() => {
    if (step !== 'busy') return;
    // Ту вкладку закрыли: продолжаем здесь сами.
    const id = setInterval(() => !busyElsewhere() && go(load()), 1500);
    return () => clearInterval(id);
  }, [step]);

  if (step === 'play') return open ? <TvApp open={open} web /> : null;
  return (
    <div class="tv">
      <div class="tv-wait">
        <div class="wordmark">
          <Mark class="mark" />
          <h1>Перевал</h1>
        </div>
        {step === 'busy' ? (
          <>
            <p>Игра открыта в другой вкладке этого браузера.</p>
            <div class="tv-choice">
              <button
                class="tv-button"
                autoFocus
                onClick={() => {
                  vault.remove(LOCK);
                  go(load());
                }}
              >
                Играть здесь
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{save!.state.phase === 'play' ? `Здесь осталась неоконченная партия: ${save!.state.players.map((p) => p.name).join(', ')}.` : 'Здесь осталась прошлая партия.'}</p>
            <div class="tv-choice">
              {save!.state.phase === 'play' && (
                <button class="tv-button" autoFocus onClick={() => go(save)}>
                  Продолжить
                </button>
              )}
              <button class={`tv-button ${save!.state.phase === 'play' ? 'second' : ''}`} autoFocus={save!.state.phase !== 'play'} onClick={() => go(null)}>
                Новая партия
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const root = document.getElementById('app')!;
if (window.crypto?.subtle && typeof WebSocket === 'function') render(<Gate />, root);
else root.innerHTML = '<div class="tv"><div class="tv-wait"><p>Этот браузер не подходит для игры. Откройте страницу в другом браузере или на компьютере, подключённом к телевизору.</p></div></div>';
