import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Minus, Plus } from '../ui/icons.tsx';

/** Выбор числа: крупные кнопки, быстрые значения и ручной ввод. */
export function Stepper(props: { value: number; min: number; max: number; step: number; onChange: (n: number) => void; format?: (n: number) => string; presets?: { label: string; value: number }[]; label: string }) {
  const { value, min, max, step, onChange, presets } = props;
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <div class="stepper">
      <div class="stepper-row">
        <button type="button" aria-label="Меньше" disabled={value <= min} onClick={() => onChange(clamp(value % step ? Math.floor(value / step) * step : value - step))}>
          <Minus size={24} />
        </button>
        {props.format ? (
          <output aria-label={props.label}>{props.format(value)}</output>
        ) : (
          <input
            aria-label={props.label}
            inputMode="numeric"
            value={typing ?? String(value)}
            onFocus={(e) => e.currentTarget.select()}
            onInput={(e) => {
              const raw = e.currentTarget.value.replace(/\D/g, '');
              setTyping(raw);
              if (raw) onChange(clamp(Number(raw)));
            }}
            onBlur={() => setTyping(null)}
          />
        )}
        <button type="button" aria-label="Больше" disabled={value >= max} onClick={() => onChange(clamp(value % step ? Math.ceil(value / step) * step : value + step))}>
          <Plus size={24} />
        </button>
      </div>
      {presets && presets.length > 0 && (
        <div class="stepper-presets">
          {presets.map((p) => (
            <button key={p.label} type="button" class={value === p.value ? 'on' : ''} onClick={() => onChange(clamp(p.value))}>
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Line({ title, value, tone, note, strong }: { title: ComponentChildren; value?: ComponentChildren; tone?: 'good' | 'bad'; note?: ComponentChildren; strong?: boolean }) {
  return (
    <div class={`line ${strong ? 'strong' : ''}`}>
      <span>
        {title}
        {note && <small>{note}</small>}
      </span>
      {value !== undefined && <b class={tone}>{value}</b>}
    </div>
  );
}

/** Было и станет: главная подсказка перед любой сделкой. */
export function Change({ title, from, to, good }: { title: string; from: string; to: string; good: boolean | null }) {
  return (
    <div class="change">
      <span>{title}</span>
      <b>
        {from} <i>→</i> <em class={good === null ? '' : good ? 'good' : 'bad'}>{to}</em>
      </b>
    </div>
  );
}

export function Meter({ value, open }: { value: number; open?: boolean }) {
  return (
    <div class={`meter ${open ? 'open' : ''}`}>
      <i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function WillPips({ will, max }: { will: number; max: number }) {
  return (
    <span class="will" aria-label={`Воля: ${will} из ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} class={i < will ? 'on' : ''} />
      ))}
    </span>
  );
}
