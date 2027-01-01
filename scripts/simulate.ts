/** Прогоняет партии ботов и печатает, как ведёт себя баланс. npm run simulate -- 500 4 full */
import { botAction } from '../src/shared/bot.ts';
import { PROFESSIONS } from '../src/shared/data.ts';
import { addPlayer, createGame, mutate, startGame, updateSettings, waitingFor } from '../src/shared/engine.ts';

const [games = '300', seats = '4', mode = 'full'] = process.argv.slice(2);
const wins = new Map<string, number>();
const plays = new Map<string, number>();
const cross = new Map<string, number[]>();
const rounds: number[] = [];
const plateauTurns: number[] = [];
let bankrupt = 0;
let stuck = 0;
let actions = 0;
let never = 0;
let asked = 0;
let together = 0;
let soldTogether = 0;

for (let g = 0; g < +games; g++) {
  const s = createGame('SIMU', g * 7919 + 13);
  updateSettings(s, { mode: mode as 'full' | 'short' });
  for (let i = 0; i < +seats; i++) addPlayer(s, { bot: true });
  startGame(s);
  let guard = 0;
  while (s.phase === 'play' && guard++ < 20000) {
    let acted = false;
    for (const id of waitingFor(s)) {
      const a = botAction(s, id);
      if (!a) continue;
      const shared = (a.t === 'buy' && Object.values(s.turn.pool?.shares ?? {}).some((x) => x > 0)) || a.t === 'vote';
      const before = shared ? s.players.flatMap((p) => p.holdings).filter((h) => h.deal).length : 0;
      mutate(s, id, a);
      if (a.t === 'invite') asked++;
      if (shared) {
        const after = s.players.flatMap((p) => p.holdings).filter((h) => h.deal).length;
        if (after > before) together++;
        else if (after < before) soldTogether++;
      }
      actions++;
      acted = true;
      break;
    }
    if (!acted) throw new Error(`Тупик: партия ${g}, стадия ${s.turn.stage}`);
  }
  if (s.phase !== 'over') {
    stuck++;
    continue;
  }
  rounds.push(s.round);
  for (const p of s.players) {
    plays.set(p.professionId!, (plays.get(p.professionId!) ?? 0) + 1);
    bankrupt += p.stats.bankruptcies;
    if (p.stats.crossedOnTurn) {
      cross.set(p.professionId!, [...(cross.get(p.professionId!) ?? []), p.stats.crossedOnTurn]);
      if (p.id === s.winner) plateauTurns.push(p.stats.turns - p.stats.crossedOnTurn);
    } else never++;
  }
  const w = s.players.find((p) => p.id === s.winner)!;
  wins.set(w.professionId!, (wins.get(w.professionId!) ?? 0) + 1);
}

const q = (a: number[], k: number) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * k)] ?? NaN;
console.log(`партий ${rounds.length}, зависло ${stuck}, действий на партию ${(actions / +games).toFixed(0)}`);
console.log(`кругов до конца: 10% ${q(rounds, 0.1)}, медиана ${q(rounds, 0.5)}, 90% ${q(rounds, 0.9)}`);
console.log(`ходов победителя на плато: медиана ${q(plateauTurns, 0.5)}, 90% ${q(plateauTurns, 0.9)}`);
console.log(`банкротств на партию ${(bankrupt / +games).toFixed(2)}, не дошли до перевала ${((never / (+games * +seats)) * 100).toFixed(0)}%`);
console.log(`на партию: приглашений в долю ${(asked / +games).toFixed(1)}, куплено вместе ${(together / +games).toFixed(1)}, продано голосованием ${(soldTogether / +games).toFixed(1)}`);
for (const d of PROFESSIONS) {
  const n = plays.get(d.id) ?? 0;
  const c = cross.get(d.id) ?? [];
  console.log(`${d.title.padEnd(12)} побед ${(((wins.get(d.id) ?? 0) / Math.max(1, n)) * 100).toFixed(1).padStart(5)}%  перевал: медиана хода ${q(c, 0.5)}, дошли ${((c.length / Math.max(1, n)) * 100).toFixed(0)}%`);
}
