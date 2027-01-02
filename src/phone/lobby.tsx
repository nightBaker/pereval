import { useState } from 'preact/hooks';
import { MAX_PLAYERS, PEAKS, PLAYER_COLORS, PROFESSIONS, professionById } from '../shared/data.ts';
import { showCode } from '../net/secret.ts';
import { finance } from '../shared/finance.ts';
import { Bot, PROFESSION_ICONS, Piece, X } from '../ui/icons.tsx';
import { Crown } from '../ui/towers.tsx';
import type { Ctx } from './context.ts';
import { Rules } from './rules.tsx';
import { SettingsBox } from './settings.tsx';

export function PhoneLobby({ ctx }: { ctx: Ctx }) {
  const { s, me, host, send, $ } = ctx;
  const [name, setName] = useState(me.name);
  const [help, setHelp] = useState(false);
  const color = PLAYER_COLORS[me.color];
  const taken = (pick: (p: (typeof s.players)[number]) => unknown, v: unknown) => s.players.find((p) => p.id !== me.id && pick(p) === v);
  const hostName = s.players.find((p) => p.id === s.hostId)?.name;
  const enough = s.players.length >= 2;

  return (
    <>
      <header class="p-head" style={{ '--pc': color.hex }}>
        <Piece color={me.color} />
        <div class="p-head-main">
          <span class="p-name">{me.name}</span>
          <span class="p-free">Партия {showCode(s.code)}</span>
        </div>
      </header>
      <main class="p-main">
        <section class="box">
          <h3>Имя и фишка</h3>
          <form
            class="inline"
            onSubmit={(e) => {
              e.preventDefault();
              send({ m: 'profile', patch: { name } });
            }}
          >
            <input aria-label="Имя" value={name} maxLength={14} onInput={(e) => setName(e.currentTarget.value)} />
            {name.trim() !== me.name && <button class="btn small">Сохранить</button>}
          </form>
          <div class="colors">
            {PLAYER_COLORS.map((c, i) => (
              <button key={c.id} aria-label={c.title} aria-pressed={i === me.color} class={i === me.color ? 'on' : ''} disabled={!!taken((p) => p.color, i)} onClick={() => send({ m: 'profile', patch: { color: i } })}>
                <Piece color={i} />
              </button>
            ))}
          </div>
        </section>

        <section class="box">
          <h3>
            Игроки, {s.players.length} из {MAX_PLAYERS}
          </h3>
          {s.players.map((p) => (
            <div key={p.id} class="person">
              <Piece color={p.color} />
              <span>
                {p.name}
                <small>{[p.bot ? 'бот' : '', p.id === s.hostId ? 'ведущий' : '', professionById(p.professionId)?.title.toLowerCase() ?? ''].filter(Boolean).join(', ')}</small>
              </span>
              {host && p.id !== me.id && (
                <button class="icon-btn" aria-label={`Убрать: ${p.name}`} onClick={() => send({ m: 'kick', id: p.id })}>
                  <X size={22} />
                </button>
              )}
            </div>
          ))}
          {host && s.players.length < MAX_PLAYERS && (
            <button class="btn small second" onClick={() => send({ m: 'bot', add: true })}>
              <Bot size={22} /> Добавить бота
            </button>
          )}
        </section>

        {host && <SettingsBox ctx={ctx} lobby />}
        {s.settings.professions === 'choice' && (
          <section class="box">
            <h3>Кем вы работаете</h3>
            <div class="options">
              {PROFESSIONS.map((d) => {
                const Icon = PROFESSION_ICONS[d.id];
                const who = taken((p) => p.professionId, d.id);
                const flow = finance({ weather: { now: 'clear' } }, { ...me, professionId: d.id, salary: d.salary, taxes: d.taxes, living: d.living, childCost: d.childCost, debts: d.debts, skills: d.startSkill ? [d.startSkill] : [] });
                return (
                  <button key={d.id} class={me.professionId === d.id ? 'on' : ''} disabled={!!who} onClick={() => send({ m: 'profile', patch: { professionId: me.professionId === d.id ? null : d.id } })}>
                    <Icon size={28} />
                    <span>
                      <b>{d.title}</b>
                      <small>{who ? `Выбрал игрок ${who.name}` : `Зарплата ${$(d.salary)}, расходы ${$(flow.expenses)}`}</small>
                      <small>
                        {d.perkTitle}: {d.perkText}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
            {!me.professionId && <p class="box-note">Если не выберете, игра раздаст случайного.</p>}
          </section>
        )}

        {s.settings.mode === 'full' && (
          <section class="box">
            <h3>Ваша башня</h3>
            <p class="box-note">На вершине каждой башни чья-то мечта. Цена у всех одинаковая, выбирайте по душе.</p>
            <div class="options">
              {PEAKS.map((k) => {
                const who = taken((p) => p.peakId, k.id);
                return (
                  <button key={k.id} class={me.peakId === k.id ? 'on' : ''} disabled={!!who} onClick={() => send({ m: 'profile', patch: { peakId: k.id } })}>
                    <Crown peak={k.id} />
                    <span>
                      <b>{k.dream}</b>
                      <small>{who ? `Занята: ${who.name}` : `Башня «${k.name}». ${k.text}`}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section class="box">
          <button class="btn small second" onClick={() => setHelp(!help)}>
            {help ? 'Скрыть правила' : 'Как играть'}
          </button>
        </section>
        {help && <Rules mode={s.settings.mode} $={$} />}
        <button class="text-btn" onClick={() => send({ m: 'leave' })}>
          Выйти из партии
        </button>
      </main>
      <div class="p-actions">
        {host ? (
          <button class="btn" disabled={!enough} onClick={() => send({ m: 'start' })}>
            {enough ? 'Начать партию' : 'Нужен ещё игрок или бот'}
          </button>
        ) : (
          <p class="why">Всё готово. Партию начнёт {hostName ?? 'ведущий'}.</p>
        )}
      </div>
    </>
  );
}
