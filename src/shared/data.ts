import type {
  AssetKind, CurrencyId, DebtId, Peak, PlateauSpace, Profession, SkillId, Ticker, ValleySpace, WeatherDef, WeatherId,
} from './types.ts';

// ─── Поле ────────────────────────────────────────────────────────────────────
// Имена в коде старше названия игры: valley это улицы города, plateau это Сити, peak это вершина башни, slide это блэкаут.

/** Внешний круг: улицы города, 28 клеток, по углам касса. */
export const VALLEY: ValleySpace[] = [
  'pay', 'deal', 'want', 'deal', 'market', 'deal', 'school',
  'pay', 'deal', 'want', 'deal', 'family', 'deal', 'market',
  'pay', 'deal', 'rest', 'deal', 'want', 'deal', 'market',
  'pay', 'deal', 'storm', 'deal', 'school', 'deal', 'want',
];

/** Районы: на каждой стороне доски три улицы одного цвета. Имена для красоты, на правила не влияют. */
export const DISTRICTS = [
  { title: 'Старый рынок', color: '#B4432A', streets: ['Булочная', 'Кофейная', 'Базарная'] },
  { title: 'Набережная', color: '#1B66B0', streets: ['Речная', 'Мостовая', 'Паромная'] },
  { title: 'Мастерские', color: '#7A3B8F', streets: ['Ткацкая', 'Литейная', 'Часовая'] },
  { title: 'Зелёный холм', color: '#2B7A3E', streets: ['Садовая', 'Парковая', 'Сосновая'] },
] as const;

/** Улица клетки «Сделка»: три сделки на каждой стороне из семи клеток. */
export function streetAt(pos: number): { name: string; color: string } | null {
  if (VALLEY[pos] !== 'deal') return null;
  const side = Math.floor(pos / 7);
  const nth = VALLEY.slice(side * 7, pos).filter((x) => x === 'deal').length;
  return { name: DISTRICTS[side].streets[nth], color: DISTRICTS[side].color };
}

/** Внутренний круг: Сити, 24 клетки, у каждой башни своя. */
export const PLATEAU: PlateauSpace[] = [
  'income', 'project', 'peak', 'event', 'peak', 'project',
  'income', 'peak', 'project', 'slide', 'peak', 'project',
  'income', 'peak', 'fund', 'project', 'peak', 'project',
  'income', 'peak', 'audit', 'project', 'peak', 'event',
];

export const SPACE_INFO: Record<ValleySpace | PlateauSpace, { title: string; text: string }> = {
  pay: { title: 'Касса', text: 'Денежный поток за месяц. Начисляется и когда проходите мимо.' },
  deal: { title: 'Сделка', text: 'Выберите колоду: малые сделки или крупные.' },
  want: { title: 'Хотелка', text: 'Соблазны и неприятности. От соблазна спасает воля.' },
  market: { title: 'Рынок', text: 'Новость для всех: покупатели, аренда, ремонт.' },
  school: { title: 'Школа', text: 'Купите навык, он работает до конца партии.' },
  rest: { title: 'Парк', text: '+1 воля. Можно помочь другим и получить выбор кубиков.' },
  family: { title: 'Семья', text: 'Ребёнок: подарок сейчас и расходы каждый месяц.' },
  storm: { title: 'Кризис', text: 'Сокращение на работе. Выручит страховка.' },
  income: { title: 'Доход', text: 'Месячный доход в Сити. Начисляется и когда проходите мимо.' },
  peak: { title: 'Башня', text: 'На вершине своей башни ждёт мечта. Чужая башня приносит событие.' },
  project: { title: 'Проект', text: 'Крупное вложение, которое поднимает доход.' },
  event: { title: 'Событие', text: 'На высоте всё происходит крупнее.' },
  slide: { title: 'Блэкаут', text: 'Потеряйте проект или заплатите аварийной бригаде.' },
  audit: { title: 'Проверка', text: 'Четверть наличных уходит на сборы.' },
  fund: { title: 'Фонд', text: 'Поддержите чужую мечту и бросайте до трёх кубиков.' },
};

// ─── Акции ───────────────────────────────────────────────────────────────────

export const TICKERS: Record<Ticker, { name: string; about: string; low: number; high: number; start: number; dividend: number }> = {
  SOYKA: { name: 'Сойка', about: 'авиакомпания', low: 5, high: 40, start: 20, dividend: 0 },
  GRIB: { name: 'Грибница', about: 'соцсеть', low: 4, high: 36, start: 15, dividend: 0 },
  LUNA: { name: 'Лунный грунт', about: 'космический стартап', low: 1, high: 50, start: 9, dividend: 0 },
  KEDR: { name: 'Кедр', about: 'фонд с дивидендами', low: 8, high: 14, start: 10, dividend: 0.2 },
};
export const TICKER_IDS = Object.keys(TICKERS) as Ticker[];

// ─── Имущество ───────────────────────────────────────────────────────────────

export const ASSET_INFO: Record<AssetKind, { one: string; many: string; group: 'estate' | 'business' }> = {
  garage: { one: 'Гараж', many: 'гаражи', group: 'estate' },
  studio: { one: 'Студия', many: 'студии', group: 'estate' },
  flat: { one: 'Двушка', many: 'двушки', group: 'estate' },
  house: { one: 'Дом', many: 'дома', group: 'estate' },
  land: { one: 'Участок', many: 'участки', group: 'estate' },
  building: { one: 'Доходный дом', many: 'доходные дома', group: 'estate' },
  shop: { one: 'Помещение', many: 'помещения', group: 'estate' },
  kiosk: { one: 'Малое дело', many: 'малые дела', group: 'business' },
  business: { one: 'Бизнес', many: 'бизнесы', group: 'business' },
};

// ─── Навыки ──────────────────────────────────────────────────────────────────

export const SKILLS: Record<SkillId, { title: string; text: string }> = {
  talks: { title: 'Переговоры', text: 'Первый взнос по сделкам меньше на 10%.' },
  analysis: { title: 'Аналитика', text: 'В сделке видите две карточки и берёте одну.' },
  books: { title: 'Бухучёт', text: 'Налоги меньше на 20%.' },
  restraint: { title: 'Сдержанность', text: 'Соблазны обходятся вдвое дешевле.' },
};
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

export const DEBT_TITLES: Record<DebtId | 'loan', string> = {
  home: 'Ипотека',
  study: 'Кредит на учёбу',
  car: 'Автокредит',
  card: 'Кредитка',
  loan: 'Кредит банка',
};

// ─── Погода ──────────────────────────────────────────────────────────────────

export const WEATHER: Record<WeatherId, WeatherDef> = {
  clear: { id: 'clear', title: 'Ясно', text: 'Экономика спокойна, ничего не меняется.', rate: 0.1, buyers: 1, down: 1, living: 1 },
  tailwind: { id: 'tailwind', title: 'Попутный ветер', text: 'Покупатели платят на 10% больше.', rate: 0.1, buyers: 1.1, down: 1, living: 1 },
  fog: { id: 'fog', title: 'Туман', text: 'Покупатели осторожны: платят на 10% меньше.', rate: 0.1, buyers: 0.9, down: 1, living: 1 },
  ice: { id: 'ice', title: 'Гололёд', text: 'Деньги подорожали: ставка банка 13%.', rate: 0.13, buyers: 1, down: 1, living: 1 },
  thaw: { id: 'thaw', title: 'Оттепель', text: 'Деньги подешевели: ставка банка 7%.', rate: 0.07, buyers: 1, down: 1, living: 1 },
  rain: { id: 'rain', title: 'Ливень', text: 'Продавцы торопятся: взнос меньше на 15%.', rate: 0.1, buyers: 1, down: 0.85, living: 1 },
  heat: { id: 'heat', title: 'Жара', text: 'Цены растут: расходы на жизнь больше на 10%.', rate: 0.1, buyers: 1, down: 1, living: 1.1 },
};
export const WEATHER_IDS = Object.keys(WEATHER) as WeatherId[];
/** Через сколько кругов меняется погода. */
export const WEATHER_ROUNDS = 2;

// ─── Башни ─────────────────────────────────────────────────────────────────

export const PEAKS: Peak[] = [
  { id: 'surf', name: 'Прибой', dream: 'Пентхаус с видом на море', text: 'Просыпаться от чаек и никуда не торопиться.' },
  { id: 'sail', name: 'Парус', dream: 'Свой яхт-клуб', text: 'Причал внизу, паруса в окне и кругосветка каждое лето.' },
  { id: 'bell', name: 'Звонок', dream: 'Школа под облаками', text: 'С мастерскими, оранжереей и тёплой столовой.' },
  { id: 'lens', name: 'Линза', dream: 'Своя обсерватория', text: 'Открыть комету и назвать её в честь бабушки.' },
  { id: 'paw', name: 'Лапа', dream: 'Приют для животных', text: 'Сорок собак, двадцать котов и один самоуверенный гусь.' },
  { id: 'vine', name: 'Лоза', dream: 'Сад на крыше', text: 'Первый виноград на подарки, второй уже можно пить.' },
  { id: 'chord', name: 'Аккорд', dream: 'Концертный зал на крыше', text: 'Рассвет под живой оркестр, и слышит весь город.' },
  { id: 'pole', name: 'Полюс', dream: 'Штаб полярных экспедиций', text: 'Собаки, сани, карта во всю стену и чай из термоса.' },
];

/** Номер клетки Сити, где стоит башня с данным номером. */
export const PEAK_SPACES: number[] = PLATEAU.reduce<number[]>((acc, s, i) => (s === 'peak' ? [...acc, i] : acc), []);

// ─── Персонажи ───────────────────────────────────────────────────────────────

export const PROFESSIONS: Profession[] = [
  {
    id: 'courier', title: 'Курьер', salary: 1900, taxes: 260, living: 640, childCost: 90, savings: 1300,
    debts: { home: { principal: 30000, payment: 300 }, study: { principal: 0, payment: 0 }, car: { principal: 3200, payment: 80 }, card: { principal: 1300, payment: 40 } },
    perk: 'shortcut', perkTitle: 'Короткий путь', perkText: 'Остановка точно на «Кассе» приносит ещё половину зарплаты.',
  },
  {
    id: 'medic', title: 'Фельдшер', salary: 2600, taxes: 390, living: 640, childCost: 130, savings: 1200,
    debts: { home: { principal: 44000, payment: 450 }, study: { principal: 4000, payment: 60 }, car: { principal: 3700, payment: 90 }, card: { principal: 2000, payment: 60 } },
    perk: 'immune', perkTitle: 'Под защитой', perkText: 'Страховка действует всегда и бесплатно.',
  },
  {
    id: 'teacher', title: 'Учитель', salary: 2900, taxes: 440, living: 660, childCost: 150, savings: 1600,
    debts: { home: { principal: 48000, payment: 500 }, study: { principal: 5000, payment: 60 }, car: { principal: 4000, payment: 90 }, card: { principal: 2600, payment: 80 } },
    perk: 'scholar', perkTitle: 'Вечный студент', perkText: 'Навыки в школе стоят вдвое дешевле.',
  },
  {
    id: 'electrician', title: 'Электрик', salary: 3200, taxes: 520, living: 730, childCost: 160, savings: 1300,
    debts: { home: { principal: 52000, payment: 550 }, study: { principal: 0, payment: 0 }, car: { principal: 5500, payment: 130 }, card: { principal: 2700, payment: 80 } },
    perk: 'handy', perkTitle: 'Всё своими руками', perkText: 'Поломки и ремонт ничего не стоят.',
  },
  {
    id: 'cook', title: 'Повар', salary: 2400, taxes: 350, living: 660, childCost: 120, savings: 1300,
    debts: { home: { principal: 38000, payment: 400 }, study: { principal: 0, payment: 0 }, car: { principal: 3300, payment: 80 }, card: { principal: 2000, payment: 60 } },
    perk: 'cook', perkTitle: 'Домашняя кухня', perkText: 'Расходы на детей вдвое меньше, «Жара» не действует.',
  },
  {
    id: 'photographer', title: 'Фотограф', salary: 3000, taxes: 450, living: 750, childCost: 150, savings: 1200,
    debts: { home: { principal: 46000, payment: 480 }, study: { principal: 0, payment: 0 }, car: { principal: 4600, payment: 110 }, card: { principal: 3600, payment: 110 } },
    perk: 'freelance', perkTitle: 'Вольный график', perkText: 'После «Кризиса» ходы не пропускаются.',
  },
  {
    id: 'accountant', title: 'Бухгалтер', salary: 3500, taxes: 570, living: 740, childCost: 180, savings: 1500,
    debts: { home: { principal: 54000, payment: 560 }, study: { principal: 4500, payment: 60 }, car: { principal: 5000, payment: 120 }, card: { principal: 2600, payment: 80 } },
    perk: 'skill', perkTitle: 'Знает вычеты', perkText: 'Навык «Бухучёт» есть с самого начала.', startSkill: 'books',
  },
  {
    id: 'realtor', title: 'Риелтор', salary: 3700, taxes: 640, living: 790, childCost: 190, savings: 1200,
    debts: { home: { principal: 57000, payment: 600 }, study: { principal: 0, payment: 0 }, car: { principal: 7000, payment: 170 }, card: { principal: 4000, payment: 120 } },
    perk: 'network', perkTitle: 'Свои люди', perkText: 'Покупатели платят за недвижимость на 10% больше.',
  },
  {
    id: 'engineer', title: 'Инженер', salary: 4600, taxes: 760, living: 880, childCost: 220, savings: 1400,
    debts: { home: { principal: 63000, payment: 670 }, study: { principal: 7000, payment: 90 }, car: { principal: 7500, payment: 180 }, card: { principal: 3700, payment: 110 } },
    perk: 'engineer', perkTitle: 'Хозяйский глаз', perkText: 'Малые дела и бизнесы приносят на 20% больше.',
  },
  {
    id: 'developer', title: 'Программист', salary: 5100, taxes: 920, living: 960, childCost: 260, savings: 1400,
    debts: { home: { principal: 74000, payment: 790 }, study: { principal: 4500, payment: 60 }, car: { principal: 8000, payment: 190 }, card: { principal: 4000, payment: 120 } },
    perk: 'skill', perkTitle: 'Считает быстро', perkText: 'Навык «Аналитика» есть с самого начала.', startSkill: 'analysis',
  },
  {
    id: 'lawyer', title: 'Юрист', salary: 6000, taxes: 1120, living: 1040, childCost: 300, savings: 1500,
    debts: { home: { principal: 88000, payment: 930 }, study: { principal: 13000, payment: 160 }, car: { principal: 9000, payment: 210 }, card: { principal: 4700, payment: 140 } },
    perk: 'skill', perkTitle: 'Читает мелкий шрифт', perkText: 'Навык «Переговоры» есть с самого начала.', startSkill: 'talks',
  },
  {
    id: 'dentist', title: 'Стоматолог', salary: 7000, taxes: 1350, living: 1100, childCost: 340, savings: 1600,
    debts: { home: { principal: 97000, payment: 1030 }, study: { principal: 16000, payment: 190 }, car: { principal: 10000, payment: 240 }, card: { principal: 5300, payment: 160 } },
    perk: 'trusted', perkTitle: 'Доверие банка', perkText: 'Ставка по кредиту банка ниже на 3 пункта.',
  },
];

export const professionById = (id: string | null) => PROFESSIONS.find((p) => p.id === id) ?? null;
export const peakById = (id: string) => PEAKS.find((p) => p.id === id) ?? PEAKS[0];

// ─── Цвета игроков ───────────────────────────────────────────────────────────

/** Цвет и фишка неразделимы: игрока узнают и по тому, и по другому. */
export const PLAYER_COLORS = [
  { id: 'orange', title: 'Оранжевая кружка', piece: 'mug', hex: '#E8590C', ink: '#FFFFFF' },
  { id: 'blue', title: 'Синий парусник', piece: 'boat', hex: '#1467C8', ink: '#FFFFFF' },
  { id: 'green', title: 'Зелёная ёлка', piece: 'pine', hex: '#12804A', ink: '#FFFFFF' },
  { id: 'yellow', title: 'Жёлтая лампочка', piece: 'bulb', hex: '#E9AA00', ink: '#1B2430' },
  { id: 'violet', title: 'Фиолетовый трамвай', piece: 'tram', hex: '#6B3FC4', ink: '#FFFFFF' },
  { id: 'red', title: 'Красная ракета', piece: 'rocket', hex: '#C8193C', ink: '#FFFFFF' },
  { id: 'cyan', title: 'Бирюзовый зонт', piece: 'umbrella', hex: '#0FA3A8', ink: '#FFFFFF' },
  { id: 'black', title: 'Чёрный ключ', piece: 'key', hex: '#1B2430', ink: '#FFFFFF' },
] as const;

export const MAX_PLAYERS = 8;
export const MAX_WILL = 3;
export const MAX_CHILDREN = 3;

/** Доход в Сити при свободе ровно 100%. Больше запас свободы, больше доход. */
export const PLATEAU_BASE_INCOME = 40_000;
/** Запас свободы больше этого множителя уже не учитывается. */
export const PLATEAU_MAX_RATIO = 2;
/** Сколько стоит покорить вершину. Цена у всех одинаковая. */
export const PEAK_COST = 400_000;

export const CHILD_GIFT = 400;
/** Шаг кредита банка. */
export const LOAN_STEP = 500;
/** Ходов с выбором кубиков после помощи другим. */
export const DONATION_TURNS = 3;

// ─── Валюта: влияет только на отображение ────────────────────────────────────

export const CURRENCIES: Record<CurrencyId, { sign: string; factor: number; title: string }> = {
  usd: { sign: '$', factor: 1, title: 'Доллары' },
  eur: { sign: '€', factor: 1, title: 'Евро' },
  rub: { sign: '₽', factor: 50, title: 'Рубли' },
  kzt: { sign: '₸', factor: 200, title: 'Тенге' },
};
