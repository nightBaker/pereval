import { useState } from 'preact/hooks';
import { professionById } from '../shared/data.ts';
import { finance } from '../shared/finance.ts';
import { percent } from '../ui/format.ts';
import { Piece } from '../ui/icons.tsx';
import { needsClip, useAwake } from '../ui/wake.ts';
import type { Ctx } from './context.ts';
import { Line, Meter } from './parts.tsx';
import { Choice, SettingsBox } from './settings.tsx';

export function People({ ctx }: { ctx: Ctx }) {
  const { s, me, host, send, text, $, snap } = ctx;
  const [open, setOpen] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [awake, setAwake] = useAwake();
  const playing = s.phase === 'play';
  return (
    <main class="p-main">
      {s.players.map((p) => {
        const f = finance(s, p);
        const shown = open === p.id;
        const online = p.bot || snap.room.online.includes(p.id);
        return (
          <section key={p.id} class={`box player ${p.left ? 'gone' : ''}`}>
            <button class="player-head" aria-expanded={shown} onClick={() => setOpen(shown ? null : p.id)}>
              <Piece color={p.color} />
              <span>
                <b>{p.name}</b>
                <small>
                  {[professionById(p.professionId)?.title, p.id === me.id ? 'это вы' : '', p.left ? 'вышел из игры' : !online ? 'нет связи' : p.auto && !p.bot ? 'автопилот' : p.bot ? 'бот' : ''].filter(Boolean).join(', ')}
                </small>
              </span>
              <b class="player-sum">{p.plateau ? 'Плато' : percent(f.freedom)}</b>
            </button>
            {!p.plateau && <Meter value={f.freedom} open={f.free} />}
            {shown && (
              <>
                <Line title="Деньги" value={$(p.cash)} />
                {p.plateau ? (
                  <>
                    <Line title="Доход плато" value={$(p.plateau.income)} />
                    <Line title="Проектов" value={String(p.plateau.projects.length)} />
                  </>
                ) : (
                  <>
                    <Line title="Зарплата" value={$(f.salary)} />
                    <Line title="Пассивный доход" value={$(f.passive)} />
                    <Line title="Расходы" value={$(f.expenses)} />
                    <Line title="Денежный поток" value={$(f.cashflow, true)} tone={f.cashflow >= 0 ? 'good' : 'bad'} />
                    {p.loan > 0 && <Line title="Кредит банка" value={$(p.loan)} />}
                    {p.holdings.map((h) => (
                      <Line key={h.id} title={h.deal ? `${h.title}, ${h.share}%` : h.title} value={$(h.flow, true)} />
                    ))}
                  </>
                )}
                {playing && host && !p.bot && !p.left && p.id !== me.id && (
                  <div class="btn-row">
                    <button class="btn small second" onClick={() => send({ m: 'auto', id: p.id, on: !p.auto })}>
                      {p.auto ? 'Вернуть управление' : 'Включить автопилот'}
                    </button>
                    <button class="btn small second" onClick={() => (sure === p.id ? send({ m: 'kick', id: p.id }) : setSure(p.id))}>
                      {sure === p.id ? 'Точно убрать?' : 'Убрать из партии'}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        );
      })}

      <section class="box">
        <h3>Что происходило</h3>
        <ul class="history">
          {[...s.log].reverse().slice(0, 25).map((l) => {
            const p = l.p ? s.players.find((x) => x.id === l.p) : null;
            return (
              <li key={l.seq}>
                {p && <b>{p.name} </b>}
                {text(l.text)}
              </li>
            );
          })}
        </ul>
      </section>

      {host && playing && <SettingsBox ctx={ctx} lobby={false} />}
      {host && playing && (
        <section class="box">
          <h3>Начать всё сначала</h3>
          <p class="box-note">Эта партия закончится без победителя, все вернутся к столу.</p>
          <button class="btn small second" onClick={() => (sure === 'rematch' ? send({ m: 'rematch', force: true }) : setSure('rematch'))}>
            {sure === 'rematch' ? 'Точно закончить для всех?' : 'Закончить партию'}
          </button>
        </section>
      )}
      {playing && needsClip() && (
        <section class="box">
          <h3>Этот телефон</h3>
          <Choice
            title="Экран во время игры"
            value={awake ? 1 : 0}
            onPick={(v) => setAwake(v === 1)}
            options={[
              { v: 1, label: 'Не гасить' },
              { v: 0, label: 'Как обычно' },
            ]}
            note="Если на телефоне играет музыка, «Не гасить» может её остановить."
          />
        </section>
      )}
      {playing && !me.left && (
        <section class="box">
          <h3>Нужно отойти?</h3>
          <p class="box-note">Автопилот походит за вас. Вернуться можно в любой момент.</p>
          <div class="btn-row">
            {!me.auto && (
              <button class="btn small second" onClick={() => send({ m: 'auto', id: me.id, on: true })}>
                Включить автопилот
              </button>
            )}
            <button class="btn small second" onClick={() => (sure === me.id ? send({ m: 'leave' }) : setSure(me.id))}>
              {sure === me.id ? 'Точно выйти насовсем?' : 'Выйти из партии'}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
