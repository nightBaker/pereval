import { describe, expect, it } from 'vitest';
import { botAction } from '../src/shared/bot.ts';
import { BIG_DECK, DECKS, MARKET_DECK, cardById } from '../src/shared/cards.ts';
import { VALLEY } from '../src/shared/data.ts';
import { addPlayer, apply, createGame, mutate, removePlayer, startGame, waitingFor } from '../src/shared/engine.ts';
import { downFor, finance } from '../src/shared/finance.ts';
import type { AssetCard, GameState, MarketEffect, Player } from '../src/shared/types.ts';

/** Четверо без навыков и особенностей, ясная погода, на счетах по 20 000. */
function table(seed = 1): { s: GameState; a: Player; b: Player; c: Player; d: Player } {
  const s = createGame('TEST', seed);
  for (const name of ['Аня', 'Борис', 'Вера', 'Глеб']) addPlayer(s, { name });
  startGame(s);
  s.weather = { now: 'clear', next: 'clear', left: 9 };
  for (const p of s.players) Object.assign(p, { professionId: 'photographer', skills: [], cash: 20000, insured: false });
  const [a, b, c, d] = s.players;
  return { s, a, b, c, d };
}
const asset = (kind: string): AssetCard => [...DECKS.small, ...BIG_DECK].find((c) => c.type === 'asset' && c.kind === kind) as AssetCard;
/** Открывает карточку сделки тому, кто ходит. */
function deal(s: GameState, card: AssetCard): void {
  const deck = DECKS.small.some((c) => c.id === card.id) ? 'small' : 'big';
  s.turn.stage = 'chooseDeck';
  s.decks[deck].push(card.id);
  mutate(s, s.turn.player, { t: 'deck', deck });
}
/** Ставит игрока на рынок и открывает нужную карточку. */
function market(s: GameState, is: (e: MarketEffect) => boolean): void {
  const p = s.players.find((x) => x.id === s.turn.player)!;
  const id = MARKET_DECK.find((c) => is(c.effect))!.id;
  for (let die = 1; die <= 6; die++) s.decks.market.push(id);
  Object.assign(s.turn, { stage: 'roll', card: null, result: null, votes: {} });
  const cash = s.players.map((x) => x.cash);
  const around = [...VALLEY.keys()].filter((i) => VALLEY[i] === 'market');
  for (let tries = 0; tries < 60; tries++) {
    const t = structuredClone(s);
    const me = t.players.find((x) => x.id === p.id)!;
    me.pos = (around[tries % around.length] - 1 - (tries % 6) + VALLEY.length) % VALLEY.length;
    t.rng = tries * 7717;
    mutate(t, p.id, { t: 'roll' });
    if (t.turn.card?.id !== id) continue;
    Object.assign(s, t);
    // Касса по дороге не должна мешать счёту.
    if (t.turn.stage === 'market') s.players.forEach((x, i) => (x.cash = cash[i]));
    return;
  }
  throw new Error('до рынка не дойти');
}
const get = (s: GameState, p: Player) => s.players.find((x) => x.id === p.id)!;
/** Аня, Борис и Вера купили вместе: 50, 30 и 20. */
function bought(kind = 'house') {
  const t = table();
  const card = asset(kind);
  deal(t.s, card);
  mutate(t.s, t.a.id, { t: 'invite', to: [t.b.id, t.c.id], keep: 10 });
  mutate(t.s, t.b.id, { t: 'join', share: 30 });
  mutate(t.s, t.c.id, { t: 'join', share: 20 });
  mutate(t.s, t.a.id, { t: 'buy' });
  return { ...t, card, id: t.a.holdings[0].deal! };
}

describe('покупка вместе', () => {
  it('взнос, долг и поток делятся по долям без остатка', () => {
    const { s, a, b, c, d, card } = bought();
    const [x, y, z] = [a, b, c].map((p) => p.holdings[0]);
    expect([x.share, y.share, z.share]).toEqual([50, 30, 20]);
    expect(x.deal).toBe(y.deal);
    expect(x.deal).toBe(z.deal);
    expect(new Set([x.id, y.id, z.id]).size).toBe(3);
    for (const [k, whole] of [['price', card.price], ['down', card.down], ['debt', card.price - card.down], ['flow', card.flow]] as const) expect(x[k] + y[k] + z[k]).toBe(whole);
    expect(20000 - a.cash).toBe(card.down * 0.5);
    expect(20000 - b.cash).toBe(card.down * 0.3);
    expect(20000 - c.cash).toBe(card.down * 0.2);
    expect(finance(s, b).passive).toBe(card.flow * 0.3);
    expect(d.holdings).toHaveLength(0);
    expect(s.turn.stage).toBe('end');
    expect(s.turn.result?.text).toContain('50%');
  });

  it('карточки делятся на десятые доли ровно', () => {
    const { s, a } = table();
    for (const card of [...DECKS.small, ...BIG_DECK]) {
      if (card.type !== 'asset') continue;
      for (const n of [card.price, card.down, card.flow]) expect(Math.abs(n % 10)).toBe(0);
      expect(downFor(s, a, card, 30) + downFor(s, a, card, 70)).toBe(downFor(s, a, card));
    }
  });

  it('навык партнёра уменьшает только его часть взноса', () => {
    const { s, a, b } = table();
    b.skills = ['talks'];
    const card = asset('house');
    deal(s, card);
    mutate(s, a.id, { t: 'invite', to: [b.id], keep: 50 });
    mutate(s, b.id, { t: 'join', share: 50 });
    mutate(s, a.id, { t: 'buy' });
    expect(20000 - a.cash).toBe(card.down * 0.5);
    expect(20000 - b.cash).toBe(Math.round(card.down * 0.45));
  });

  it('больше свободного взять нельзя, последний процент закрывает приглашение', () => {
    const { s, a, b, c, d } = table();
    deal(s, asset('house'));
    mutate(s, a.id, { t: 'invite', to: [b.id, c.id, d.id], keep: 40 });
    expect(waitingFor(s)).toEqual([b.id, c.id, d.id]);
    expect(() => mutate(s, a.id, { t: 'buy' })).toThrow('нельзя');
    expect(() => mutate(s, b.id, { t: 'join', share: 70 })).toThrow('60%');
    expect(() => mutate(s, b.id, { t: 'join', share: 15 })).toThrow('делиться');
    mutate(s, b.id, { t: 'join', share: 50 });
    expect(() => mutate(s, b.id, { t: 'join', share: 10 })).toThrow('нельзя');
    expect(() => mutate(s, c.id, { t: 'join', share: 20 })).toThrow('10%');
    mutate(s, c.id, { t: 'join', share: 10 });
    expect(s.turn.stage).toBe('deal');
    expect(waitingFor(s)).toEqual([a.id]);
  });

  it('отказ организатора возвращает взносы, второй раз позвать нельзя', () => {
    const { s, a, b, c } = table();
    deal(s, asset('house'));
    mutate(s, a.id, { t: 'invite', to: [b.id, c.id], keep: 10 });
    mutate(s, b.id, { t: 'join', share: 40 });
    expect(b.cash).toBeLessThan(20000);
    mutate(s, a.id, { t: 'closeInvite' });
    expect(() => mutate(s, a.id, { t: 'invite', to: [c.id], keep: 10 })).toThrow('уже звали');
    expect(() => mutate(s, a.id, { t: 'auction', min: 0 })).toThrow('внесли');
    mutate(s, a.id, { t: 'pass' });
    expect(b.cash).toBe(20000);
    expect(b.holdings).toHaveLength(0);
    expect(s.turn.stage).toBe('end');
  });

  it('если все отказались, сделка остаётся обычной', () => {
    const { s, a, b } = table();
    const card = asset('studio');
    deal(s, card);
    mutate(s, a.id, { t: 'invite', to: [b.id], keep: 50 });
    mutate(s, b.id, { t: 'join', share: 0 });
    mutate(s, a.id, { t: 'buy' });
    expect(a.holdings[0].share).toBeUndefined();
    expect(a.holdings[0].deal).toBeUndefined();
    expect(20000 - a.cash).toBe(card.down);
  });

  it('на долю можно взять кредит одним действием', () => {
    const { s, a, b } = table();
    const card = asset('house');
    b.cash = 100;
    const need = Math.ceil((card.down * 0.1 - 100) / 500) * 500;
    deal(s, card);
    mutate(s, a.id, { t: 'invite', to: [b.id], keep: 50 });
    expect(() => mutate(s, b.id, { t: 'join', share: 10 })).toThrow('Не хватает');
    expect(() => mutate(s, b.id, { t: 'join', share: 10, loan: 77 })).toThrow();
    expect(() => mutate(s, b.id, { t: 'join', share: 10, loan: '500' as never })).toThrow();
    expect(b.loan).toBe(0);
    mutate(s, b.id, { t: 'join', share: 10, loan: need });
    expect(b.loan).toBe(need);
    expect(b.cash).toBe(100 + need - card.down * 0.1);
  });

  it('уход партнёра и организатора не ломает сделку', () => {
    const one = table();
    deal(one.s, asset('house'));
    mutate(one.s, one.a.id, { t: 'invite', to: [one.b.id, one.c.id], keep: 10 });
    mutate(one.s, one.b.id, { t: 'join', share: 40 });
    removePlayer(one.s, one.b.id);
    removePlayer(one.s, one.c.id);
    expect(one.s.turn.stage).toBe('deal');
    mutate(one.s, one.a.id, { t: 'buy' });
    expect(one.a.holdings[0].share).toBeUndefined();

    const two = table();
    deal(two.s, asset('house'));
    mutate(two.s, two.a.id, { t: 'invite', to: [two.b.id, two.c.id], keep: 10 });
    mutate(two.s, two.b.id, { t: 'join', share: 40 });
    removePlayer(two.s, two.a.id);
    expect(two.b.cash).toBe(20000);
    expect(two.s.turn.player).toBe(two.b.id);
  });
});

describe('общее имущество', () => {
  it('аренда и ремонт делятся по долям', () => {
    const { s, a, b, c } = bought('studio');
    const before = [a, b, c].map((p) => p.holdings[0].flow);
    market(s, (e) => e.do === 'rent' && e.kind === 'studio');
    expect([a, b, c].map((p, i) => get(s, p).holdings[0].flow - before[i])).toEqual([20, 12, 8]);

    const h = bought('house');
    const cash = [h.b, h.c].map((p) => p.cash);
    market(h.s, (e) => e.do === 'repair' && e.kind === 'house');
    expect([h.b, h.c].map((p, i) => cash[i] - get(h.s, p).cash)).toEqual([240, 160]);
  });

  const buyer = (e: MarketEffect) => e.do === 'buyer' && e.kind === 'house';

  it('продажа проходит, когда за неё больше половины долей, и деньги делятся', () => {
    const { s, a, b, c, card, id } = bought();
    market(s, buyer);
    const cash = [a, b, c].map((p) => get(s, p).cash);
    expect(waitingFor(s)).toEqual([a.id, b.id, c.id]);
    expect(() => mutate(s, a.id, { t: 'sell', holdingId: get(s, a).holdings[0].id })).toThrow('голосованием');
    mutate(s, a.id, { t: 'vote', deal: id, yes: true });
    expect(get(s, a).holdings).toHaveLength(1);
    mutate(s, c.id, { t: 'vote', deal: id, yes: true });
    const offer = (MARKET_DECK.find((m) => buyer(m.effect))!.effect as { offer: number }).offer;
    const net = offer - (card.price - card.down);
    expect([a, b, c].map((p, i) => get(s, p).cash - cash[i])).toEqual([net * 0.5, net * 0.3, net * 0.2]);
    for (const p of [a, b, c]) expect(get(s, p).holdings).toHaveLength(0);
    expect(s.turn.stage).toBe('end');
  });

  it('ровно половины мало, молчание считается отказом', () => {
    const { s, a, b, c, id } = bought();
    market(s, buyer);
    mutate(s, b.id, { t: 'vote', deal: id, yes: false });
    mutate(s, a.id, { t: 'vote', deal: id, yes: true });
    expect(waitingFor(s)).toEqual([c.id]);
    mutate(s, c.id, { t: 'done' });
    expect(s.turn.stage).toBe('end');
    for (const p of [a, b, c]) expect(get(s, p).holdings).toHaveLength(1);
  });

  it('продажа не загоняет партнёра в минус', () => {
    const { s, a, b, c, id } = bought();
    market(s, buyer);
    get(s, b).holdings[0].debt = 90000;
    mutate(s, a.id, { t: 'vote', deal: id, yes: true });
    expect(() => mutate(s, c.id, { t: 'vote', deal: id, yes: true })).toThrow('Борис');
    expect(s.turn.votes![id][c.id]).toBeUndefined();
    mutate(s, c.id, { t: 'vote', deal: id, yes: false });
    expect(waitingFor(s)).toEqual([b.id]);
  });

  it('долю можно продать, доли одного игрока складываются', () => {
    const { s, a, b, c, d, card } = bought();
    mutate(s, c.id, { t: 'offer', to: d.id, holdingId: c.holdings[0].id, price: 1000 });
    mutate(s, d.id, { t: 'offerReply', id: s.offers[0].id, accept: true });
    expect(d.holdings[0]).toMatchObject({ share: 20, down: 1000, deal: a.holdings[0].deal });
    for (const from of [d, b]) {
      mutate(s, from.id, { t: 'offer', to: a.id, holdingId: from.holdings[0].id, price: 2000 });
      mutate(s, a.id, { t: 'offerReply', id: s.offers[0].id, accept: true });
    }
    expect(a.holdings).toHaveLength(1);
    expect(a.holdings[0]).toMatchObject({ price: card.price, debt: card.price - card.down, flow: card.flow, down: card.down / 2 + 4000 });
    expect(a.holdings[0].share).toBeUndefined();
    expect(a.holdings[0].deal).toBeUndefined();
  });

  it('доля, ушедшая банку, больше не голосует', () => {
    const { s, a, b, c, id } = bought();
    a.cash = -1;
    mutate(s, a.id, { t: 'dump', holdingId: a.holdings[0].id });
    a.cash = 500;
    market(s, buyer);
    expect(waitingFor(s)).toEqual([b.id, c.id]);
    const before = get(s, a).cash;
    mutate(s, b.id, { t: 'vote', deal: id, yes: true });
    expect(get(s, b).holdings).toHaveLength(0);
    expect(get(s, c).holdings).toHaveLength(0);
    expect(get(s, a).cash).toBe(before);
  });

  it('уход несогласного партнёра завершает голосование', () => {
    const { s, a, b, c, id } = bought();
    market(s, buyer);
    mutate(s, a.id, { t: 'vote', deal: id, yes: true });
    removePlayer(s, b.id);
    expect(get(s, a).holdings).toHaveLength(0);
    expect(get(s, c).holdings).toHaveLength(0);
    expect(s.turn.stage).toBe('end');
  });
});

describe('боты и случайные партии', () => {
  it('бот входит в хорошую долю, автопилот человека отказывается', () => {
    const { s, a, b, c } = table();
    deal(s, asset('house'));
    b.bot = b.auto = true;
    c.auto = true;
    mutate(s, a.id, { t: 'invite', to: [b.id, c.id], keep: 50 });
    const bot = botAction(s, b.id) as { t: 'join'; share: number };
    expect(bot.t).toBe('join');
    expect(bot.share).toBeGreaterThanOrEqual(10);
    expect(botAction(s, c.id)).toEqual({ t: 'join', share: 0 });
  });

  it('случайные действия с долями не теряют деньги и доли', () => {
    let n = 4242;
    const rnd = (k: number) => Math.floor(((n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff) / 0x80000000) * k);
    let joint = 0;
    let sold = 0;
    for (let g = 0; g < 12; g++) {
      let s = createGame('FUZZ', g * 31 + 5);
      for (const name of ['Аня', 'Борис', 'Вера', 'Глеб']) addPlayer(s, { name });
      startGame(s);
      for (const p of s.players) p.cash += 9000;
      for (let i = 0; i < 1500 && s.phase === 'play'; i++) {
        const wait = waitingFor(s);
        const turn = wait[rnd(wait.length)];
        const who = s.players.find((p) => p.id === turn)!;
        const shared = who.holdings.find((h) => h.deal);
        const asset = s.turn.card && cardById(s.turn.card.id).type === 'asset';
        const wild: object[] = [{ t: 'done' }, { t: 'closeInvite' }, { t: 'pass' }, { t: 'buy' }, ...s.offers.slice(0, 1).map((o) => ({ t: 'offerReply', id: o.id, accept: rnd(4) > 0 }))];
        if (shared) wild.push({ t: 'offer', to: s.players[rnd(4)].id, holdingId: shared.id, price: rnd(900) });
        if (s.turn.stage === 'deal' && asset) for (let k = 0; k < 6; k++) wild.push({ t: 'invite', to: s.players.filter(() => rnd(3) > 0).map((p) => p.id), keep: (1 + rnd(9)) * 10 }, { t: 'buy' });
        if (s.turn.stage === 'partners') for (let k = 0; k < 6; k++) wild.push({ t: 'join', share: rnd(11) * 10 }, { t: 'join', share: rnd(6) * 10, loan: rnd(5) * 500 });
        if (s.turn.stage === 'market' && shared) for (let k = 0; k < 6; k++) wild.push({ t: 'vote', deal: shared.deal, yes: rnd(3) > 0 });
        const a = (rnd(5) < 3 ? wild[rnd(wild.length)] : botAction(s, who.id) ?? { t: 'endTurn' }) as never as { t: string };
        const actor = a.t === 'offerReply' ? s.offers[0].to : who.id;
        const held = (x: GameState) => x.players.flatMap((p) => p.holdings).filter((h) => h.deal).length;
        const money = (x: GameState) => x.players.reduce((sum, p) => sum + p.cash - p.loan, 0) + Object.values(x.turn.pool?.paid ?? {}).reduce((p, q) => p + q, 0);
        const before = s;
        try {
          s = apply(s, actor, a as never);
        } catch (e) {
          if ((e as Error).constructor.name !== 'GameError') throw e;
          continue;
        }
        // Приглашение, вход в долю и перепродажа только перекладывают деньги между игроками и столом.
        if (['invite', 'join', 'closeInvite', 'offer', 'offerReply', 'pass'].includes(a.t) && s.turn.stage !== 'market' && before.turn.stage !== 'market') expect(money(s)).toBe(money(before));
        if (a.t === 'buy' && held(s) > held(before)) joint++;
        if (a.t === 'vote' && held(s) < held(before)) sold++;
        const sums = new Map<string, number>();
        for (const p of s.players) for (const h of p.holdings) {
          if (!h.deal) expect(h.share).toBeUndefined();
          else sums.set(h.deal, (sums.get(h.deal) ?? 0) + h.share!);
        }
        for (const sum of sums.values()) expect(sum).toBeLessThanOrEqual(100);
        expect(s.phase === 'over' || waitingFor(s).length > 0).toBe(true);
      }
    }
    expect(joint).toBeGreaterThan(10);
    expect(sold).toBeGreaterThan(0);
  });
});
