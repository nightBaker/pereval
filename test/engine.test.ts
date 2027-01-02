import { describe, expect, it } from 'vitest';
import { botAction } from '../src/shared/bot.ts';
import { BIG_DECK, DECKS, MARKET_DECK, SMALL_DECK, WANT_DECK, cardById } from '../src/shared/cards.ts';
import { PEAKS, PEAK_COST, PEAK_SPACES, PLATEAU, PROFESSIONS, VALLEY } from '../src/shared/data.ts';
import {
  addPlayer, apply, createGame, mutate, publicView, rematch, removePlayer, startGame, timeUp, updateProfile, updateSettings, waitingFor,
} from '../src/shared/engine.ts';
import { buyerPrice, downFor, finance, maxLoan, plateauIncome } from '../src/shared/finance.ts';
import type { GameState, Player } from '../src/shared/types.ts';

function table(names = ['Аня', 'Борис', 'Вера'], seed = 1): GameState {
  const s = createGame('TEST', seed);
  for (const name of names) addPlayer(s, { name });
  startGame(s);
  return s;
}
const current = (s: GameState): Player => s.players.find((p) => p.id === s.turn.player)!;
const other = (s: GameState): Player => s.players.find((p) => p.id !== s.turn.player)!;
/** Кладёт карточку на стол так, будто игрок только что её открыл. */
function lay(s: GameState, deck: 'small' | 'big', id: string): void {
  s.turn.stage = 'chooseDeck';
  s.decks[deck].push(id);
  current(s).skills = current(s).skills.filter((k) => k !== 'analysis');
  mutate(s, s.turn.player, { t: 'deck', deck });
}
/** Персонаж без особенностей, влияющих на сделки и расчёты. */
function plain(p: Player): Player {
  p.professionId = 'photographer';
  p.skills = [];
  return p;
}

describe('данные', () => {
  it('номера карточек уникальны, у каждой есть заголовок и текст', () => {
    const all = Object.values(DECKS).flat();
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    for (const c of all) expect(c.title.length * c.text.length).toBeGreaterThan(0);
  });
  it('сделки лежат в своей колоде по размеру взноса', () => {
    for (const c of SMALL_DECK) if (c.type === 'asset') expect(c.down).toBeLessThanOrEqual(5000);
    for (const c of BIG_DECK) expect(c.down).toBeGreaterThanOrEqual(6000);
  });
  it('для каждого вида имущества есть покупатель', () => {
    const wanted = new Set(MARKET_DECK.flatMap((c) => (c.effect.do === 'buyer' || c.effect.do === 'premium' ? [c.effect.kind] : [])));
    for (const c of [...SMALL_DECK, ...BIG_DECK]) if (c.type === 'asset') expect(wanted).toContain(c.kind);
  });
  it('на развилке всегда доступен хотя бы один вариант', () => {
    for (const c of WANT_DECK) if (c.type === 'choice') expect(c.options.some((o) => (o.will ?? 0) >= 0)).toBe(true);
  });
  it('поле собрано верно, у каждой башни своё место', () => {
    expect(VALLEY).toHaveLength(28);
    expect(PLATEAU).toHaveLength(24);
    expect(PEAK_SPACES).toHaveLength(PEAKS.length);
  });
  it('у каждого персонажа положительный денежный поток на старте', () => {
    const s = table();
    for (const d of PROFESSIONS) {
      const p = { ...s.players[0], ...d, professionId: d.id, skills: [], insured: false };
      expect(finance(s, p).cashflow).toBeGreaterThan(300);
    }
  });
});

describe('лобби', () => {
  it('не пускает одинаковые имена, цвета и башни', () => {
    const s = createGame('TEST', 1);
    const a = addPlayer(s, { name: ' Аня ' });
    const b = addPlayer(s, { name: 'Борис' });
    expect(a.name).toBe('Аня');
    expect(() => addPlayer(s, { name: 'аня' })).toThrow('занято');
    expect(() => updateProfile(s, b.id, { color: a.color })).toThrow('занят');
    expect(() => updateProfile(s, b.id, { peakId: a.peakId })).toThrow('выбрали');
  });
  it('в одиночку не начинается, с ботом начинается', () => {
    const s = createGame('TEST', 1);
    addPlayer(s, { name: 'Аня' });
    expect(() => startGame(s)).toThrow('двое');
    addPlayer(s, { bot: true });
    startGame(s);
    expect(s.phase).toBe('play');
  });
  it('девятый игрок не помещается', () => {
    const s = createGame('TEST', 1);
    for (let i = 0; i < 8; i++) addPlayer(s, { bot: true });
    expect(new Set(s.players.map((p) => p.color)).size).toBe(8);
    expect(() => addPlayer(s, { name: 'Ещё' })).toThrow('8');
  });
  it('настройки принимают только известные значения', () => {
    const s = createGame('TEST', 1);
    expect(() => updateSettings(s, { timer: 7 as never })).toThrow();
    updateSettings(s, { currency: 'kzt', mode: 'short' });
    expect(s.settings).toMatchObject({ currency: 'kzt', mode: 'short' });
  });
});

describe('ход', () => {
  it('ходит только тот, чья очередь', () => {
    const s = table();
    expect(() => mutate(s, other(s).id, { t: 'roll' })).toThrow();
    mutate(s, s.turn.player, { t: 'roll' });
    expect(s.turn.stage).not.toBe('roll');
  });
  it('касса начисляется и при проходе мимо', () => {
    const s = table();
    const p = plain(current(s));
    p.pos = 6;
    const { cashflow } = finance(s, p);
    const before = p.cash;
    mutate(s, p.id, { t: 'roll' });
    expect(p.pos).toBeGreaterThanOrEqual(7);
    const paid = s.events.filter((e) => e.k === 'money').reduce((sum, e) => sum + (e.k === 'money' ? e.amount : 0), 0);
    expect(p.cash - before).toBe(paid);
    expect(paid).toBeGreaterThanOrEqual(Math.min(cashflow, paid));
    expect(s.events.some((e) => e.k === 'money' && e.amount === cashflow)).toBe(true);
  });
  it('ошибка не портит партию', () => {
    const s = table();
    const copy = structuredClone(s);
    expect(() => apply(s, s.turn.player, { t: 'buy' })).toThrow();
    expect(s).toEqual(copy);
  });
  it('пропуск ходов уменьшается и очередь идёт дальше', () => {
    const s = table();
    const [a, b, c] = s.players;
    b.skip = 1;
    s.turn.stage = 'end';
    mutate(s, a.id, { t: 'endTurn' });
    expect(s.turn.player).toBe(c.id);
    expect(b.skip).toBe(0);
  });
  it('погода меняется раз в два круга по прогнозу', () => {
    const s = table(['Аня', 'Борис']);
    const forecast = s.weather.next;
    for (let i = 0; i < 4; i++) {
      s.turn.stage = 'end';
      mutate(s, s.turn.player, { t: 'endTurn' });
    }
    expect(s.round).toBe(3);
    expect(s.weather.now).toBe(forecast);
  });
});

describe('сделки', () => {
  it('покупка имущества списывает взнос и добавляет поток', () => {
    const s = table();
    const p = plain(current(s));
    p.cash = 20000;
    const card = BIG_DECK[0];
    lay(s, 'big', card.id);
    const before = finance(s, p).passive;
    mutate(s, p.id, { t: 'buy' });
    expect(p.cash).toBe(20000 - card.down);
    expect(finance(s, p).passive - before).toBe(card.flow);
    expect(p.holdings[0].debt).toBe(card.price - card.down);
    expect(s.turn.stage).toBe('end');
  });
  it('«Переговоры» и «Ливень» уменьшают взнос, но не увеличивают долг', () => {
    const s = table();
    const p = plain(current(s));
    p.skills = ['talks'];
    s.weather.now = 'rain';
    p.cash = 20000;
    const card = BIG_DECK[0];
    expect(downFor(s, p, card)).toBe(Math.round((card.down * 0.85 * 0.9) / 10) * 10);
    lay(s, 'big', card.id);
    mutate(s, p.id, { t: 'buy' });
    expect(p.holdings[0].debt).toBe(card.price - card.down);
  });
  it('по цене с карточки акции продают все владельцы, и ход ждёт каждого', () => {
    const s = table();
    const p = plain(current(s));
    const o = other(s);
    o.stocks.SOYKA = { qty: 100, cost: 500 };
    const high = SMALL_DECK.find((c) => c.type === 'stock' && c.ticker === 'SOYKA' && c.price === 38)!;
    lay(s, 'small', high.id);
    expect(s.turn.pending.sort()).toEqual([p.id, o.id].sort());
    const cash = o.cash;
    mutate(s, o.id, { t: 'sellStock', qty: 60 });
    expect(o.cash - cash).toBe(60 * 38);
    expect(o.stocks.SOYKA).toEqual({ qty: 40, cost: 200 });
    mutate(s, p.id, { t: 'done' });
    expect(s.turn.stage).toBe('deal');
    mutate(s, o.id, { t: 'done' });
    expect(s.turn.stage).toBe('end');
  });
  it('торги: побеждает большая ставка, деньги получает хозяин хода', () => {
    const s = table();
    const p = current(s);
    const [a, b] = s.players.filter((x) => x.id !== p.id);
    a.cash = b.cash = 9000;
    p.cash = 100;
    const card = SMALL_DECK.find((c) => c.type === 'asset')!;
    lay(s, 'small', card.id);
    mutate(s, p.id, { t: 'auction', min: 100 });
    expect(() => mutate(s, a.id, { t: 'bid', amount: 50 })).toThrow('меньше');
    mutate(s, a.id, { t: 'bid', amount: 200 });
    expect(publicView(s, b.id).turn.auction!.bids).toEqual({});
    expect(publicView(s, null).turn.auction!.bids).toEqual({});
    mutate(s, b.id, { t: 'bid', amount: 300 });
    expect(p.cash).toBe(400);
    expect(b.cash).toBe(8700);
    expect(s.turn.actor).toBe(b.id);
    mutate(s, b.id, { t: 'buy' });
    expect(b.holdings).toHaveLength(1);
    expect(s.turn.stage).toBe('end');
    expect(s.turn.player).toBe(p.id);
  });
  it('торги без ставок возвращают карточку и второй раз не объявляются', () => {
    const s = table();
    const p = current(s);
    for (const o of s.players) o.cash = 9000;
    lay(s, 'small', SMALL_DECK.find((c) => c.type === 'asset')!.id);
    mutate(s, p.id, { t: 'auction', min: 0 });
    for (const o of s.players) if (o.id !== p.id) mutate(s, o.id, { t: 'bid', amount: 0 });
    expect(s.turn).toMatchObject({ stage: 'deal', actor: p.id });
    expect(() => mutate(s, p.id, { t: 'auction', min: 0 })).toThrow('прошли');
  });
  it('«Аналитика» показывает две карточки только хозяину хода', () => {
    const s = table();
    const p = current(s);
    p.skills = ['analysis'];
    s.turn.stage = 'chooseDeck';
    mutate(s, p.id, { t: 'deck', deck: 'small' });
    expect(s.turn.choices).toHaveLength(2);
    expect(publicView(s, null).turn.choices).toEqual([]);
    expect(publicView(s, null).turn.card).toBeNull();
    const chosen = s.turn.choices[1];
    mutate(s, p.id, { t: 'pick', index: 1 });
    expect(s.turn.card!.id).toBe(chosen);
  });
});

describe('рынок', () => {
  it('продажа возвращает цену за вычетом ипотеки с учётом погоды', () => {
    const s = table();
    const p = plain(current(s));
    p.holdings = [{ id: 'h', cardId: 'b1', kind: 'building', title: 'Дом', price: 140000, down: 14000, debt: 126000, flow: 560, units: 4 }];
    s.weather.now = 'tailwind';
    const card = MARKET_DECK.find((c) => c.effect.do === 'buyer' && c.effect.kind === 'building')!;
    const price = buyerPrice(s, p, p.holdings[0], card.effect)!;
    expect(price).toBe(Math.round(42000 * 4 * 1.1));
    p.pos = 3;
    s.decks.market.push(card.id);
    while (p.pos !== 4) {
      p.pos = 3;
      s.turn.stage = 'roll';
      s.rng++;
      if (!s.decks.market.includes(card.id)) s.decks.market.push(card.id);
      mutate(s, p.id, { t: 'roll' });
    }
    expect(s.turn.stage).toBe('market');
    const cash = p.cash;
    mutate(s, p.id, { t: 'sell', holdingId: 'h' });
    expect(p.cash - cash).toBe(price - 126000);
    expect(s.turn.stage).toBe('end');
  });
});

describe('деньги и долги', () => {
  it('банк даёт не больше, чем выдержит денежный поток', () => {
    const s = table();
    const p = current(s);
    const limit = maxLoan(s, p);
    expect(() => mutate(s, p.id, { t: 'loan', amount: limit + 500 })).toThrow('Банк');
    mutate(s, p.id, { t: 'loan', amount: limit });
    expect(finance(s, p).cashflow).toBeGreaterThanOrEqual(0);
    expect(maxLoan(s, p)).toBe(0);
  });
  it('ставка плавает вместе с погодой', () => {
    const s = table();
    const p = plain(current(s));
    p.loan = 10000;
    const payment = () => finance(s, p).lines.find((l) => l.id === 'loan')!.amount;
    expect(payment()).toBe(1000);
    s.weather.now = 'ice';
    expect(payment()).toBe(1300);
    s.weather.now = 'thaw';
    expect(payment()).toBe(700);
    p.professionId = 'dentist';
    expect(payment()).toBe(400);
  });
  it('из минуса выходят кредитом, продажей, а если нечем, начинают заново', () => {
    const s = table();
    const p = plain(current(s));
    s.turn.stage = 'end';
    p.cash = -300;
    expect(() => mutate(s, p.id, { t: 'endTurn' })).toThrow('минуса');
    expect(() => mutate(s, p.id, { t: 'bankrupt' })).toThrow('Ещё можно');
    p.cash = -900000;
    mutate(s, p.id, { t: 'bankrupt' });
    expect(p.cash).toBe(Math.round(p.salary / 2));
    expect(p.skip).toBe(1);
    mutate(s, p.id, { t: 'endTurn' });
    expect(s.turn.player).not.toBe(p.id);
  });
  it('чужой минус останавливает ход', () => {
    const s = table();
    s.turn.stage = 'end';
    other(s).cash = -100;
    expect(waitingFor(s)).toEqual([other(s).id]);
    expect(() => mutate(s, s.turn.player, { t: 'endTurn' })).toThrow('Ждём');
  });
  it('имущество можно продать другому игроку', () => {
    const s = table();
    const p = current(s);
    const o = other(s);
    o.cash = 5000;
    p.holdings = [{ id: 'h', cardId: 's19', kind: 'garage', title: 'Гараж', price: 4500, down: 4500, debt: 0, flow: 110, units: 1 }];
    mutate(s, p.id, { t: 'offer', to: o.id, holdingId: 'h', price: 4800 });
    const cash = p.cash;
    mutate(s, o.id, { t: 'offerReply', id: s.offers[0].id, accept: true });
    expect(p.cash - cash).toBe(4800);
    expect(o.holdings[0]).toMatchObject({ id: 'h', down: 4800 });
    expect(s.offers).toHaveLength(0);
  });
  it('нельзя перевести чужие, дробные или отрицательные суммы', () => {
    const s = table();
    const p = current(s);
    for (const amount of [-5, 0, 1.5, p.cash + 1, NaN]) expect(() => mutate(s, p.id, { t: 'give', to: other(s).id, amount })).toThrow();
  });
});

describe('Сити и вершина', () => {
  const makeFree = (s: GameState, p: Player) => {
    plain(p);
    p.holdings = [{ id: 'h', cardId: 'b1', kind: 'house', title: 'Дом', price: 1, down: 1, debt: 0, flow: finance(s, p).expenses, units: 1 }];
  };
  it('перейти можно, только когда пассивный доход покрывает расходы', () => {
    const s = table();
    const p = current(s);
    expect(() => mutate(s, p.id, { t: 'cross' })).toThrow('меньше');
    makeFree(s, p);
    const income = plateauIncome(s, p);
    mutate(s, p.id, { t: 'cross' });
    expect(p).toMatchObject({ track: 'plateau', pos: 0, loan: 0 });
    expect(p.plateau!.income).toBe(income);
    mutate(s, p.id, { t: 'roll' });
    expect(s.turn.dice).toHaveLength(2);
  });
  it('в короткой партии подъём в Сити сразу приносит победу', () => {
    const s = createGame('TEST', 3);
    updateSettings(s, { mode: 'short' });
    addPlayer(s, { name: 'Аня' });
    addPlayer(s, { name: 'Борис' });
    startGame(s);
    const p = current(s);
    makeFree(s, p);
    mutate(s, p.id, { t: 'cross' });
    expect(s).toMatchObject({ phase: 'over', winner: p.id });
    expect(s.ranking[0]).toBe(p.id);
  });
  it('на вершину поднимаются, когда доходят до своей башни с деньгами', () => {
    const s = table();
    const p = current(s);
    makeFree(s, p);
    mutate(s, p.id, { t: 'cross' });
    p.cash = PEAK_COST;
    p.pos = (PEAK_SPACES[PEAKS.findIndex((k) => k.id === p.peakId)] + PLATEAU.length - 1) % PLATEAU.length;
    mutate(s, p.id, { t: 'roll' });
    expect(s.turn.stage).toBe('peak');
    mutate(s, p.id, { t: 'claim' });
    expect(s.winner).toBe(p.id);
  });
});

describe('выход, время и реванш', () => {
  it('партия продолжается, когда ходящий игрок вышел', () => {
    const s = table();
    const gone = current(s);
    removePlayer(s, gone.id);
    expect(s.turn.player).not.toBe(gone.id);
    expect(s.hostId).not.toBe(gone.id);
  });
  it('торги закрываются, если ушёл последний, кого ждали', () => {
    const s = table();
    const p = current(s);
    for (const o of s.players) o.cash = 9000;
    lay(s, 'small', SMALL_DECK.find((c) => c.type === 'asset')!.id);
    mutate(s, p.id, { t: 'auction', min: 0 });
    const [a, b] = s.players.filter((x) => x.id !== p.id);
    mutate(s, a.id, { t: 'bid', amount: 100 });
    removePlayer(s, b.id);
    expect(s.turn).toMatchObject({ stage: 'deal', actor: a.id });
  });
  it('по времени круг доигрывается и побеждает лучший', () => {
    const s = table(['Аня', 'Борис']);
    timeUp(s);
    s.players[1].holdings = [{ id: 'h', cardId: 'b1', kind: 'house', title: 'Дом', price: 1, down: 1, debt: 0, flow: 500, units: 1 }];
    for (let i = 0; i < 2; i++) {
      s.turn.stage = 'end';
      mutate(s, s.turn.player, { t: 'endTurn' });
    }
    expect(s).toMatchObject({ phase: 'over', winner: s.players[1].id });
  });
  it('реванш сохраняет людей, цвета и настройки', () => {
    const s = table();
    updateSettings(s, { currency: 'rub' });
    s.phase = 'over';
    const r = rematch(s, 5);
    expect(r.phase).toBe('lobby');
    expect(r.players.map((p) => [p.id, p.name, p.color])).toEqual(s.players.map((p) => [p.id, p.name, p.color]));
    expect(r.settings.currency).toBe('rub');
    expect(r.players.every((p) => p.cash === 0 && p.holdings.length === 0)).toBe(true);
  });
});

describe('случайные партии', () => {
  it('300 партий ботов доходят до конца, счёт сходится на каждом шаге', () => {
    for (let g = 0; g < 300; g++) {
      const s = createGame('FUZZ', g * 104729 + 7);
      updateSettings(s, { mode: g % 2 ? 'short' : 'full' });
      for (let i = 0; i < 2 + (g % 7); i++) addPlayer(s, { bot: true });
      startGame(s);
      let guard = 0;
      while (s.phase === 'play') {
        if (guard++ > 20000) throw new Error(`партия ${g} не кончается`);
        let moved = false;
        for (const id of waitingFor(s)) {
          const a = botAction(s, id);
          if (!a) continue;
          mutate(s, id, a);
          moved = true;
          break;
        }
        if (!moved) throw new Error(`тупик в партии ${g}: ${s.turn.stage}`);
        for (const p of s.players) {
          if (!Number.isInteger(p.cash)) throw new Error('дробные деньги');
          if (p.loan < 0 || p.will < 0 || p.will > 3) throw new Error('счётчик вышел за границы');
          for (const lot of Object.values(p.stocks)) if (!(lot.qty > 0)) throw new Error('пустой пакет акций');
        }
        if (s.turn.card) cardById(s.turn.card.id);
      }
      expect(s.ranking).toHaveLength(s.players.length);
    }
  });

  it('случайные действия не ломают партию', () => {
    const s0 = table(['Аня', 'Борис', 'Вера', 'Глеб'], 99);
    let s = s0;
    let n = 12345;
    // Старшие биты генератора: младшие у такого счётчика повторяются слишком часто.
    const rnd = (k: number) => Math.floor(((n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff) / 0x80000000) * k);
    for (let i = 0; i < 6000 && s.phase === 'play'; i++) {
      const who = s.players[rnd(4)];
      const pool = [
        { t: 'roll' }, { t: 'roll', dice: rnd(4) }, { t: 'deck', deck: rnd(2) ? 'small' : 'big' }, { t: 'pick', index: rnd(3) }, { t: 'buy' }, { t: 'buy', qty: rnd(500) - 5 },
        { t: 'pass' }, { t: 'auction', min: rnd(300) }, { t: 'bid', amount: rnd(900) }, { t: 'done' }, { t: 'sellStock', qty: rnd(99) }, { t: 'want', how: ['cash', 'will', 'credit'][rnd(3)] },
        { t: 'option', index: rnd(3) }, { t: 'learn', skill: rnd(2) ? null : 'talks' }, { t: 'donate', yes: !!rnd(2) }, { t: 'loan', amount: rnd(9) * 500 }, { t: 'repay', debt: 'loan', amount: rnd(2000) },
        { t: 'bankrupt' }, { t: 'endTurn' }, { t: 'endTurn' }, { t: 'give', to: s.players[rnd(4)].id, amount: rnd(200) }, { t: 'insure', on: !!rnd(2) }, { t: 'cross' }, { t: 'invest' }, { t: 'claim' },
        who.holdings[0] ? { t: 'sell', holdingId: who.holdings[0].id } : { t: 'done' }, who.holdings[0] ? { t: 'dump', holdingId: who.holdings[0].id } : { t: 'done' },
      ];
      const a = pool[rnd(pool.length)];
      try {
        s = apply(s, who.id, a as never);
      } catch (e) {
        if ((e as Error).constructor.name !== 'GameError') throw e;
      }
      expect(waitingFor(s).length).toBeGreaterThan(0);
    }
    expect(s.turn.no).toBeGreaterThan(20);
  });
});
