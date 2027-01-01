import { PEAK_COST, PLAYER_COLORS, WEATHER, peakById, professionById } from '../shared/data.ts';
import { waitingFor } from '../shared/engine.ts';
import { finance } from '../shared/finance.ts';
import type { Player, PublicState } from '../shared/types.ts';
import { CardSheet, SpaceSheet, spaceAt } from '../ui/card.tsx';
import { Die } from '../ui/dice.tsx';
import { clock, fill, money, percent, plural } from '../ui/format.ts';
import { Bot, Prism, Volume2, VolumeX, WEATHER_ICONS, WifiOff } from '../ui/icons.tsx';
import { useCountdown, type Banner, type MoneyPop, type Stage } from '../ui/playback.ts';
import { Qr } from '../ui/qr.tsx';
import type { Snapshot } from '../ui/socket.ts';
import type { TvContext } from './app.tsx';
import { Board } from './board.tsx';

const byId = (s: PublicState, id: string) => s.players.find((p) => p.id === id)!;

function Name({ p }: { p: Player }) {
  const c = PLAYER_COLORS[p.color];
  return (
    <span class="who">
      <Prism color={c.hex} ink={c.ink} name={p.name} />
      {p.name}
    </span>
  );
}

// ─── Что происходит на столе ─────────────────────────────────────────────────

function prompt(s: PublicState): string {
  const t = s.turn;
  const p = byId(s, t.player);
  switch (t.stage) {
    case 'roll':
      if (p.track === 'valley' && finance(s, p).free) return 'Перевал открыт! Переходить или бросать?';
      return p.freeDice > 0 ? 'Выбирает, сколько кубиков бросить' : 'Бросает кубик на телефоне';
    case 'chooseDeck':
      return 'Выбирает колоду: тропа или маршрут';
    case 'pickCard':
      return 'Аналитика: выбирает одну сделку из двух';
    case 'deal':
      return t.auctioned && t.actor !== t.player ? 'Решает, заключать ли выкупленную сделку' : 'Решает, что делать со сделкой';
    case 'auction':
      return 'Торги: ставки тайные, побеждает большая';
    case 'market':
      return 'Владельцы решают, продавать ли';
    case 'want':
      return 'Решает, как поступить';
    case 'school':
      return 'Выбирает навык в школе';
    case 'rest':
      return 'Отдыхает и думает, помочь ли другим';
    case 'fund':
      return 'Решает, поддержать ли чужую мечту';
    case 'project':
      return 'Решает, вкладываться ли в проект';
    case 'peak':
      return 'Стоит у своей вершины!';
    case 'event':
      return 'Выбирает, как поступить';
    case 'slide':
      return 'Лавина: платить спасателям или потерять проект';
    case 'end':
      return 'Завершает ход';
  }
}

function Waiting({ s }: { s: PublicState }) {
  const ids = waitingFor(s);
  const broke = ids.some((id) => byId(s, id).cash < 0);
  return (
    <div class="waiting">
      <span>{broke ? 'Выходит из минуса' : 'Ждём'}</span>
      {ids.map((id) => (
        <Name key={id} p={byId(s, id)} />
      ))}
    </div>
  );
}

function Table({ stage, s, currency }: { stage: Stage; s: PublicState; currency: PublicState['settings']['currency'] }) {
  const t = s.turn;
  const p = byId(s, t.player);
  const actor = byId(s, t.actor) ?? p;
  const broke = s.players.find((x) => !x.left && x.cash < 0);
  if (stage.busy || stage.dice || stage.walk) return null;

  const sheet = t.card ? (
    <CardSheet id={t.card.id} deck={t.card.deck} s={s} p={actor} />
  ) : t.stage === 'roll' ? null : t.stage === 'pickCard' ? (
    <SpaceSheet space="deal" text="Две карточки видит только тот, кто ходит." />
  ) : (
    <SpaceSheet
      space={spaceAt(p)}
      text={t.stage === 'peak' ? `«${peakById(p.peakId).name}»: ${peakById(p.peakId).dream.toLowerCase()}. ${peakById(p.peakId).text}` : t.result && t.stage === 'end' ? fill(t.result.text, currency) : undefined}
    />
  );

  if (!sheet) {
    return (
      <div class="call" key={`call${t.no}`}>
        <Name p={broke ?? p} />
        <p>{broke ? 'В минусе: берёт кредит или продаёт имущество' : prompt(s)}</p>
      </div>
    );
  }
  const several = !!broke || t.stage === 'market' || t.stage === 'auction' || (t.stage === 'deal' && t.pending.length > 1);
  return (
    <div class="table" key={`${t.no}${t.card?.id ?? spaceAt(p)}`}>
      <div class="table-who">
        <Name p={actor} />
        <span>{prompt(s)}</span>
      </div>
      {sheet}
      {t.card && t.result && <div class={`table-result ${t.result.tone}`}>{fill(t.result.text, currency)}</div>}
      {several && <Waiting s={s} />}
    </div>
  );
}

function BannerView({ b, s }: { b: Banner; s: PublicState }) {
  if (b.k === 'weather') {
    const Icon = WEATHER_ICONS[b.id];
    return (
      <div class="banner">
        <Icon size="9rem" strokeWidth={1.6} />
        <h2>{WEATHER[b.id].title}</h2>
        <p>{WEATHER[b.id].text}</p>
      </div>
    );
  }
  if (b.k === 'auction') {
    return (
      <div class="banner">
        {b.p ? <Name p={byId(s, b.p)} /> : <h2>Ставок нет</h2>}
        <p>{b.p ? `забирает право на сделку за ${money(b.amount, s.settings.currency)}` : 'Сделка возвращается хозяину хода'}</p>
      </div>
    );
  }
  const p = byId(s, b.p);
  return (
    <div class={`banner big ${b.k}`}>
      <Name p={p} />
      <h2>{b.k === 'cross' ? 'Проходит перевал!' : 'Начинает заново'}</h2>
      <p>{b.k === 'cross' ? (p.plateau ? `Доход плато ${money(p.plateau.income, s.settings.currency)} в месяц. Курс на вершину «${peakById(p.peakId).name}».` : 'Пассивный доход покрыл все расходы.') : 'Имущество ушло банку, мелкие долги списаны. Игра продолжается.'}</p>
    </div>
  );
}

// ─── Правая колонка ──────────────────────────────────────────────────────────

function Weather({ s }: { s: PublicState }) {
  const now = WEATHER[s.weather.now];
  const next = WEATHER[s.weather.next];
  const Icon = WEATHER_ICONS[now.id];
  const Next = WEATHER_ICONS[next.id];
  return (
    <div class="weather">
      <Icon size="5.6rem" strokeWidth={1.8} />
      <div>
        <h3>{now.title}</h3>
        <p>{now.text}</p>
        <p class="forecast">
          <Next size="2.2rem" />
          {s.weather.left > 1 ? `Через ${s.weather.left} ${plural(s.weather.left, 'круг', 'круга', 'кругов')}` : 'В следующем круге'}: {next.title.toLowerCase()}
        </p>
      </div>
    </div>
  );
}

function Row({ p, s, online, pop }: { p: Player; s: PublicState; online: boolean; pop: MoneyPop | null }) {
  const c = s.settings.currency;
  const color = PLAYER_COLORS[p.color];
  const f = finance(s, p);
  const up = !!p.plateau;
  const ratio = up ? Math.min(1, Math.max(0, p.cash) / PEAK_COST) : Math.min(1, f.freedom);
  const open = !up && f.free;
  return (
    <li class={`row ${s.turn.player === p.id ? 'on' : ''} ${p.left ? 'left' : ''}`}>
      <Prism color={color.hex} ink={color.ink} name={p.name} />
      <div class="row-main">
        <div class="row-top">
          <b>{p.name}</b>
          <span class="row-job">
            <i>{p.left ? 'Вышел из игры' : professionById(p.professionId)?.title}</i>
            {p.bot ? <Bot size="2rem" /> : !online && !p.left ? <WifiOff size="2rem" /> : null}
            {p.skip > 0 && !p.left ? <em>пропуск: {p.skip}</em> : null}
          </span>
          <span class={`row-cash ${p.cash < 0 ? 'bad' : ''}`}>{money(p.cash, c)}</span>
        </div>
        <div class={`meter ${open ? 'open' : ''}`}>
          <i style={{ width: `${ratio * 100}%` }} />
        </div>
        <div class="row-sub">
          <span>{up ? `До вершины ${percent(ratio)}` : open ? 'Перевал открыт' : `Свобода ${percent(f.freedom)}`}</span>
          <span>{up ? `доход ${money(p.plateau!.income, c, true)}` : `поток ${money(f.cashflow, c, true)}`}</span>
        </div>
      </div>
      {pop && (
        <span key={pop.seq} class={`pop ${pop.amount > 0 ? 'good' : 'bad'}`}>
          {money(pop.amount, c, true)}
        </span>
      )}
    </li>
  );
}

export function Game({ stage, view, ctx }: { stage: Stage; view: Snapshot; ctx: TvContext }) {
  const { s, room } = view;
  const c = s.settings.currency;
  const left = useCountdown(room.timer?.left, view.at);
  const limit = useCountdown(room.limitLeft, view.at);
  const popOf = (p: Player) => [...stage.pops].reverse().find((e) => e.p === p.id) ?? null;
  const logs = s.log.slice(s.players.length > 5 ? -4 : -9).reverse();
  const full = s.settings.mode === 'full';
  const covered = !!s.turn.card || s.turn.stage !== 'roll';
  const dim = !stage.busy && !stage.walk && covered;

  return (
    <div class={`game weather-${s.weather.now}`}>
      <div class="map">
        <Board s={s} walk={stage.walk} full={full} />
        <div class={`shade ${dim || stage.dice ? 'on' : ''}`} />
        {stage.dice && (
          <div class="dice" key={stage.dice.key}>
            <Name p={byId(s, stage.dice.p)} />
            <div class="dice-row">
              {stage.dice.dice.map((v, i) => (
                <Die key={i} value={v} rolling />
              ))}
            </div>
          </div>
        )}
        {!stage.banner && <Table stage={stage} s={s} currency={c} />}
        {stage.banner && <BannerView b={stage.banner} s={s} />}
      </div>

      <aside class="side">
        <header class="side-head">
          <h1>Перевал</h1>
          <span>
            {s.lastRound ? 'Последний круг' : `Круг ${s.round}`}
            {limit !== null && !s.lastRound ? `, осталось ${clock(limit)}` : ''}
          </span>
        </header>
        <Weather s={s} />
        <ul class={`rows rows-${s.players.length > 6 ? 'many' : s.players.length > 4 ? 'some' : 'few'}`}>
          {s.players.map((p) => (
            <Row key={p.id} p={p} s={s} online={room.online.indexOf(p.id) >= 0} pop={popOf(p)} />
          ))}
        </ul>
        <ul class="log">
          {logs.map((l) => {
            const p = l.p ? s.players.find((x) => x.id === l.p) : null;
            return (
              <li key={l.seq}>
                {p && <i style={{ background: PLAYER_COLORS[p.color].hex }} />}
                {p && <b>{p.name} </b>}
                {fill(l.text, c)}
              </li>
            );
          })}
        </ul>
        <footer class="side-foot">
          {ctx.demo ? (
            <p class="demo-note">Демо: вы против трёх ботов</p>
          ) : (
            <>
              <Qr text={ctx.url} label="QR-код для возвращения в игру" />
              <div>
                <span>Вернуться в игру</span>
                <b>{ctx.code}</b>
              </div>
            </>
          )}
          <button class="tv-icon" onClick={ctx.toggleSound} aria-label={ctx.soundOn ? 'Выключить звук' : 'Включить звук'}>
            {ctx.soundOn ? <Volume2 size="3.2rem" /> : <VolumeX size="3.2rem" />}
          </button>
        </footer>
      </aside>
      {left !== null && room.timer && left < room.timer.total && (
        <div class={`timer ${left < 10_000 ? 'late' : ''}`}>
          <i style={{ transform: `scaleX(${left / room.timer.total})` }} />
        </div>
      )}
    </div>
  );
}

