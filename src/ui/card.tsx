import { cardById } from '../shared/cards.ts';
import { ASSET_INFO, PEAKS, PEAK_SPACES, PLATEAU, SPACE_INFO, TICKERS, VALLEY, WEATHER } from '../shared/data.ts';
import { bankRate, creditPayment, downFor, flowFor, temptCost } from '../shared/finance.ts';
import type { AnyCard, CurrencyId, DeckId, MarketEffect, PlateauSpace, Player, PublicState, Tone, ValleySpace } from '../shared/types.ts';
import { money, percent } from './format.ts';
import { AssetView, PlaceView, hasPlace } from './city.tsx';
import { ASSET_ICONS, SPACE_COLORS, SPACE_ICONS, TrendingUp } from './icons.tsx';

export const DECK_LOOK: Record<DeckId, { title: string; color: string }> = {
  small: { title: 'Малая сделка', color: '#1B66B0' },
  big: { title: 'Крупная сделка', color: '#7A3B8F' },
  market: { title: 'Рынок', color: '#14708F' },
  want: { title: 'Хотелка', color: '#C94A06' },
  project: { title: 'Проект', color: '#1B66B0' },
  event: { title: 'Событие', color: '#C94A06' },
};

export interface Fact {
  label: string;
  value: string;
  tone?: Tone;
}

const signed = (n: number, c: CurrencyId) => money(n, c, true);

function effectFacts(e: MarketEffect, c: CurrencyId, s: PublicState): Fact[] {
  const weather = WEATHER[s.weather.now].buyers;
  const mood = weather === 1 ? [] : [{ label: WEATHER[s.weather.now].title, value: `${weather > 1 ? '+' : '−'}${Math.round(Math.abs(weather - 1) * 100)}% к цене`, tone: (weather > 1 ? 'good' : 'bad') as Tone }];
  switch (e.do) {
    case 'buyer':
      return [{ label: 'Ищет', value: ASSET_INFO[e.kind].one }, { label: e.perUnit ? 'Платит за квартиру' : 'Платит', value: money(e.offer, c), tone: 'good' }, ...mood];
    case 'premium':
      return [{ label: 'Ищет', value: ASSET_INFO[e.kind].one }, { label: 'К цене покупки', value: `+${e.pct}%`, tone: 'good' }, ...mood];
    case 'rent':
      return [{ label: 'Кому', value: `За ${ASSET_INFO[e.kind].many}` }, { label: 'Поток в месяц', value: signed(e.add, c), tone: 'good' }];
    case 'repair':
      return [{ label: 'Кому', value: `За ${ASSET_INFO[e.kind].many}` }, { label: 'Ремонт', value: signed(-e.cost, c), tone: 'bad' }];
    case 'split':
      return [{ label: 'Акции', value: `«${TICKERS[e.ticker].name}»` }, { label: 'Дробление', value: `1 : ${e.ratio}`, tone: 'good' }];
    case 'dividend':
      return [{ label: 'Акции', value: `«${TICKERS[e.ticker].name}»` }, { label: 'За каждую акцию', value: signed(e.perShare, c), tone: 'good' }];
    case 'salary':
      return [{ label: 'Зарплата в городе', value: `+${e.pct}%`, tone: 'good' }];
    case 'living':
      return [{ label: 'Расходы на жизнь', value: `+${e.pct}%`, tone: 'bad' }];
    case 'weather':
      return [{ label: 'Погода', value: WEATHER[e.to].title }];
    case 'will':
      return [{ label: 'Воля у всех в городе', value: `+${e.add}`, tone: 'good' }];
  }
}

/** Числа на карточке уже с учётом навыков игрока и погоды. */
export function cardFacts(card: AnyCard, s: PublicState, p: Player): Fact[] {
  const c = s.settings.currency;
  switch (card.type) {
    case 'asset': {
      const down = downFor(s, p, card);
      const flow = flowFor(p, card);
      return [
        { label: 'Цена', value: money(card.price, c) },
        { label: down < card.down ? 'Взнос со скидкой' : card.price === card.down ? 'Оплата сразу' : 'Первый взнос', value: money(down, c) },
        { label: 'Поток в месяц', value: signed(flow, c), tone: flow > 0 ? 'good' : flow < 0 ? 'bad' : 'plain' },
      ];
    }
    case 'stock': {
      const t = TICKERS[card.ticker];
      return [
        { label: `«${t.name}»`, value: money(card.price, c) },
        { label: 'Обычный диапазон', value: `${money(t.low, c).replace(/\D+$/, '')}–${money(t.high, c)}` },
        ...(t.dividend ? [{ label: 'Доход со 100 штук', value: signed(t.dividend * 100, c), tone: 'good' as Tone }] : []),
      ];
    }
    case 'gamble':
      return [
        { label: 'Вложить', value: money(card.cost, c) },
        { label: 'Нужно на кубике', value: `от ${card.need}` },
        { label: 'Вернётся', value: money(card.win, c), tone: 'good' },
      ];
    case 'notice':
    case 'market':
      return effectFacts(card.effect, c, s);
    case 'tempt': {
      const cost = temptCost(p, card.cost);
      return [
        { label: cost < card.cost ? 'Цена со сдержанностью' : 'Цена', value: money(cost, c), tone: 'bad' },
        { label: 'На кредитку', value: `+${money(creditPayment(cost), c)} в месяц` },
      ];
    }
    case 'accident':
      return p.insured
        ? [{ label: 'Ущерб', value: money(card.cost, c) }, { label: 'Страховка', value: 'Покроет всё', tone: 'good' }]
        : [{ label: 'Ущерб', value: money(card.cost, c), tone: 'bad' }];
    case 'choice':
      return card.options.map((o) => ({ label: o.label, value: optionValue(o, c) }));
    case 'project':
      return [
        { label: 'Вложить', value: money(card.cost, c) },
        { label: 'Доход в Сити', value: signed(card.flow, c), tone: 'good' },
        ...(card.need ? [{ label: 'Нужно на кубике', value: `от ${card.need}`, tone: 'bad' as Tone }] : []),
      ];
    case 'event': {
      const income = p.plateau?.income ?? 0;
      return card.options.map((o) => ({ label: o.label, value: eventValue(o, income, c) }));
    }
  }
}

export function optionValue(o: { cash?: number; will?: number; skip?: number; living?: number; salary?: number }, c: CurrencyId): string {
  const parts = [
    o.cash ? signed(o.cash, c) : '',
    o.will ? `${o.will > 0 ? '+' : '−'}${Math.abs(o.will)} воля` : '',
    o.salary ? `зарплата ${signed(o.salary, c)}` : '',
    o.living ? `расходы ${signed(o.living, c)}` : '',
    o.skip ? 'пропуск хода' : '',
  ].filter(Boolean);
  return parts.join(', ') || 'Без изменений';
}

export function eventValue(o: { cashPct?: number; flowPct?: number; dice?: number; skip?: number }, income: number, c: CurrencyId): string {
  const parts = [
    o.cashPct ? signed(Math.round((income * o.cashPct) / 100), c) : '',
    o.flowPct ? `доход ${signed(Math.round((income * o.flowPct) / 10000) * 100, c)}` : '',
    o.dice ? 'выбор кубиков' : '',
    o.skip ? 'пропуск хода' : '',
  ].filter(Boolean);
  return parts.join(', ') || 'Без изменений';
}

export function FactGrid({ facts }: { facts: Fact[] }) {
  return (
    <dl class={`facts facts-${facts.length}`}>
      {facts.map((f) => (
        <div key={f.label} class="fact">
          <dt>{f.label}</dt>
          <dd class={f.tone ?? 'plain'}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Здание на карточке: само имущество, то, что ищет покупатель, или место, где всё происходит. */
function viewOf(card: AnyCard) {
  if (card.type === 'asset') return <AssetView kind={card.kind} />;
  if (card.type === 'market' || card.type === 'notice') return 'kind' in card.effect ? <AssetView kind={card.effect.kind} /> : <PlaceView space="market" />;
  if (card.type === 'stock') return <PlaceView space="market" />;
  if (card.type === 'tempt') return <PlaceView space="want" />;
  if (card.type === 'project') return <AssetView kind="business" />;
  return null;
}

export function CardSheet({ id, deck, s, p }: { id: string; deck: DeckId; s: PublicState; p: Player }) {
  const card = cardById(id);
  const look = DECK_LOOK[deck];
  const Icon = card.type === 'asset' ? ASSET_ICONS[card.kind] : card.type === 'stock' ? TrendingUp : SPACE_ICONS[deck === 'small' || deck === 'big' ? 'deal' : deck];
  const view = viewOf(card);
  return (
    <article class="sheet" style={{ '--deck': look.color }}>
      {view && <div class="sheet-view">{view}</div>}
      <header class="sheet-head">
        <Icon class="sheet-icon" size="1.5em" />
        <span>{look.title}</span>
        {card.type === 'asset' && <span class="sheet-kind">{ASSET_INFO[card.kind].one}</span>}
        {card.type === 'accident' && <span class="sheet-kind">Неприятность</span>}
        {card.type === 'tempt' && <span class="sheet-kind">Соблазн</span>}
      </header>
      <div class="sheet-body">
        <h2>{card.title}</h2>
        <p>{card.text}</p>
      </div>
      <FactGrid facts={cardFacts(card, s, p)} />
    </article>
  );
}

/** Лист клетки без карточки: касса, семья, кризис и так далее. */
export function SpaceSheet({ space, text }: { space: ValleySpace | PlateauSpace; text?: string }) {
  const Icon = SPACE_ICONS[space];
  return (
    <article class="sheet" style={{ '--deck': SPACE_COLORS[space] }}>
      {hasPlace(space) && (
        <div class="sheet-view">
          <PlaceView space={space} />
        </div>
      )}
      <header class="sheet-head">
        <Icon class="sheet-icon" size="1.5em" />
        <span>{SPACE_INFO[space].title}</span>
      </header>
      <div class="sheet-body">
        <p>{text ?? SPACE_INFO[space].text}</p>
      </div>
    </article>
  );
}

export const spaceAt = (p: Player): ValleySpace | PlateauSpace => (p.track === 'valley' ? VALLEY[p.pos] : PLATEAU[p.pos]);
export const peakSpaceOf = (p: Player): number => PEAK_SPACES[PEAKS.findIndex((k) => k.id === p.peakId)];
export const rateText = (s: PublicState, p: Player) => percent(bankRate(s, p));
