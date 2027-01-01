import { useEffect, useRef, useState } from 'preact/hooks';
import { PLAYER_COLORS } from '../shared/data.ts';
import { waitingFor } from '../shared/engine.ts';
import { finance } from '../shared/finance.ts';
import type { ClientMessage } from '../shared/protocol.ts';
import { percent } from '../ui/format.ts';
import { ChevronLeft, CircleHelp, Flag, Handshake, Prism, TrendingUp, Wallet } from '../ui/icons.tsx';
import { usePlayback } from '../ui/playback.ts';
import { vault, type Link, type LinkStatus, type OpenLink, type Snapshot } from '../ui/socket.ts';
import { useWakeLock } from '../ui/wake.ts';
import { Assets } from './assets.tsx';
import { makeCtx, type Ctx } from './context.ts';
import { Join } from './join.tsx';
import { Ledger } from './ledger.tsx';
import { PhoneLobby } from './lobby.tsx';
import { People } from './people.tsx';
import { Rules } from './rules.tsx';
import { TurnScreen } from './turn.tsx';

const STORE = 'pereval.me';
interface Saved {
  code: string;
  token: string;
}

function readSaved(): Saved | null {
  try {
    const v = JSON.parse(vault.get(STORE) ?? 'null') as Saved | null;
    return v && v.code && v.token ? v : null;
  } catch {
    return null;
  }
}

type Tab = 'turn' | 'money' | 'assets' | 'people';

export function PhoneApp({ open, demo }: { open: OpenLink; demo?: { code: string; name: string } }) {
  const urlCode = demo?.code ?? /\/j\/(\d{4})/.exec(location.pathname)?.[1] ?? '';
  const [status, setStatus] = useState<LinkStatus>('connecting');
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [resuming, setResuming] = useState(() => !demo && !!readSaved() && (!urlCode || readSaved()!.code === urlCode));
  const [elsewhere, setElsewhere] = useState(false);
  const link = useRef<Link | null>(null);

  useEffect(() => {
    const l = open({
      onOpen() {
        const saved = demo ? null : readSaved();
        if (saved && (!urlCode || saved.code === urlCode)) link.current?.send({ m: 'resume', ...saved });
        else if (demo) link.current?.send({ m: 'join', code: demo.code, name: demo.name });
        else setResuming(false);
      },
      onMessage(m) {
        if (m.m === 'hello' && m.role === 'player') {
          setMe(m.id);
          setResuming(false);
          setError('');
          if (!demo) vault.set(STORE, JSON.stringify({ code: m.code, token: m.token }));
        } else if (m.m === 'state') setSnap({ s: m.s, room: m.room, at: Date.now() });
        else if (m.m === 'error') {
          setError(m.text);
          if (m.fatal) {
            if (m.replaced) setElsewhere(true);
            else vault.remove(STORE);
            setMe(null);
            setSnap(null);
            setResuming(false);
          }
        }
      },
      onStatus: setStatus,
    });
    link.current = l;
    return () => l.close();
  }, []);

  useEffect(() => {
    if (!error || !me) return;
    const id = setTimeout(() => setError(''), 4200);
    return () => clearTimeout(id);
  }, [error, me]);

  const stage = usePlayback(me ? snap : null);
  const send = (m: ClientMessage) => link.current?.send(m);
  const player = stage.view?.s.players.find((p) => p.id === me) ?? null;

  let screen;
  if (me && stage.view && player) {
    const ctx = makeCtx(stage.view, player, stage.busy, send);
    screen = stage.view.s.phase === 'lobby' ? <PhoneLobby ctx={ctx} /> : <Play ctx={ctx} dice={stage.dice} walking={!!stage.walk} />;
  } else if (elsewhere) {
    screen = (
      <div class="p-wait">
        <p>{error || 'Игра открыта в другой вкладке.'}</p>
        <button class="btn" onClick={() => location.reload()}>
          Играть здесь
        </button>
      </div>
    );
  } else if (me || resuming) screen = <div class="p-wait">{status === 'offline' ? 'Нет связи с игрой. Пробуем ещё раз.' : 'Возвращаемся в партию'}</div>;
  else screen = <Join code={urlCode} error={error} online={status === 'online'} onJoin={(code, name) => (setError(''), send({ m: 'join', code, name }))} />;

  return (
    <div class="phone">
      {me && status !== 'online' && <div class="p-offline">Связь прервалась, восстанавливаем</div>}
      {screen}
      {me && error && (
        <div class="p-toast" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

function Play({ ctx, dice, walking }: { ctx: Ctx; dice: ReturnType<typeof usePlayback>['dice']; walking: boolean }) {
  const { s, me, $ } = ctx;
  const [tab, setTab] = useState<Tab>('turn');
  const [help, setHelp] = useState(false);
  useWakeLock('phone');

  const wanted = !me.auto && waitingFor(s).includes(me.id) && !ctx.busy;
  const offered = s.offers.some((o) => o.to === me.id);
  const was = useRef(false);
  useEffect(() => {
    if (wanted && !was.current) {
      setTab('turn');
      navigator.vibrate?.(s.turn.stage === 'roll' ? [90, 60, 90] : 70);
    }
    was.current = wanted;
  }, [wanted]);

  const color = PLAYER_COLORS[me.color];
  const f = finance(s, me);
  const tabs: { id: Tab; title: string; Icon: typeof Flag }[] = [
    { id: 'turn', title: 'Ход', Icon: Flag },
    { id: 'money', title: 'Финансы', Icon: Wallet },
    { id: 'assets', title: me.plateau ? 'Проекты' : 'Имущество', Icon: Handshake },
    { id: 'people', title: 'Игроки', Icon: TrendingUp },
  ];

  if (help) {
    return (
      <div class="p-full">
        <header class="p-sub">
          <button class="p-back" onClick={() => setHelp(false)}>
            <ChevronLeft size={24} /> Назад
          </button>
          <h1>Правила</h1>
        </header>
        <Rules mode={s.settings.mode} $={$} />
      </div>
    );
  }

  return (
    <>
      <header class="p-head" style={{ '--pc': color.hex }}>
        <Prism color={color.hex} ink={color.ink} name={me.name} />
        <div class="p-head-main">
          <span class="p-name">{me.name}</span>
          <span class="p-free">
            {me.plateau ? (
              `Плато, доход ${$(me.plateau.income)}`
            ) : (
              <>
                <span>Свобода {percent(f.freedom)},</span> <span>поток {$(f.cashflow, true)}</span>
              </>
            )}
          </span>
        </div>
        <b class={`p-cash ${me.cash < 0 ? 'bad' : ''}`}>{$(me.cash)}</b>
        <button class="p-help" aria-label="Правила" onClick={() => setHelp(true)}>
          <CircleHelp size={24} />
        </button>
      </header>
      {me.auto && !me.left && (
        <div class="p-auto">
          За вас ходит автопилот.
          <button onClick={() => ctx.send({ m: 'auto', id: me.id, on: false })}>Играть самому</button>
        </div>
      )}
      {tab === 'turn' && <TurnScreen ctx={ctx} dice={dice} walking={walking} />}
      {tab === 'money' && <Ledger ctx={ctx} />}
      {tab === 'assets' && <Assets ctx={ctx} />}
      {tab === 'people' && <People ctx={ctx} />}
      <nav class="p-tabs">
        {tabs.map(({ id, title, Icon }) => (
          <button key={id} class={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <Icon size={22} />
            {title}
            {id === 'turn' && tab !== 'turn' && (wanted || offered) && <i />}
          </button>
        ))}
      </nav>
    </>
  );
}
