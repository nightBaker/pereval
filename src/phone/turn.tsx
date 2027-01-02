import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { cardById } from '../shared/cards.ts';
import { ASSET_INFO, LOAN_STEP, MAX_WILL, PEAK_COST, SKILLS, SKILL_IDS, TICKERS, TICKER_IDS, peakById } from '../shared/data.ts';
import { canChoose, diceOptions, waitingFor } from '../shared/engine.ts';
import {
  buyerPrice, creditPayment, donationFor, downFor, dumpPrice, dumpStockPrice, finance, holdingFor, maxLoan, plateauIncome, rescueValue, skillPrice, temptCost,
} from '../shared/finance.ts';
import { SHARE_STEP, canJoin, freeShare, ownersOf, partnersIn, shareOf, takenShare, tally } from '../shared/partners.ts';
import type { AssetCard, GambleCard, Holding, MarketEffect, Player, ProjectCard, StockCard } from '../shared/types.ts';
import { CardSheet, DECK_LOOK, SpaceSheet, eventValue, optionValue, peakSpaceOf, rateText, spaceAt } from '../ui/card.tsx';
import { Die } from '../ui/dice.tsx';
import { percent, plural } from '../ui/format.ts';
import { Piece } from '../ui/icons.tsx';
import type { DiceShow } from '../ui/playback.ts';
import { SharesBar, ownerSlices, poolSlices, voteText } from '../ui/shares.tsx';
import { Climb, Tower } from '../ui/towers.tsx';
import type { Ctx } from './context.ts';
import { Change, Line, Stepper, WillPips } from './parts.tsx';

/** Экран хода: сверху то, что на столе, снизу кнопки решения. */
function Screen({ children, actions }: { children: ComponentChildren; actions?: ComponentChildren }) {
  return (
    <>
      <main class="p-main">{children}</main>
      {actions && <div class="p-actions">{actions}</div>}
    </>
  );
}

const loanFor = (p: Player, sum: number) => Math.ceil(Math.max(0, sum - p.cash) / LOAN_STEP) * LOAN_STEP;

export function TurnScreen({ ctx, dice, walking }: { ctx: Ctx; dice: DiceShow | null; walking: boolean }) {
  const { s, me } = ctx;
  const t = s.turn;

  if (me.left) return <Screen><Notice title="Вы вышли из игры">Партия продолжается без вас. Спасибо, что играли.</Notice></Screen>;
  if (s.phase === 'over') return <Over ctx={ctx} />;
  if (dice) {
    const who = s.players.find((p) => p.id === dice.p)!;
    return (
      <Screen>
        <div class="p-dice">
          <p>{dice.p === me.id ? (dice.gamble ? 'Решается судьба вложения' : 'Ваш бросок') : `Бросает ${who.name}`}</p>
          <div>
            {dice.dice.map((v, i) => (
              <Die key={`${dice.key}${i}`} value={v} rolling />
            ))}
          </div>
        </div>
      </Screen>
    );
  }
  if (walking) return <Screen><Notice title="Смотрите на экран">{t.player === me.id ? 'Ваша фишка идёт по доске.' : 'Фишка идёт по доске.'}</Notice></Screen>;
  if (me.cash < 0) return <Rescue ctx={ctx} />;

  const offer = s.offers.find((o) => o.to === me.id);
  if (offer) return <OfferIn key={offer.id} ctx={ctx} id={offer.id} />;

  const waiting = waitingFor(s);
  const asked = waiting.includes(me.id) && !me.auto;
  const mine = t.player === me.id;
  const key = `${t.no}${t.stage}${t.card?.id ?? ''}${t.actor}`;

  if (t.stage === 'partners' && t.actor === me.id && !me.auto) return <Gathering ctx={ctx} />;
  if (!asked) return <Watch ctx={ctx} />;
  switch (t.stage) {
    case 'roll':
      return <Roll key={key} ctx={ctx} />;
    case 'chooseDeck':
      return <ChooseDeck ctx={ctx} />;
    case 'pickCard':
      return <PickCard ctx={ctx} />;
    case 'deal': {
      const card = cardById(t.card!.id);
      if (card.type === 'stock') return <StockDeal key={key} ctx={ctx} card={card} />;
      if (card.type === 'asset') return <AssetDeal key={key} ctx={ctx} card={card} />;
      if (card.type === 'gamble') return <GambleDeal ctx={ctx} card={card} />;
      return <Watch ctx={ctx} />;
    }
    case 'auction':
      return <Bid key={key} ctx={ctx} />;
    case 'partners':
      return <JoinDeal key={key} ctx={ctx} />;
    case 'market':
      return <Market ctx={ctx} />;
    case 'want':
      return <Want ctx={ctx} />;
    case 'school':
      return <School ctx={ctx} />;
    case 'rest':
    case 'fund':
      return <Donate ctx={ctx} />;
    case 'project':
      return <Project ctx={ctx} />;
    case 'peak':
      return <Peak ctx={ctx} />;
    case 'event':
      return <PlateauEvent ctx={ctx} />;
    case 'slide':
      return <Slide ctx={ctx} />;
    case 'end':
      return mine ? <End ctx={ctx} /> : <Watch ctx={ctx} />;
  }
}

function Notice({ title, children }: { title: string; children?: ComponentChildren }) {
  return (
    <div class="notice">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

// ─── Чужой ход ───────────────────────────────────────────────────────────────

function Watch({ ctx }: { ctx: Ctx }) {
  const { s, me, text } = ctx;
  const t = s.turn;
  const p = s.players.find((x) => x.id === t.player)!;
  const actor = s.players.find((x) => x.id === t.actor) ?? p;
  const waiting = waitingFor(s).filter((id) => id !== me.id).map((id) => s.players.find((x) => x.id === id)!);
  const f = finance(s, me);
  const order = s.players.filter((x) => !x.left);
  const from = order.findIndex((x) => x.id === p.id);
  const mineIn = (order.findIndex((x) => x.id === me.id) - from + order.length) % order.length;
  return (
    <Screen>
      <div class="watch-who">
        <Piece color={p.color} />
        <div>
          <h2>{p.id === me.id ? 'Ваш ход' : `Ходит ${p.name}`}</h2>
          <p>
            {waiting.length > 0 && !(waiting.length === 1 && waiting[0].id === p.id) ? `Ждём: ${waiting.map((x) => x.name).join(', ')}. ` : ''}
            {mineIn === 1 ? 'Вы следующий.' : mineIn > 1 ? `До вашего хода: ${mineIn}.` : ''}
            {me.skip > 0 ? ` Вы пропускаете ходов: ${me.skip}.` : ''}
          </p>
        </div>
      </div>
      {t.card && <CardSheet id={t.card.id} deck={t.card.deck} s={s} p={actor} />}
      {t.result && <p class={`outcome ${t.result.tone}`}>{text(t.result.text)}</p>}
      <Progress ctx={ctx} f={f} />
    </Screen>
  );
}

function Progress({ ctx, f }: { ctx: Ctx; f: ReturnType<typeof finance> }) {
  const { s, me, $ } = ctx;
  if (me.plateau) {
    const need = Math.max(0, PEAK_COST - me.cash);
    return (
      <section class="box climb">
        <Climb s={s} p={me} />
        <div>
          <h3>Башня «{peakById(me.peakId).name}»</h3>
          <Line title="Цена вершины" value={$(PEAK_COST)} />
          <Line title={need ? 'Осталось накопить' : 'Денег хватает'} value={need ? $(need) : 'Идите к башне'} tone={need ? undefined : 'good'} />
          <Line title="До башни клеток" value={String((peakSpaceOf(me) - me.pos + 24) % 24 || 24)} />
        </div>
      </section>
    );
  }
  return (
    <section class="box climb">
      <Climb s={s} p={me} />
      <div>
        <h3>{s.settings.mode === 'short' ? 'Путь в Сити' : `Башня «${peakById(me.peakId).name}»`}</h3>
        <Line title="Пассивный доход" value={$(f.passive)} />
        <Line title="Расходы" value={$(f.expenses)} />
        <Line title="Воля" value={<WillPips will={me.will} max={MAX_WILL} />} />
      </div>
    </section>
  );
}

// ─── Начало и конец хода ─────────────────────────────────────────────────────

function Roll({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const options = diceOptions(me);
  const [n, setN] = useState(options.includes(2) ? 2 : options[0]);
  const f = finance(s, me);
  const free = me.track === 'valley' && f.free;
  const roll = (
    <button class={`btn ${free ? 'second' : 'huge'}`} onClick={() => act({ t: 'roll', dice: n })}>
      {n === 1 ? 'Бросить кубик' : `Бросить ${n} кубика`}
    </button>
  );
  return (
    <Screen
      actions={
        <>
          {options.length > 1 && (
            <div class="segment" role="group" aria-label="Сколько кубиков бросить">
              {options.map((o) => (
                <button key={o} class={o === n ? 'on' : ''} onClick={() => setN(o)}>
                  {o}
                </button>
              ))}
            </div>
          )}
          {free && (
            <button class="btn huge" onClick={() => act({ t: 'cross' })}>
              Подняться в Сити
            </button>
          )}
          {roll}
        </>
      }
    >
      <Notice title="Ваш ход">{options.length > 1 ? `Выберите, сколько кубиков бросить. Таких ходов осталось: ${me.freeDice}.` : free ? '' : 'Бросайте кубик, движение видно на большом экране.'}</Notice>
      {free && <CrossInfo ctx={ctx} f={f} income={$(plateauIncome(s, me))} />}
      <Progress ctx={ctx} f={f} />
    </Screen>
  );
}

function CrossInfo({ ctx, f, income }: { ctx: Ctx; f: ReturnType<typeof finance>; income: string }) {
  const short = ctx.s.settings.mode === 'short';
  return (
    <section class="box accent">
      <h3>Лифт в Сити открыт</h3>
      {short ? (
        <p>Пассивный доход покрыл расходы. Поднимитесь в Сити, и победа ваша.</p>
      ) : (
        <>
          <p>Имущество и долги останутся внизу, в Сити вас ждут другие суммы. Чем больше запас свободы, тем выше доход: максимум при 200%.</p>
          <Line title="Ваша свобода" value={percent(f.freedom)} />
          <Line title="Доход в Сити" value={income} tone="good" />
        </>
      )}
    </section>
  );
}

function End({ ctx }: { ctx: Ctx }) {
  const { s, me, act, text, $ } = ctx;
  const t = s.turn;
  const f = finance(s, me);
  const free = me.track === 'valley' && f.free;
  const broke = s.players.find((p) => !p.left && p.cash < 0);
  return (
    <Screen
      actions={
        <>
          {free && (
            <button class="btn" onClick={() => act({ t: 'cross' })}>
              Подняться в Сити
            </button>
          )}
          <button class={`btn ${free ? 'second' : ''}`} disabled={!!broke} onClick={() => act({ t: 'endTurn' })}>
            {broke ? `Ждём: ${broke.name}` : 'Завершить ход'}
          </button>
        </>
      }
    >
      {t.card ? <CardSheet id={t.card.id} deck={t.card.deck} s={s} p={me} /> : <SpaceSheet space={spaceAt(me)} text={t.result ? text(t.result.text) : undefined} />}
      {t.card && t.result && <p class={`outcome ${t.result.tone}`}>{text(t.result.text)}</p>}
      {free && <CrossInfo ctx={ctx} f={f} income={$(plateauIncome(s, me))} />}
      <Progress ctx={ctx} f={f} />
    </Screen>
  );
}

// ─── Сделки ──────────────────────────────────────────────────────────────────

function ChooseDeck({ ctx }: { ctx: Ctx }) {
  const { me, act, $, s } = ctx;
  return (
    <Screen
      actions={
        <>
          <button class="btn choice deck" style={{ '--deck': DECK_LOOK.small.color }} onClick={() => act({ t: 'deck', deck: 'small' })}>
            <b>Малая сделка</b>
            <span>Акции, студии, малые дела. Взнос до {$(5000)}</span>
          </button>
          <button class="btn choice deck" style={{ '--deck': DECK_LOOK.big.color }} onClick={() => act({ t: 'deck', deck: 'big' })}>
            <b>Крупная сделка</b>
            <span>Дома, магазины, бизнес. Взнос от {$(6000)}</span>
          </button>
        </>
      }
    >
      <Notice title="Какую сделку ищем?">{`У вас ${$(me.cash)}. Банк готов дать ещё ${$(maxLoan(s, me))} под ${rateText(s, me)} в месяц.`}</Notice>
    </Screen>
  );
}

function PickCard({ ctx }: { ctx: Ctx }) {
  const { s, me, act } = ctx;
  const t = s.turn;
  return (
    <Screen>
      <Notice title="Возьмите одну из двух">Аналитика работает: вторая карточка уйдёт в колоду.</Notice>
      {t.choices.map((id, i) => (
        <div key={id} class="pick">
          <CardSheet id={id} deck={t.card!.deck} s={s} p={me} />
          <button class="btn" onClick={() => act({ t: 'pick', index: i })}>
            Взять эту
          </button>
        </div>
      ))}
    </Screen>
  );
}

function AssetDeal({ ctx, card }: { ctx: Ctx; card: AssetCard }) {
  const { s, me, act, $ } = ctx;
  const t = s.turn;
  const [selling, setSelling] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [min, setMin] = useState(100);
  const shared = partnersIn(t.pool).length > 0;
  const share = 100 - takenShare(t.pool);
  const down = downFor(s, me, card, share);
  const loan = loanFor(me, down);
  const allowed = loan <= maxLoan(s, me);
  const canInvite = !t.pool && s.players.some((p) => p.id !== me.id && canJoin(s, p, card));
  const rivals = s.players.filter((p) => p.id !== me.id && !p.left && p.track === 'valley' && p.cash > 0);
  const canAuction = t.player === me.id && t.actor === me.id && !t.auctioned && !shared && rivals.length > 0;

  if (inviting) return <Invite ctx={ctx} card={card} onBack={() => setInviting(false)} />;
  if (selling) {
    return (
      <Screen
        actions={
          <>
            <button class="btn" onClick={() => act({ t: 'auction', min })}>
              Объявить торги
            </button>
            <button class="btn second" onClick={() => setSelling(false)}>
              Назад
            </button>
          </>
        }
      >
        <Notice title="Торги за право на сделку">Остальные тайно назовут цену. Победитель заплатит её вам и сам решит, покупать ли «{card.title}».</Notice>
        <section class="box">
          <h3>Начальная ставка</h3>
          <Stepper label="Начальная ставка" value={min} min={0} max={5000} step={100} onChange={setMin} format={(n) => $(n)} />
        </section>
      </Screen>
    );
  }
  return (
    <Screen
      actions={
        <>
          {loan === 0 ? (
            <button class="btn" onClick={() => act({ t: 'buy' })}>
              {shared ? `Купить вместе, с вас ${$(down)}` : `Купить за ${$(down)}`}
            </button>
          ) : allowed ? (
            <button class="btn" onClick={() => act({ t: 'loan', amount: loan }, { t: 'buy' })}>
              Взять кредит {$(loan)} и купить
            </button>
          ) : (
            <p class="why">Не хватает {$(down - me.cash)}, и банк столько не даст.</p>
          )}
          {canInvite && (
            <button class="btn second" onClick={() => setInviting(true)}>
              Купить вместе с партнёрами
            </button>
          )}
          <div class="btn-row">
            {canAuction && (
              <button class="btn second" onClick={() => setSelling(true)}>
                На торги
              </button>
            )}
            <button class="btn second" onClick={() => act({ t: 'pass' })}>
              Отказаться
            </button>
          </div>
        </>
      }
    >
      {shared ? (
        <section class="box">
          <h3>Партнёры собрались</h3>
          <Parts ctx={ctx} />
          <p class="box-note">Они уже внесли свои части. Если откажетесь, деньги к ним вернутся.</p>
        </section>
      ) : (
        t.pool && <p class="tip">Никто не вошёл в долю. Можно купить одному.</p>
      )}
      <CardSheet id={card.id} deck={t.card!.deck} s={s} p={me} />
      {(loan === 0 || allowed) && <IfBought ctx={ctx} card={card} share={share} loan={loan} />}
      {card.kind === 'land' && <p class="tip">Участок не приносит дохода. Его покупают, чтобы дождаться покупателя с большой надбавкой.</p>}
    </Screen>
  );
}

/** Что изменится, если купить имущество целиком или свою долю. */
function IfBought({ ctx, card, share, loan }: { ctx: Ctx; card: AssetCard; share: number; loan: number }) {
  const { s, me, $ } = ctx;
  const h = holdingFor(s, me, card, 'new', share);
  const now = finance(s, me);
  const then = finance(s, { ...me, cash: me.cash + loan - h.down, loan: me.loan + loan, holdings: [...me.holdings, h] });
  return (
    <section class="box">
      <h3>{share === 100 ? 'Если купить' : `Ваша доля ${share}%`}</h3>
      {share < 100 && <Line title="Ваш взнос" value={$(h.down)} strong />}
      {loan > 0 && <Line title={`Кредит ${$(loan)}`} value={`${$(-(then.expenses - now.expenses))} в месяц`} tone="bad" />}
      <Change title="Денежный поток" from={$(now.cashflow)} to={$(then.cashflow)} good={then.cashflow === now.cashflow ? null : then.cashflow > now.cashflow} />
      <Change title="Свобода" from={percent(now.freedom)} to={percent(then.freedom)} good={then.freedom === now.freedom ? null : then.freedom > now.freedom} />
      <Line title="Останется денег" value={$(me.cash + loan - h.down)} />
      {h.flow > 0 && <Line title="Взнос вернётся" value={`за ${Math.ceil(h.down / h.flow)} мес.`} />}
    </section>
  );
}

// ─── Покупка вместе ──────────────────────────────────────────────────────────

/** Кто сколько взял в открытой сделке. */
function Parts({ ctx }: { ctx: Ctx }) {
  const { s, me } = ctx;
  const pool = s.turn.pool!;
  const choosing = s.turn.stage === 'partners';
  const list = poolSlices(s);
  return (
    <>
      <SharesBar list={list} rest="Свободно" />
      {list.map(({ p, share }, i) => (
        <div key={p.id} class="part">
          <Piece color={p.color} />
          <span>{p.id === me.id ? 'Вы' : p.name}</span>
          <b>{i === 0 && choosing ? `от ${share}%` : `${share}%`}</b>
        </div>
      ))}
      {choosing &&
        pool.invited.filter((id) => !pool.shares[id]).map((id) => {
          const p = s.players.find((x) => x.id === id)!;
          return (
            <div key={id} class="part">
              <Piece color={p.color} />
              <span>{id === me.id ? 'Вы' : p.name}</span>
              <small>{p.left ? 'вышел из игры' : pool.shares[id] === 0 ? 'отказ' : 'выбирает долю'}</small>
            </div>
          );
        })}
    </>
  );
}

function Invite({ ctx, card, onBack }: { ctx: Ctx; card: AssetCard; onBack: () => void }) {
  const { s, me, act, $ } = ctx;
  const guests = s.players.filter((p) => p.id !== me.id && canJoin(s, p, card));
  const [out, setOut] = useState<string[]>([]);
  const own = Math.floor((me.cash / Math.max(1, downFor(s, me, card))) * SHARE_STEP) * SHARE_STEP;
  const [keep, setKeep] = useState(Math.max(SHARE_STEP, Math.min(50, own)));
  const to = guests.filter((p) => !out.includes(p.id)).map((p) => p.id);
  const down = downFor(s, me, card, keep);
  return (
    <Screen
      actions={
        <>
          <button class="btn" disabled={to.length === 0} onClick={() => act({ t: 'invite', to, keep })}>
            {to.length ? 'Позвать в долю' : 'Выберите партнёров'}
          </button>
          <button class="btn second" onClick={onBack}>
            Назад
          </button>
        </>
      }
    >
      <Notice title="Купить вместе">{`Взнос ${$(downFor(s, me, card))} за «${card.title}» разделится по долям. Доход и деньги от продажи тоже.`}</Notice>
      <section class="box">
        <h3>Кого позвать</h3>
        <div class="chips">
          {guests.map((p) => (
            <button key={p.id} class={out.includes(p.id) ? '' : 'on'} aria-pressed={!out.includes(p.id)} onClick={() => setOut(out.includes(p.id) ? out.filter((x) => x !== p.id) : [...out, p.id])}>
              {p.name}
            </button>
          ))}
        </div>
      </section>
      <section class="box">
        <h3>Себе оставлю не меньше</h3>
        <Stepper label="Ваша доля" value={keep} min={SHARE_STEP} max={100 - SHARE_STEP} step={SHARE_STEP} onChange={setKeep} format={(n) => `${n}%`} />
        <Line title={`Ваш взнос за ${keep}%`} value={$(down)} tone={down > me.cash ? 'bad' : undefined} note={down > me.cash ? 'Понадобится кредит' : undefined} />
        <Line title="Партнёры могут взять" value={`до ${100 - keep}%`} note="Что не возьмут, останется за вами" />
      </section>
    </Screen>
  );
}

/** Организатор ждёт, пока партнёры выберут доли. */
function Gathering({ ctx }: { ctx: Ctx }) {
  const { s, me, act } = ctx;
  const t = s.turn;
  return (
    <Screen
      actions={
        <button class="btn second" onClick={() => act({ t: 'closeInvite' })}>
          Не ждать остальных
        </button>
      }
    >
      <Notice title="Партнёры выбирают доли">Когда все ответят, вы решите, покупать ли.</Notice>
      <section class="box">
        <h3>Кто в доле</h3>
        <Parts ctx={ctx} />
      </section>
      <CardSheet id={t.card!.id} deck={t.card!.deck} s={s} p={me} />
    </Screen>
  );
}

function JoinDeal({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const t = s.turn;
  const pool = t.pool!;
  const card = cardById(t.card!.id) as AssetCard;
  const host = s.players.find((p) => p.id === t.actor)!;
  const free = freeShare(pool);
  const bank = maxLoan(s, me);
  // Больше, чем потянут деньги и кредит, не предлагаем.
  let max = free;
  while (max > SHARE_STEP && loanFor(me, downFor(s, me, card, max)) > bank) max -= SHARE_STEP;
  const [picked, setShare] = useState(Math.min(max, 30));
  const share = Math.max(SHARE_STEP, Math.min(max, picked));
  const down = downFor(s, me, card, share);
  const loan = loanFor(me, down);
  const possible = loan <= bank;
  return (
    <Screen
      actions={
        <>
          <button class="btn" disabled={!possible} onClick={() => act(loan ? { t: 'join', share, loan } : { t: 'join', share })}>
            {!possible ? 'На долю не хватает денег' : loan ? `Кредит ${$(loan)} и доля ${share}%` : `Взять ${share}% за ${$(down)}`}
          </button>
          <button class="btn second" onClick={() => act({ t: 'join', share: 0 })}>
            Отказаться
          </button>
        </>
      }
    >
      <Notice title={`${host.name} зовёт в долю`}>{`«${card.title}». Взнос, доход и деньги от продажи делятся по долям.`}</Notice>
      <section class="box">
        <h3>Какую долю возьмёте</h3>
        <Stepper label="Ваша доля" value={share} min={SHARE_STEP} max={Math.max(SHARE_STEP, max)} step={SHARE_STEP} onChange={setShare} format={(n) => `${n}%`} />
        <p class="box-note">{max < free ? `Свободно ${free}%, вам по силам ${max}%.` : `Свободно ${free}%.`}</p>
      </section>
      {possible && <IfBought ctx={ctx} card={card} share={share} loan={loan} />}
      <CardSheet id={card.id} deck={t.card!.deck} s={s} p={me} />
      <section class="box">
        <h3>Кто в доле</h3>
        <Parts ctx={ctx} />
      </section>
    </Screen>
  );
}

function GambleDeal({ ctx, card }: { ctx: Ctx; card: GambleCard }) {
  const { s, me, act, $ } = ctx;
  const chance = Math.round(((7 - card.need) / 6) * 100);
  return (
    <Screen
      actions={
        <>
          <button class="btn" disabled={me.cash < card.cost} onClick={() => act({ t: 'buy' })}>
            {me.cash < card.cost ? `Нужно ${$(card.cost)}` : `Вложить ${$(card.cost)} и бросить кубик`}
          </button>
          <button class="btn second" onClick={() => act({ t: 'pass' })}>
            Отказаться
          </button>
        </>
      }
    >
      <CardSheet id={card.id} deck={s.turn.card!.deck} s={s} p={me} />
      <section class="box">
        <h3>Расклад</h3>
        <Line title="Шанс на успех" value={`${chance}%`} />
        <Line title="При успехе в плюсе" value={$(card.win - card.cost, true)} tone="good" />
        <Line title="При неудаче" value={$(-card.cost)} tone="bad" />
      </section>
    </Screen>
  );
}

function PriceScale({ card, history }: { card: StockCard; history: number[] }) {
  const { low, high } = TICKERS[card.ticker];
  const at = (v: number) => `${Math.max(0, Math.min(100, ((v - low) / (high - low)) * 100))}%`;
  return (
    <div class="scale" role="img" aria-label={`Цена ${card.price} в диапазоне от ${low} до ${high}`}>
      {history.slice(0, -1).map((v, i) => (
        <i key={i} style={{ left: at(v) }} />
      ))}
      <b style={{ left: at(card.price) }} />
    </div>
  );
}

function StockDeal({ ctx, card }: { ctx: Ctx; card: StockCard }) {
  const { s, me, act, $ } = ctx;
  const t = s.turn;
  const info = TICKERS[card.ticker];
  const lot = me.stocks[card.ticker];
  const buyer = t.actor === me.id;
  const afford = Math.floor(Math.max(0, me.cash) / card.price);
  const [mode, setMode] = useState<'buy' | 'sell'>(buyer ? 'buy' : 'sell');
  const max = mode === 'buy' ? afford : lot?.qty ?? 0;
  const [qty, setQty] = useState(mode === 'buy' ? Math.min(afford, Math.max(0, Math.floor(afford / 20) * 10)) : lot?.qty ?? 0);
  const q = Math.min(qty, max);
  const average = lot ? lot.cost / lot.qty : 0;
  const gain = lot ? Math.round(q * card.price - average * q) : 0;
  const pick = (m: 'buy' | 'sell') => {
    setMode(m);
    setQty(m === 'sell' ? lot?.qty ?? 0 : Math.floor(afford / 20) * 10);
  };
  return (
    <Screen
      actions={
        <>
          {max > 0 && (
            <button class="btn" disabled={q < 1} onClick={() => act(mode === 'buy' ? { t: 'buy', qty: q } : { t: 'sellStock', qty: q })}>
              {mode === 'buy' ? `Купить ${q} шт. за ${$(q * card.price)}` : `Продать ${q} шт. за ${$(q * card.price)}`}
            </button>
          )}
          <button class={`btn ${max > 0 ? 'second' : ''}`} onClick={() => act({ t: 'done' })}>
            Готово
          </button>
        </>
      }
    >
      <CardSheet id={card.id} deck={t.card!.deck} s={s} p={me} />
      <section class="box">
        <h3>
          Цена «{info.name}», {info.about}
        </h3>
        <PriceScale card={card} history={s.quotes[card.ticker]} />
        <div class="scale-ends">
          <span>{$(info.low)}</span>
          <span>{$(info.high)}</span>
        </div>
        {lot && <Line title={`У вас ${lot.qty} шт.`} value={`в среднем по ${$(average)}`} />}
      </section>
      {buyer && lot && (
        <div class="segment">
          <button class={mode === 'buy' ? 'on' : ''} onClick={() => pick('buy')}>
            Купить
          </button>
          <button class={mode === 'sell' ? 'on' : ''} onClick={() => pick('sell')}>
            Продать
          </button>
        </div>
      )}
      {max > 0 ? (
        <section class="box">
          <h3>Сколько акций</h3>
          <Stepper
            label="Количество акций"
            value={q}
            min={0}
            max={max}
            step={max >= 100 ? 10 : 1}
            onChange={setQty}
            presets={[
              { label: 'Четверть', value: Math.floor(max / 4) },
              { label: 'Половина', value: Math.floor(max / 2) },
              { label: 'Все', value: max },
            ]}
          />
          {mode === 'sell' ? <Line title={gain >= 0 ? 'Прибыль' : 'Убыток'} value={$(gain, true)} tone={gain >= 0 ? 'good' : 'bad'} /> : <Line title="Останется денег" value={$(me.cash - q * card.price)} />}
          {mode === 'buy' && info.dividend > 0 && <Line title="Доход в месяц" value={$(Math.floor(q * info.dividend), true)} tone="good" />}
        </section>
      ) : (
        <p class="tip">{buyer ? 'На акции сейчас не хватает денег.' : 'У вас больше нет этих акций.'}</p>
      )}
    </Screen>
  );
}

function Bid({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const a = s.turn.auction!;
  const card = cardById(s.turn.card!.id) as AssetCard;
  const down = downFor(s, me, card);
  const start = Math.max(a.min, 100);
  const [amount, setAmount] = useState(Math.min(start, me.cash));
  const left = me.cash - amount;
  const gap = loanFor({ ...me, cash: left }, down);
  return (
    <Screen
      actions={
        <>
          <button class="btn" disabled={amount < Math.max(1, a.min) || amount > me.cash} onClick={() => act({ t: 'bid', amount })}>
            Поставить {$(amount)}
          </button>
          <button class="btn second" onClick={() => act({ t: 'bid', amount: 0 })}>
            Не участвовать
          </button>
        </>
      }
    >
      <Notice title="Торги">Вы покупаете право на сделку. Ставки тайные, побеждает большая. Взнос платится отдельно.</Notice>
      <CardSheet id={card.id} deck={s.turn.card!.deck} s={s} p={me} />
      <section class="box">
        <h3>Ваша ставка</h3>
        <Stepper label="Ставка" value={amount} min={Math.min(a.min, me.cash)} max={Math.max(0, me.cash)} step={100} onChange={setAmount} format={(n) => $(n)} />
        <Line title="Взнос по сделке" value={$(down)} />
        <Line title="Денег после ставки" value={$(left)} />
        {gap > 0 && <p class="tip">{gap <= maxLoan(s, me) ? `Для взноса понадобится кредит ${$(gap)}.` : 'На взнос после такой ставки не хватит даже с кредитом.'}</p>}
      </section>
    </Screen>
  );
}

// ─── Рынок ───────────────────────────────────────────────────────────────────

function Market({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const card = cardById(s.turn.card!.id);
  if (card.type !== 'market' && card.type !== 'notice') return null;
  const list = me.holdings.flatMap((h) => {
    const price = buyerPrice(s, me, h, card.effect);
    return price === null ? [] : [{ h, price, net: price - h.debt }];
  });
  // Один общий объект: голос и есть всё решение, поэтому кнопки стоят внизу, под рукой.
  const only = list.length === 1 && list[0].h.deal ? list[0].h : null;
  return (
    <Screen
      actions={
        only ? (
          <VoteButtons ctx={ctx} h={only} effect={card.effect} />
        ) : (
          <button class="btn second" onClick={() => act({ t: 'done' })}>
            Больше ничего не продаю
          </button>
        )
      }
    >
      <CardSheet id={card.id} deck={s.turn.card!.deck} s={s} p={me} />
      {list.map(({ h, price, net }) => {
        if (h.deal) return <VoteBox key={h.id} ctx={ctx} h={h} price={price} effect={only ? null : card.effect} />;
        const profit = net - h.down;
        return (
          <section key={h.id} class="box">
            <h3>{h.title}</h3>
            <Line title="Цена покупателя" value={$(price)} />
            {h.debt > 0 && <Line title={ASSET_INFO[h.kind].group === 'estate' ? 'Закрыть ипотеку' : 'Закрыть кредит дела'} value={$(-h.debt)} />}
            <Line title="Получите" value={$(net)} strong />
            <Line title={profit >= 0 ? 'Прибыль к взносу' : 'Убыток к взносу'} value={$(profit, true)} tone={profit >= 0 ? 'good' : 'bad'} />
            {h.flow !== 0 && <Line title={h.flow > 0 ? 'Потеряете поток' : 'Уйдёт расход'} value={`${$(-h.flow, true)} в месяц`} tone={h.flow > 0 ? 'bad' : 'good'} />}
            <button class="btn" disabled={me.cash + net < 0} onClick={() => act({ t: 'sell', holdingId: h.id })}>
              Продать
            </button>
          </section>
        );
      })}
    </Screen>
  );
}

/** Голос о продаже общего имущества. Нужны владельцы больше чем половины долей. */
function VoteButtons({ ctx, h, effect }: { ctx: Ctx; h: Holding; effect: MarketEffect }) {
  const { s, me, act } = ctx;
  const deal = h.deal!;
  const mine = s.turn.votes?.[deal]?.[me.id];
  const v = tally(s, deal);
  const decides = (v.yes + (mine === true ? 0 : shareOf(h))) * 2 > v.total;
  // Продажа не должна загонять в минус никого из партнёров.
  const short = decides ? ownersOf(s, deal).find(({ p, h: part }) => p.cash + (buyerPrice(s, p, part, effect) ?? 0) - part.debt < 0)?.p : undefined;
  return (
    <>
      {short && <p class="box-note">{short.id === me.id ? 'Цена не покроет вашу часть долга.' : `Цена не покроет долг игрока ${short.name}, продать нельзя.`}</p>}
      <div class="btn-row vote">
        <button class={`btn ${mine === true ? 'second' : ''}`} disabled={mine === true || !!short} onClick={() => act({ t: 'vote', deal, yes: true })}>
          {mine === true ? 'Вы за' : decides ? 'Продать' : 'За продажу'}
        </button>
        <button class="btn second" disabled={mine === false} onClick={() => act({ t: 'vote', deal, yes: false })}>
          {mine === false ? 'Вы против' : 'Против'}
        </button>
      </div>
    </>
  );
}

function VoteBox({ ctx, h, price, effect }: { ctx: Ctx; h: Holding; price: number; effect: MarketEffect | null }) {
  const { s, $ } = ctx;
  const net = price - h.debt;
  const profit = net - h.down;
  return (
    <section class="box">
      <h3>{h.title}</h3>
      <SharesBar list={ownerSlices(s, h.deal!)} rest="У банка" />
      <p class="box-note shares-note">{voteText(s, h.deal!)}</p>
      <Line title={`Цена за вашу долю ${shareOf(h)}%`} value={$(price)} />
      {h.debt > 0 && <Line title="Закрыть вашу часть долга" value={$(-h.debt)} />}
      <Line title="Получите" value={$(net)} strong />
      <Line title={profit >= 0 ? 'Прибыль к взносу' : 'Убыток к взносу'} value={$(profit, true)} tone={profit >= 0 ? 'good' : 'bad'} />
      {h.flow !== 0 && <Line title={h.flow > 0 ? 'Потеряете поток' : 'Уйдёт расход'} value={`${$(-h.flow, true)} в месяц`} tone={h.flow > 0 ? 'bad' : 'good'} />}
      {effect && <VoteButtons ctx={ctx} h={h} effect={effect} />}
    </section>
  );
}

// ─── Хотелки ─────────────────────────────────────────────────────────────────

function Want({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const card = cardById(s.turn.card!.id);
  const sheet = <CardSheet id={card.id} deck="want" s={s} p={me} />;
  if (card.type === 'choice') {
    return (
      <Screen
        actions={card.options.map((o, i) => (
          <button key={o.label} class="btn choice" disabled={!canChoose(me, card, i)} onClick={() => act({ t: 'option', index: i })}>
            <b>{o.label}</b>
            <span>{optionValue(o, s.settings.currency)}</span>
          </button>
        ))}
      >
        {sheet}
        <section class="box">
          <Line title="Воля" value={<WillPips will={me.will} max={MAX_WILL} />} />
        </section>
      </Screen>
    );
  }
  if (card.type === 'accident') {
    return (
      <Screen
        actions={
          <button class="btn" onClick={() => act({ t: 'want', how: 'cash' })}>
            {me.insured ? 'Оплатит страховка' : `Заплатить ${$(card.cost)}`}
          </button>
        }
      >
        {sheet}
        {!me.insured && <p class="tip">От неприятностей защищает страховка. Её можно оформить во вкладке «Финансы».</p>}
      </Screen>
    );
  }
  if (card.type !== 'tempt') return null;
  const cost = temptCost(me, card.cost);
  return (
    <Screen
      actions={
        <>
          <button class="btn choice" disabled={me.will < 1} onClick={() => act({ t: 'want', how: 'will' })}>
            <b>Устоять</b>
            <span>{me.will < 1 ? 'Воля закончилась. Её восстанавливает парк' : `Минус одна воля, останется ${me.will - 1}`}</span>
          </button>
          <button class="btn choice" disabled={me.cash < cost} onClick={() => act({ t: 'want', how: 'cash' })}>
            <b>Купить за {$(cost)}</b>
            <span>{me.cash < cost ? 'Не хватает денег' : 'Деньгами сразу'}</span>
          </button>
          <button class="btn choice" onClick={() => act({ t: 'want', how: 'credit' })}>
            <b>На кредитку</b>
            <span>Платёж больше на {$(creditPayment(cost))} в месяц, пока не закроете долг</span>
          </button>
        </>
      }
    >
      {sheet}
      <section class="box">
        <Line title="Ваша воля" value={<WillPips will={me.will} max={MAX_WILL} />} />
      </section>
    </Screen>
  );
}

// ─── Школа, парк, фонд ──────────────────────────────────────────────────────

function School({ ctx }: { ctx: Ctx }) {
  const { me, act, $ } = ctx;
  const price = skillPrice(me);
  return (
    <Screen
      actions={
        <button class="btn second" onClick={() => act({ t: 'learn', skill: null })}>
          Пропустить учёбу
        </button>
      }
    >
      <Notice title="Школа">{`Один навык за ${$(price)}. Он останется до конца партии. У вас ${$(me.cash)}.`}</Notice>
      <div class="cards">
        {SKILL_IDS.map((id) => {
          const has = me.skills.includes(id);
          return (
            <button key={id} class="btn choice" disabled={has || me.cash < price} onClick={() => act({ t: 'learn', skill: id })}>
              <b>{SKILLS[id].title}</b>
              <span>{has ? 'Уже освоено' : SKILLS[id].text}</span>
            </button>
          );
        })}
      </div>
    </Screen>
  );
}

function Donate({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const sum = donationFor(s, me);
  const rest = s.turn.stage === 'rest';
  return (
    <Screen
      actions={
        <>
          <button class="btn" disabled={me.cash < sum} onClick={() => act({ t: 'donate', yes: true })}>
            {me.cash < sum ? `Для помощи нужно ${$(sum)}` : `Помочь и отдать ${$(sum)}`}
          </button>
          <button class="btn second" onClick={() => act({ t: 'donate', yes: false })}>
            {rest ? 'Просто отдохнуть' : 'В другой раз'}
          </button>
        </>
      }
    >
      <SpaceSheet space={rest ? 'rest' : 'fund'} text={rest ? 'Вы отдохнули: плюс одна воля. Можно поделиться десятой частью дохода с теми, кому сейчас труднее.' : 'Отдайте десятую часть дохода чужой мечте.'} />
      <section class="box">
        <h3>Что даёт помощь</h3>
        <p>Три следующих хода вы сами решаете, сколько кубиков бросать: {me.track === 'valley' ? 'один или два' : 'от одного до трёх'}. С двумя кубиками касса встречается чаще, с одним легче попасть на сделки.</p>
      </section>
    </Screen>
  );
}

// ─── Сити ────────────────────────────────────────────────────────────────────

function Project({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const card = cardById(s.turn.card!.id) as ProjectCard;
  const enough = me.cash >= card.cost;
  return (
    <Screen
      actions={
        <>
          <button class="btn" disabled={!enough} onClick={() => act({ t: 'invest' })}>
            {enough ? `Вложить ${$(card.cost)}` : `Не хватает ${$(card.cost - me.cash)}`}
          </button>
          <button class="btn second" onClick={() => act({ t: 'endTurn' })}>
            Пропустить проект
          </button>
        </>
      }
    >
      <CardSheet id={card.id} deck="project" s={s} p={me} />
      <section class="box">
        <h3>Если вложиться</h3>
        {card.need && <Line title="Шанс на успех" value={`${Math.round(((7 - card.need) / 6) * 100)}%`} />}
        <Line title="Окупится" value={`за ${Math.ceil(card.cost / card.flow)} ${plural(Math.ceil(card.cost / card.flow), 'выплату', 'выплаты', 'выплат')}`} />
        <Change title="Доход в Сити" from={$(me.plateau!.income)} to={$(me.plateau!.income + card.flow)} good />
        <Line title="Останется денег" value={$(me.cash - card.cost)} tone={enough ? undefined : 'bad'} />
      </section>
    </Screen>
  );
}

function PeakNotice({ me, children }: { me: Player; children?: ComponentChildren }) {
  const peak = peakById(me.peakId);
  return (
    <div class="notice peak-notice">
      <Tower peak={peak.id} color={me.color} level={1} />
      <h2>Башня «{peak.name}»</h2>
      <p>
        <b>{peak.dream}.</b> {peak.text}
      </p>
      {children}
    </div>
  );
}

function Peak({ ctx }: { ctx: Ctx }) {
  const { me, act, $ } = ctx;
  return (
    <Screen
      actions={
        <button class="btn huge" onClick={() => act({ t: 'claim' })}>
          Подняться на вершину
        </button>
      }
    >
      <PeakNotice me={me}>
        <p>Вы дошли, и {$(PEAK_COST)} у вас есть.</p>
      </PeakNotice>
    </Screen>
  );
}

function PlateauEvent({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const card = cardById(s.turn.card!.id);
  if (card.type !== 'event') return null;
  const income = me.plateau!.income;
  return (
    <Screen
      actions={card.options.map((o, i) => {
        const cost = Math.round((income * (o.cashPct ?? 0)) / 100);
        const blocked = !!o.flowPct && cost < 0 && me.cash + cost < 0;
        return (
          <button key={o.label} class="btn choice" disabled={blocked} onClick={() => act({ t: 'option', index: i })}>
            <b>{o.label}</b>
            <span>{blocked ? `Нужно ${$(-cost)}` : o.hint ?? eventValue(o, income, s.settings.currency)}</span>
          </button>
        );
      })}
    >
      <CardSheet id={card.id} deck="event" s={s} p={me} />
    </Screen>
  );
}

function Slide({ ctx }: { ctx: Ctx }) {
  const { me, act, $ } = ctx;
  const side = me.plateau!;
  const sum = Math.round(side.income * 0.5);
  const weakest = [...side.projects].sort((a, b) => a.flow - b.flow)[0];
  return (
    <Screen
      actions={
        <>
          <button class="btn choice" disabled={me.cash < sum} onClick={() => act({ t: 'slide', how: 'pay' })}>
            <b>Вызвать аварийную бригаду</b>
            <span>{$(-sum)}</span>
          </button>
          <button class="btn choice" onClick={() => act({ t: 'slide', how: 'lose' })}>
            <b>Потерять проект</b>
            <span>
              {weakest.title}, доход {$(-weakest.flow)}
            </span>
          </button>
        </>
      }
    >
      <SpaceSheet space="slide" />
    </Screen>
  );
}

// ─── Минус на счёте, предложения, финал ──────────────────────────────────────

function Rescue({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const need = -me.cash;
  const loan = Math.ceil(need / LOAN_STEP) * LOAN_STEP;
  const limit = maxLoan(s, me);
  const hopeless = me.cash + rescueValue(s, me) < 0;
  const offer = Math.min(loan, limit);
  return (
    <Screen
      actions={
        <>
          {offer > 0 && (
            <button class="btn" onClick={() => act({ t: 'loan', amount: offer })}>
              Взять кредит {$(offer)}
            </button>
          )}
          {hopeless && (
            <button class="btn danger" onClick={() => act({ t: 'bankrupt' })}>
              Начать заново
            </button>
          )}
        </>
      }
    >
      <div class="notice bad-notice">
        <h2>Вы в минусе на {$(need)}</h2>
        <p>{hopeless ? 'Кредита и имущества не хватит. Банк заберёт имущество и спишет кредит банка, кредитку и автокредит. Вы получите половину зарплаты и пропустите ход.' : 'Возьмите кредит или срочно продайте имущество банку за полцены. Пока счёт в минусе, игра ждёт.'}</p>
      </div>
      {me.holdings.map((h) => (
        <section key={h.id} class="box">
          <h3>{h.title}{h.deal ? `, доля ${shareOf(h)}%` : ''}</h3>
          <Line title="Банк заплатит" value={$(dumpPrice(h))} note={`Потеряете поток ${$(h.flow)} в месяц`} />
          <button class="btn second" onClick={() => act({ t: 'dump', holdingId: h.id })}>
            Отдать банку
          </button>
        </section>
      ))}
      {TICKER_IDS.filter((t) => me.stocks[t]).map((t) => {
        const lot = me.stocks[t]!;
        const price = dumpStockPrice(s.quotes, t);
        const qty = Math.min(lot.qty, Math.ceil(need / price));
        return (
          <section key={t} class="box">
            <h3>Акции «{TICKERS[t].name}»</h3>
            <Line title={`${qty} из ${lot.qty} шт. по ${$(price)}`} value={$(qty * price)} />
            <button class="btn second" onClick={() => act({ t: 'dumpStock', ticker: t, qty })}>
              Продать срочно
            </button>
          </section>
        );
      })}
    </Screen>
  );
}

function OfferIn({ ctx, id }: { ctx: Ctx; id: string }) {
  const { s, me, act, $ } = ctx;
  const o = s.offers.find((x) => x.id === id)!;
  const from = s.players.find((p) => p.id === o.from)!;
  const h = from.holdings.find((x) => x.id === o.holdingId);
  if (!h) return null;
  return (
    <Screen
      actions={
        <>
          <button class="btn" disabled={me.cash < o.price} onClick={() => act({ t: 'offerReply', id, accept: true })}>
            {me.cash < o.price ? `Не хватает ${$(o.price - me.cash)}` : `Купить за ${$(o.price)}`}
          </button>
          <button class="btn second" onClick={() => act({ t: 'offerReply', id, accept: false })}>
            Отказаться
          </button>
        </>
      }
    >
      <Notice title={`${from.name} предлагает купить${h.deal ? ` долю ${shareOf(h)}%` : ''}`}>{h.title}</Notice>
      <section class="box">
        <h3>{ASSET_INFO[h.kind].one}</h3>
        {h.deal && <SharesBar list={ownerSlices(s, h.deal)} rest="У банка" />}
        <Line title="Цена для вас" value={$(o.price)} strong />
        <Line title="Поток в месяц" value={$(h.flow, true)} tone={h.flow >= 0 ? 'good' : 'bad'} />
        {h.debt > 0 && <Line title={h.deal ? 'Часть долга перейдёт вам' : 'Долг по объекту перейдёт вам'} value={$(h.debt)} />}
        <Line title={h.deal ? 'Стоимость доли' : 'Стоимость объекта'} value={$(h.price)} />
      </section>
    </Screen>
  );
}

function Over({ ctx }: { ctx: Ctx }) {
  const { s, me, host, send } = ctx;
  const place = s.ranking.indexOf(me.id) + 1;
  const winner = s.players.find((p) => p.id === s.winner);
  return (
    <Screen
      actions={
        host ? (
          <button class="btn" onClick={() => send({ m: 'rematch' })}>
            Сыграть ещё
          </button>
        ) : undefined
      }
    >
      <Notice title={winner?.id === me.id ? 'Победа!' : `Ваше место: ${place}`}>{winner && winner.id !== me.id ? `Победитель ${winner.name}, итоги на большом экране.` : 'Итоги и график на большом экране.'}</Notice>
      {me.plateau && winner?.id === me.id && !s.lastRound ? <PeakNotice me={me} /> : <Progress ctx={ctx} f={finance(s, me)} />}
      <section class="box">
        <h3>Ваша партия</h3>
        <Line title="Сделок" value={String(me.stats.deals)} />
        <Line title="Заработано на продажах" value={ctx.$(me.stats.earnedOnSales)} />
        <Line title="Отдано банку процентами" value={ctx.$(me.stats.interestPaid)} />
        <Line title="Потрачено на хотелки" value={ctx.$(me.stats.wantsSpent)} />
        <Line title="Соблазнов отвергнуто" value={String(me.stats.refused)} />
      </section>
    </Screen>
  );
}
