import { CURRENCIES } from '../shared/data.ts';
import type { CurrencyId, Settings } from '../shared/types.ts';
import type { Ctx } from './context.ts';

export function Choice<T extends string | number>({ title, note, value, options, onPick }: { title: string; note?: string; value: T; options: { v: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div class="setting">
      <span>{title}</span>
      <div class="segment">
        {options.map((o) => (
          <button key={String(o.v)} class={o.v === value ? 'on' : ''} aria-pressed={o.v === value} onClick={() => onPick(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
      {note && <small>{note}</small>}
    </div>
  );
}

const TIMER_NOTE = 'Когда время выходит, решение принимает автопилот.';

export function SettingsBox({ ctx, lobby }: { ctx: Ctx; lobby: boolean }) {
  const v = ctx.s.settings;
  const set = (patch: Partial<Settings>) => ctx.send({ m: 'settings', patch });
  return (
    <section class="box">
      <h3>Настройки партии</h3>
      {lobby && (
        <Choice
          title="Цель"
          value={v.mode}
          onPick={(mode) => set({ mode })}
          options={[
            { v: 'short', label: 'До Сити' },
            { v: 'full', label: 'До вершины' },
          ]}
          note={v.mode === 'short' ? 'Побеждает первый, чей пассивный доход покрыл расходы. Около часа вчетвером.' : 'Подняться в Сити и достигнуть вершины своей башни. Полтора-два часа вчетвером.'}
        />
      )}
      {lobby && (
        <Choice
          title="Персонажи"
          value={v.professions}
          onPick={(professions) => set({ professions })}
          options={[
            { v: 'random', label: 'Случайные' },
            { v: 'choice', label: 'На выбор' },
          ]}
        />
      )}
      {lobby && (
        <Choice
          title="Длительность"
          value={v.limit}
          onPick={(limit) => set({ limit })}
          options={[
            { v: 0, label: 'Без предела' },
            { v: 45, label: '45 мин' },
            { v: 60, label: '60' },
            { v: 90, label: '90' },
            { v: 120, label: '120' },
          ]}
          note={v.limit ? 'Потом круг доигрывается, побеждает тот, кто ближе к цели.' : undefined}
        />
      )}
      <Choice
        title="Время на решение"
        value={v.timer}
        onPick={(timer) => set({ timer })}
        options={[
          { v: 0, label: 'Не спешим' },
          { v: 150, label: '2,5 мин' },
          { v: 90, label: '90 с' },
          { v: 45, label: '45 с' },
        ]}
        note={v.timer ? TIMER_NOTE : undefined}
      />
      <Choice<CurrencyId>
        title="Валюта"
        value={v.currency}
        onPick={(currency) => set({ currency })}
        options={(Object.keys(CURRENCIES) as CurrencyId[]).map((id) => ({ v: id, label: CURRENCIES[id].sign }))}
      />
    </section>
  );
}
