import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { cardById } from '../shared/cards.ts';
import { ASSET_INFO, LOAN_STEP, MAX_WILL, PEAK_COST, SKILLS, SKILL_IDS, TICKERS, TICKER_IDS, peakById } from '../shared/data.ts';
import { canChoose, diceOptions, waitingFor } from '../shared/engine.ts';
import {
  buyerPrice, creditPayment, donationFor, downFor, dumpPrice, dumpStockPrice, finance, flowFor, maxLoan, plateauIncome, rescueValue, skillPrice, temptCost,
} from '../shared/finance.ts';
import type { AssetCard, GambleCard, Player, ProjectCard, StockCard } from '../shared/types.ts';
import { CardSheet, DECK_LOOK, SpaceSheet, eventValue, optionValue, peakSpaceOf, rateText, spaceAt } from '../ui/card.tsx';
import { Die } from '../ui/dice.tsx';
import { percent, plural } from '../ui/format.ts';
import { Piece } from '../ui/icons.tsx';
import type { DiceShow } from '../ui/playback.ts';
import type { Ctx } from './context.ts';
import { Change, Line, Meter, Stepper, WillPips } from './parts.tsx';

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
  const { me, $ } = ctx;
  if (me.plateau) {
    const need = Math.max(0, PEAK_COST - me.cash);
    return (
      <section class="box">
        <h3>Вершина «{peakById(me.peakId).name}»</h3>
        <Meter value={me.cash / PEAK_COST} />
        <Line title="Цена вершины" value={$(PEAK_COST)} />
        <Line title={need ? 'Осталось накопить' : 'Денег хватает'} value={need ? $(need) : 'Идите к вершине'} tone={need ? undefined : 'good'} />
        <Line title="До вершины клеток" value={String((peakSpaceOf(me) - me.pos + 24) % 24 || 24)} />
      </section>
    );
  }
  return (
    <section class="box">
      <h3>Путь к перевалу</h3>
      <Meter value={f.freedom} open={f.free} />
      <Line title="Пассивный доход" value={$(f.passive)} />
      <Line title="Расходы" value={$(f.expenses)} />
      <Line title="Воля" value={<WillPips will={me.will} max={MAX_WILL} />} />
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
              Пройти перевал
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
      <h3>Перевал открыт</h3>
      {short ? (
        <p>Пассивный доход покрыл расходы. Пройдите перевал, и победа ваша.</p>
      ) : (
        <>
          <p>Имущество и долги останутся в долине, на плато вас ждут другие суммы. Чем больше запас свободы, тем выше доход: максимум при 200%.</p>
          <Line title="Ваша свобода" value={percent(f.freedom)} />
          <Line title="Доход плато" value={income} tone="good" />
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
              Пройти перевал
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
  const [min, setMin] = useState(100);
  const down = downFor(s, me, card);
  const flow = flowFor(me, card);
  const loan = loanFor(me, down);
  const allowed = loan <= maxLoan(s, me);
  const now = finance(s, me);
  const then = finance(s, {
    ...me, cash: me.cash + loan - down, loan: me.loan + loan,
    holdings: [...me.holdings, { id: 'x', cardId: card.id, kind: card.kind, title: card.title, price: card.price, down, debt: card.price - card.down, flow, units: card.units ?? 1 }],
  });
  const rivals = s.players.filter((p) => p.id !== me.id && !p.left && p.track === 'valley' && p.cash > 0);
  const canAuction = t.player === me.id && t.actor === me.id && !t.auctioned && rivals.length > 0;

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
              Купить за {$(down)}
            </button>
          ) : allowed ? (
            <button class="btn" onClick={() => act({ t: 'loan', amount: loan }, { t: 'buy' })}>
              Взять кредит {$(loan)} и купить
            </button>
          ) : (
            <p class="why">Не хватает {$(down - me.cash)}, и банк столько не даст.</p>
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
      <CardSheet id={card.id} deck={t.card!.deck} s={s} p={me} />
      {(loan === 0 || allowed) && (
        <section class="box">
          <h3>Если купить</h3>
          {loan > 0 && <Line title={`Кредит ${$(loan)}`} value={`${$(-(then.expenses - now.expenses))} в месяц`} tone="bad" />}
          <Change title="Денежный поток" from={$(now.cashflow)} to={$(then.cashflow)} good={then.cashflow === now.cashflow ? null : then.cashflow > now.cashflow} />
          <Change title="Свобода" from={percent(now.freedom)} to={percent(then.freedom)} good={then.freedom === now.freedom ? null : then.freedom > now.freedom} />
          <Line title="Останется денег" value={$(me.cash + loan - down)} />
          {flow > 0 && <Line title="Взнос вернётся" value={`за ${Math.ceil(down / flow)} мес.`} />}
        </section>
      )}
      {card.kind === 'land' && <p class="tip">Участок не приносит дохода. Его покупают, чтобы дождаться покупателя с большой надбавкой.</p>}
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
  return (
    <Screen
      actions={
        <button class="btn second" onClick={() => act({ t: 'done' })}>
          Больше ничего не продаю
        </button>
      }
    >
      <CardSheet id={card.id} deck={s.turn.card!.deck} s={s} p={me} />
      {list.map(({ h, price, net }) => {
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
            <span>{me.will < 1 ? 'Воля закончилась. Её восстанавливает привал' : `Минус одна воля, останется ${me.will - 1}`}</span>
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

// ─── Школа, привал, фонд ─────────────────────────────────────────────────────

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

// ─── Плато ───────────────────────────────────────────────────────────────────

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
        <Change title="Доход плато" from={$(me.plateau!.income)} to={$(me.plateau!.income + card.flow)} good />
        <Line title="Останется денег" value={$(me.cash - card.cost)} tone={enough ? undefined : 'bad'} />
      </section>
    </Screen>
  );
}

function Peak({ ctx }: { ctx: Ctx }) {
  const { me, act, $ } = ctx;
  const peak = peakById(me.peakId);
  return (
    <Screen
      actions={
        <button class="btn huge" onClick={() => act({ t: 'claim' })}>
          Покорить вершину
        </button>
      }
    >
      <div class="notice peak-notice">
        <h2>{peak.name}</h2>
        <p>
          <b>{peak.dream}.</b> {peak.text}
        </p>
        <p>Вы дошли, и {$(PEAK_COST)} у вас есть.</p>
      </div>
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
            <b>Заплатить спасателям</b>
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
          <h3>{h.title}</h3>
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
      <Notice title={`${from.name} предлагает купить`}>{h.title}</Notice>
      <section class="box">
        <h3>{ASSET_INFO[h.kind].one}</h3>
        <Line title="Цена для вас" value={$(o.price)} strong />
        <Line title="Поток в месяц" value={$(h.flow, true)} tone={h.flow >= 0 ? 'good' : 'bad'} />
        {h.debt > 0 && <Line title="Долг по объекту перейдёт вам" value={$(h.debt)} />}
        <Line title="Стоимость объекта" value={$(h.price)} />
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
      <Progress ctx={ctx} f={finance(s, me)} />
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
