import { useLayoutEffect, useRef } from 'preact/hooks';
import { ASSET_INFO, PEAK_COST, PLAYER_COLORS, WEATHER, peakById, professionById } from '../shared/data.ts';
import { waitingFor } from '../shared/engine.ts';
import { showCode } from '../net/secret.ts';
import { finance } from '../shared/finance.ts';
import { buyerPrice } from '../shared/finance.ts';
import { cardById } from '../shared/cards.ts';
import type { Holding, Player, PublicState } from '../shared/types.ts';
import { CardSheet, SpaceSheet, spaceAt } from '../ui/card.tsx';
import { Die } from '../ui/dice.tsx';
import { clock, fill, money, percent, plural } from '../ui/format.ts';
import { Bot, Building, Maximize, Piece, Volume2, VolumeX, WEATHER_ICONS, WifiOff } from '../ui/icons.tsx';
import { useCountdown, type Banner, type MoneyPop, type Stage } from '../ui/playback.ts';
import { Qr } from '../ui/qr.tsx';
import { SharesBar, ownerSlices, poolSlices, voteText } from '../ui/shares.tsx';
import type { Snapshot } from '../ui/socket.ts';
import type { TvContext } from './app.tsx';
import { Board, DECKS, Middle, Sky } from './board.tsx';

const byId = (s: PublicState, id: string) => s.players.find((p) => p.id === id)!;

function Name({ p }: { p: Player }) {
  return (
    <span class="who">
      <Piece color={p.color} />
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
      if (p.track === 'valley' && finance(s, p).free) return 'Лифт в Сити открыт! Подниматься или бросать?';
      return p.freeDice > 0 ? 'Выбирает, сколько кубиков бросить' : 'Бросает кубик на телефоне';
    case 'chooseDeck':
      return 'Выбирает, какую сделку искать';
    case 'pickCard':
      return 'Аналитика: выбирает одну сделку из двух';
    case 'deal':
      if (t.pool && poolSlices(s).length > 1) return 'Решает, покупать ли вместе';
      return t.auctioned && t.actor !== t.player ? 'Решает, заключать ли выкупленную сделку' : 'Решает, что делать со сделкой';
    case 'auction':
      return 'Торги: ставки тайные, побеждает большая';
    case 'partners':
      return 'Зовёт партнёров в долю';
    case 'market':
      return 'Владельцы решают, продавать ли';
    case 'want':
      return 'Решает, как поступить';
    case 'school':
      return 'Выбирает навык в школе';
    case 'rest':
      return 'Отдыхает в парке и думает, помочь ли другим';
    case 'fund':
      return 'Решает, поддержать ли чужую мечту';
    case 'project':
      return 'Решает, вкладываться ли в проект';
    case 'peak':
      return 'Стоит у своей башни!';
    case 'event':
      return 'Выбирает, как поступить';
    case 'slide':
      return 'Блэкаут: платить бригаде или потерять проект';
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

/** Доли в сделке, которую собирают сейчас, или голоса о продаже общего имущества. */
function Partners({ s }: { s: PublicState }) {
  const t = s.turn;
  if (t.pool && (t.stage === 'partners' || t.stage === 'deal')) {
    const list = poolSlices(s);
    if (t.stage === 'deal' && list.length < 2) return null;
    return (
      <div class="table-parts">
        <SharesBar list={list} rest="Свободно" pieces />
      </div>
    );
  }
  const card = t.stage === 'market' && t.card ? cardById(t.card.id) : null;
  if (card?.type !== 'market' && card?.type !== 'notice') return null;
  const seen = new Map<string, Holding>();
  for (const p of s.players) for (const h of p.holdings) if (!p.left && h.deal && !seen.has(h.deal) && buyerPrice(s, p, h, card.effect) !== null) seen.set(h.deal, h);
  const list = [...seen].slice(0, 2);
  if (!list.length) return null;
  return (
    <div class="table-parts">
      {list.map(([deal, h]) => (
        <div key={deal}>
          <p>
            <b>{h.title}.</b> {voteText(s, deal)}
          </p>
          <SharesBar list={ownerSlices(s, deal)} rest="У банка" pieces />
        </div>
      ))}
    </div>
  );
}

/** Карточка всегда помещается в середину доски: если текста много, она вся становится мельче. */
function useFit(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const room = el?.parentElement;
    if (!el || !room) return;
    for (let k = 100; k >= 55; k -= 5) {
      el.style.fontSize = `${k}%`;
      if (el.offsetHeight <= room.clientHeight * 0.94) break;
    }
  }, [key]);
  return ref;
}

function Table({ s }: { s: PublicState }) {
  const t = s.turn;
  const currency = s.settings.currency;
  const p = byId(s, t.player);
  const actor = byId(s, t.actor) ?? p;
  const broke = s.players.find((x) => !x.left && x.cash < 0);
  const several = !!broke || t.stage === 'market' || t.stage === 'auction' || t.stage === 'partners' || (t.stage === 'deal' && t.pending.length > 1);
  const ref = useFit(`${t.no}${t.stage}${t.card?.id ?? ''}${t.actor}${t.result?.text ?? ''}${t.pool ? t.stage : ''}${several ? waitingFor(s).length : 0}`);

  const sheet = t.card ? (
    <CardSheet id={t.card.id} deck={t.card.deck} s={s} p={actor} />
  ) : t.stage === 'pickCard' ? (
    <SpaceSheet space="deal" text="Две карточки видит только тот, кто ходит." />
  ) : (
    <SpaceSheet
      space={spaceAt(p)}
      text={t.stage === 'peak' ? `«${peakById(p.peakId).name}»: ${peakById(p.peakId).dream.toLowerCase()}. ${peakById(p.peakId).text}` : t.result && t.stage === 'end' ? fill(t.result.text, currency) : undefined}
    />
  );
  return (
    <div class="table" ref={ref} key={`${t.no}${t.card?.id ?? spaceAt(p)}`}>
      <div class="table-who">
        <Piece color={actor.color} />
        <div>
          <b>{actor.name}</b>
          <span>{prompt(s)}</span>
        </div>
      </div>
      {t.stage === 'chooseDeck' ? (
        <div class="decks choose">
          {DECKS.map((d) => (
            <div key={d.title} class="deck" style={{ '--deck': d.color }}>
              <span>{d.title}</span>
            </div>
          ))}
        </div>
      ) : (
        sheet
      )}
      {t.card && t.result && <div class={`table-result ${t.result.tone}`}>{fill(t.result.text, currency)}</div>}
      <Partners s={s} />
      {several && <Waiting s={s} />}
    </div>
  );
}

/** Чей ход: показывается между колодами, пока карточки нет. */
function Call({ s }: { s: PublicState }) {
  const broke = s.players.find((x) => !x.left && x.cash < 0);
  return (
    <div class="call" key={`call${s.turn.no}`}>
      <Name p={broke ?? byId(s, s.turn.player)} />
      <p>{broke ? 'В минусе: берёт кредит или продаёт имущество' : prompt(s)}</p>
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
      <h2>{b.k === 'cross' ? 'Поднимается в Сити!' : 'Начинает заново'}</h2>
      <p>{b.k === 'cross' ? (p.plateau ? `Доход ${money(p.plateau.income, s.settings.currency)} в месяц. Теперь к башне «${peakById(p.peakId).name}».` : 'Пассивный доход покрыл все расходы.') : 'Имущество ушло банку, мелкие долги списаны. Игра продолжается.'}</p>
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

/** Имущество игрока: домики за недвижимость, конторы за бизнес и проекты, как на настоящей доске. */
function Estate({ p }: { p: Player }) {
  const all = p.plateau ? p.plateau.projects.map((x) => ({ id: x.id, group: 'business' as const, part: false })) : p.holdings.map((h) => ({ id: h.id, group: ASSET_INFO[h.kind].group, part: !!h.share }));
  const shares = !p.plateau && Object.keys(p.stocks).length > 0;
  const list = all.slice(0, shares ? 5 : 8);
  if (p.left) return <span class="estate" />;
  if (!all.length && !shares) return <span class="estate none">{p.plateau ? 'Проектов пока нет' : 'Имущества пока нет'}</span>;
  return (
    <span class="estate">
      {list.map((h) => (
        <Building key={h.id} group={h.group} part={h.part} />
      ))}
      {all.length > list.length && <b>+{all.length - list.length}</b>}
      {shares && <em>акции</em>}
    </span>
  );
}

function Row({ p, s, online, pop }: { p: Player; s: PublicState; online: boolean; pop: MoneyPop | null }) {
  const c = s.settings.currency;
  const f = finance(s, p);
  const up = !!p.plateau;
  const ratio = up ? Math.min(1, Math.max(0, p.cash) / PEAK_COST) : Math.min(1, f.freedom);
  const open = !up && f.free;
  const cash = money(p.cash, c);
  return (
    <li class={`row ${s.turn.player === p.id ? 'on' : ''} ${p.left ? 'left' : ''}`}>
      <Piece color={p.color} />
      <div class="row-who">
        <b>{p.name}</b>
        <span class="row-job">
          <i>{p.left ? 'Вышел из игры' : professionById(p.professionId)?.title}</i>
          {p.bot ? <Bot size="2rem" /> : !online && !p.left ? <WifiOff size="2rem" /> : null}
          {p.skip > 0 && !p.left ? <em>пропуск: {p.skip}</em> : null}
        </span>
      </div>
      <div class="row-goal">
        <div class="row-sub">{up ? `До вершины ${percent(ratio)}` : open ? 'Лифт в Сити открыт' : `Свобода ${percent(f.freedom)}`}</div>
        <div class={`meter ${open ? 'open' : ''}`}>
          <i style={{ width: `${ratio * 100}%` }} />
        </div>
        <Estate p={p} />
      </div>
      <div class="row-money">
        <b class={`bill ${p.cash < 0 ? 'bad' : ''} ${cash.length > 10 ? 'long' : ''}`}>{cash}</b>
        <span>{up ? `доход ${money(p.plateau!.income, c, true)}` : `поток ${money(f.cashflow, c, true)}`}</span>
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
  const logs = s.log.slice(s.players.length > 6 ? -3 : s.players.length > 4 ? -5 : -8).reverse();
  const full = s.settings.mode === 'full';
  const quiet = !stage.busy && !stage.walk && !stage.dice && !stage.banner;
  const card = quiet && (!!s.turn.card || s.turn.stage !== 'roll');
  // Пока наверху никого нет, карточка может лечь поверх внутреннего круга и быть крупнее.
  const roomy = !full || !s.players.some((p) => p.track === 'plateau' && !p.left);
  const wide = !full || (roomy && (card || !!stage.dice || !!stage.banner));

  return (
    <div class={`game weather-${s.weather.now}`}>
      <Board s={s} walk={stage.walk} full={!wide}>
        <div class={`center ${wide ? 'wide' : 'tight'} ${card || stage.dice || stage.banner ? 'busy' : ''}`}>
          <Sky weather={s.weather.now} />
          {stage.banner ? (
            <BannerView b={stage.banner} s={s} />
          ) : stage.dice ? (
            <div class="dice" key={stage.dice.key}>
              <Name p={byId(s, stage.dice.p)} />
              <div class="dice-row">
                {stage.dice.dice.map((v, i) => (
                  <Die key={i} value={v} rolling />
                ))}
              </div>
            </div>
          ) : card ? (
            <Table s={s} />
          ) : (
            <Middle s={s}>{quiet ? <Call s={s} /> : <div class="call" />}</Middle>
          )}
        </div>
      </Board>

      <aside class="side">
        <header class="side-head">
          <h2>
            Круг {s.round}
            {s.lastRound ? <small>последний</small> : limit !== null && <small>осталось {clock(limit)}</small>}
          </h2>
          <Weather s={s} />
        </header>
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
                <b class={ctx.web ? 'long' : ''}>{showCode(ctx.code)}</b>
              </div>
            </>
          )}
          {ctx.fullscreen && (
            <button class="tv-icon" onClick={ctx.fullscreen} aria-label="Во весь экран">
              <Maximize size="3.2rem" />
            </button>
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

