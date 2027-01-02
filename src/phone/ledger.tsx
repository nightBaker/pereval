import { useState } from 'preact/hooks';
import { DEBT_TITLES, LOAN_STEP } from '../shared/data.ts';
import { bankRate, finance, hasPerk, insuranceFee, maxLoan } from '../shared/finance.ts';
import type { DebtId } from '../shared/types.ts';
import { rateText } from '../ui/card.tsx';
import { percent } from '../ui/format.ts';
import type { Ctx } from './context.ts';
import { Line, Meter, Stepper } from './parts.tsx';

const DEBTS: DebtId[] = ['card', 'car', 'study', 'home'];

export function Ledger({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const f = finance(s, me);
  const playing = s.phase === 'play' && !me.left;

  if (me.plateau) {
    return (
      <main class="p-main">
        <section class="box">
          <h3>В Сити</h3>
          <Line title="Доход в месяц" value={$(me.plateau.income)} tone="good" strong />
          <Line title="При подъёме в Сити" value={$(me.plateau.base)} />
          <Line title="Добавили проекты и события" value={$(me.plateau.income - me.plateau.base, true)} />
          <Line title="Деньги" value={$(me.cash)} />
        </section>
        <p class="tip">Долгов и ежемесячных расходов в Сити нет. Осталось накопить и дойти до своей башни.</p>
        {playing && <Transfer ctx={ctx} />}
      </main>
    );
  }

  return (
    <main class="p-main">
      <section class="box">
        <h3>Свобода {percent(f.freedom)}</h3>
        <Meter value={f.freedom} open={f.free} />
        <p class="box-note">{f.free ? 'Пассивный доход покрывает расходы. Подняться в Сити можно в свой ход.' : `До Сити не хватает ${$(Math.max(0, f.expenses - f.passive))} пассивного дохода в месяц.`}</p>
      </section>

      <section class="box">
        <h3>Доходы в месяц</h3>
        <Line title="Зарплата" value={$(f.salary)} />
        {f.estate !== 0 && <Line title="Недвижимость" value={$(f.estate)} />}
        {f.business !== 0 && <Line title="Бизнес" value={$(f.business)} />}
        {f.dividends !== 0 && <Line title="Дивиденды" value={$(f.dividends)} />}
        <Line title="Всего" value={$(f.income)} strong />
      </section>

      <section class="box">
        <h3>Расходы в месяц</h3>
        {f.lines.map((l) => (
          <Line key={l.id} title={l.title} value={$(l.amount)} note={l.id === 'loan' ? `Ставка ${rateText(s, me)}` : l.id === 'children' ? `Детей: ${me.children}` : undefined} />
        ))}
        <Line title="Всего" value={$(f.expenses)} strong />
      </section>

      <section class="box accent">
        <Line title="Денежный поток" value={$(f.cashflow, true)} tone={f.cashflow >= 0 ? 'good' : 'bad'} strong note="Столько приносит каждая касса" />
      </section>

      {playing && <Bank ctx={ctx} />}

      <section class="box">
        <h3>Долги</h3>
        {DEBTS.filter((d) => me.debts[d].principal > 0).map((d) => {
          const debt = me.debts[d];
          const can = playing && me.cash >= debt.principal;
          return (
            <div key={d} class="debt">
              <Line title={DEBT_TITLES[d]} value={$(debt.principal)} note={`Платёж ${$(debt.payment)} в месяц`} />
              {can && (
                <button class="btn small second" onClick={() => act({ t: 'repay', debt: d, amount: debt.principal })}>
                  Закрыть целиком
                </button>
              )}
            </div>
          );
        })}
        {DEBTS.every((d) => !me.debts[d].principal) && <p class="box-note">Личных долгов не осталось.</p>}
      </section>

      {playing && !hasPerk(me, 'immune') && (
        <section class="box">
          <h3>Страховка</h3>
          <p class="box-note">Оплачивает неприятности. При сокращении вы теряете один ход вместо двух и не платите расходы. Стоит {$(insuranceFee(me))} в месяц.</p>
          <button class="btn small second" disabled={!me.insured && me.cash < insuranceFee(me)} onClick={() => act({ t: 'insure', on: !me.insured })}>
            {me.insured ? 'Отказаться от страховки' : `Оформить за ${$(insuranceFee(me))}`}
          </button>
        </section>
      )}
      {playing && <Transfer ctx={ctx} />}

      <section class="box">
        <h3>Баланс</h3>
        <Line title="Имущество и деньги" value={$(f.assets)} />
        <Line title="Обязательства" value={$(f.liabilities)} />
      </section>
    </main>
  );
}

function Bank({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const limit = maxLoan(s, me);
  const [take, setTake] = useState(1000);
  const [back, setBack] = useState(1000);
  const sum = Math.min(take, limit);
  const most = Math.max(0, Math.min(me.loan, me.cash));
  const pay = Math.min(back, most);
  return (
    <section class="box">
      <h3>Банк, ставка {rateText(s, me)} в месяц</h3>
      {limit >= LOAN_STEP ? (
        <>
          <Stepper label="Сумма кредита" value={sum} min={LOAN_STEP} max={limit} step={LOAN_STEP} onChange={setTake} format={(n) => $(n)} />
          <p class="box-note">
            Платёж {$(Math.round(sum * bankRate(s, me)))} в месяц, пока не погасите. Доступно {$(limit)}.
          </p>
          <button class="btn small" onClick={() => act({ t: 'loan', amount: sum })}>
            Взять {$(sum)}
          </button>
        </>
      ) : (
        <p class="box-note">Новый кредит банк не даст: платёж съест весь денежный поток.</p>
      )}
      {me.loan > 0 && (
        <div class="debt">
          <Line title="Вы должны банку" value={$(me.loan)} strong />
          {most > 0 && (
            <>
              <Stepper label="Сумма погашения" value={pay} min={Math.min(100, most)} max={most} step={500} onChange={setBack} format={(n) => $(n)} presets={[{ label: 'Всё, что можно', value: most }]} />
              <button class="btn small second" onClick={() => act({ t: 'repay', debt: 'loan', amount: pay })}>
                Погасить {$(pay)}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Transfer({ ctx }: { ctx: Ctx }) {
  const { s, me, act, $ } = ctx;
  const others = s.players.filter((p) => p.id !== me.id && !p.left && p.track === me.track);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState(100);
  if (others.length === 0 || me.cash <= 0) return null;
  const step = me.plateau ? 5000 : 100;
  const sum = Math.min(amount, me.cash);
  return (
    <section class="box">
      <h3>Перевод игроку</h3>
      {!open ? (
        <button class="btn small second" onClick={() => setOpen(true)}>
          Перевести деньги
        </button>
      ) : (
        <>
          <div class="chips">
            {others.map((p) => (
              <button key={p.id} class={to === p.id ? 'on' : ''} onClick={() => setTo(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
          <Stepper label="Сумма перевода" value={sum} min={Math.min(step, me.cash)} max={me.cash} step={step} onChange={setAmount} format={(n) => $(n)} />
          <button
            class="btn small"
            disabled={!to}
            onClick={() => {
              act({ t: 'give', to, amount: sum });
              setOpen(false);
            }}
          >
            {to ? `Перевести ${$(sum)}` : 'Выберите игрока'}
          </button>
        </>
      )}
    </section>
  );
}
