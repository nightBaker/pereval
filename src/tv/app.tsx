import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ClientMessage } from '../shared/protocol.ts';
import { usePlayback } from '../ui/playback.ts';
import { vault, type Link, type LinkStatus, type OpenLink, type Snapshot } from '../ui/socket.ts';
import { Sound } from '../ui/sound.ts';
import { Mark } from '../ui/icons.tsx';
import { useWakeLock } from '../ui/wake.ts';
import { Finish } from './finish.tsx';
import { Game } from './game.tsx';
import { Lobby } from './lobby.tsx';

export interface TvContext {
  code: string;
  url: string;
  urls: string[];
  nextUrl(): void;
  send(m: ClientMessage): void;
  control: boolean;
  /** Партия живёт в этой вкладке, сервера нет. */
  web: boolean;
  /** Что мешает телефонам войти. */
  notice: string;
  /** Демо на одной странице: входить по QR некуда. */
  demo: boolean;
  sound: Sound;
  soundOn: boolean;
  toggleSound(): void;
  /** null, если браузер не умеет во весь экран. */
  fullscreen: (() => void) | null;
}

const STORE = 'pereval.tv';

/** Во весь экран поле заметно крупнее: у браузера телевизора сверху остаётся адресная строка. */
function useFullscreen(allowed: boolean): (() => void) | null {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const look = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', look);
    return () => document.removeEventListener('fullscreenchange', look);
  }, []);
  if (!allowed || on || !document.fullscreenEnabled) return null;
  return () => void document.documentElement.requestFullscreen().catch(() => {});
}

export function TvApp({ open, demo, web }: { open: OpenLink; demo?: boolean; web?: boolean }) {
  const [notice, setNotice] = useState('');
  const fullscreen = useFullscreen(!demo);
  const [status, setStatus] = useState<LinkStatus>('connecting');
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [hello, setHello] = useState<{ code: string; key: string; urls: string[] } | null>(null);
  const [which, setWhich] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const [problem, setProblem] = useState('');
  const link = useRef<Link | null>(null);
  const sound = useMemo(() => new Sound(), []);
  useWakeLock('tv');

  useEffect(() => {
    const asked = /[?&]room=(\d{4})/.exec(location.search)?.[1];
    const l = open({
      onOpen() {
        let saved: { code?: string; key?: string } = {};
        try {
          saved = JSON.parse(vault.get(STORE) ?? '{}');
        } catch {
          saved = {};
        }
        const own = !asked || asked === saved.code;
        link.current?.send({ m: 'tv', ...(asked ? { code: asked } : {}), ...(own ? saved : {}) });
      },
      onMessage(m) {
        if (m.m === 'hello' && m.role === 'tv') {
          setHello({ code: m.code, key: m.key, urls: m.urls });
          if (m.key && !demo && !web) vault.set(STORE, JSON.stringify({ code: m.code, key: m.key }));
        } else if (m.m === 'state') setSnap({ s: m.s, room: m.room, at: Date.now() });
        else if (m.m === 'error') setProblem(m.text);
      },
      onStatus: setStatus,
      onNotice: setNotice,
    });
    link.current = l;
    return () => l.close();
  }, []);

  useEffect(() => {
    if (!problem) return;
    const id = setTimeout(() => setProblem(''), 5000);
    return () => clearTimeout(id);
  }, [problem]);

  // Первое нажатие на пульте или клик разрешает браузеру играть звук.
  useEffect(() => {
    const first = () => {
      if (sound.unlock()) setSoundOn(!sound.muted);
      window.removeEventListener('keydown', first);
      window.removeEventListener('click', first);
    };
    window.addEventListener('keydown', first);
    window.addEventListener('click', first);
    return () => {
      window.removeEventListener('keydown', first);
      window.removeEventListener('click', first);
    };
  }, []);

  const stage = usePlayback(snap, (e) => sound.play(e));
  const view = stage.view;

  const ctx: TvContext = {
    code: hello?.code ?? '',
    url: hello ? `${hello.urls[which % hello.urls.length]}${web ? '#' : '/j/'}${hello.code}` : '',
    urls: hello?.urls ?? [],
    nextUrl: () => setWhich((n) => n + 1),
    send: (m) => link.current?.send(m),
    control: !!hello?.key,
    demo: !!demo,
    web: !!web,
    notice,
    fullscreen,
    sound,
    soundOn,
    toggleSound() {
      sound.unlock();
      sound.muted = soundOn;
      setSoundOn(!soundOn);
    },
  };

  let screen;
  if (!hello || !view) {
    screen = (
      <div class="tv-wait">
        <div class="wordmark">
          <Mark class="mark" />
          <h1>Перевал</h1>
        </div>
        <p>{status === 'offline' ? 'Нет связи с сервером. Пробуем ещё раз.' : 'Раскладываем поле'}</p>
      </div>
    );
  } else if (view.s.phase === 'lobby') screen = <Lobby snap={view} ctx={ctx} />;
  else if (view.s.phase === 'over') screen = <Finish snap={view} ctx={ctx} />;
  else screen = <Game stage={stage} view={view} ctx={ctx} />;

  return (
    <div class="tv">
      {screen}
      {hello && status === 'offline' && <div class="tv-note bad">Связь с сервером прервалась. Восстанавливаем.</div>}
      {problem && <div class="tv-note">{problem}</div>}
    </div>
  );
}
