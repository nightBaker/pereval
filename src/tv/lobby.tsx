import { MAX_PLAYERS, peakById, professionById } from '../shared/data.ts';
import { showCode } from '../net/secret.ts';
import { plural } from '../ui/format.ts';
import { Bot, Mark, Piece } from '../ui/icons.tsx';
import { Qr } from '../ui/qr.tsx';
import type { Snapshot } from '../ui/socket.ts';
import type { TvContext } from './app.tsx';
import { Board } from './board.tsx';

export const MODE_TEXT = {
  short: { title: 'До перевала', text: 'Побеждает первый, чей пассивный доход покрыл расходы.', time: 'около часа' },
  full: { title: 'До вершины', text: 'Пройти перевал и покорить свою вершину на плато.', time: 'полтора-два часа' },
};

export function Lobby({ snap, ctx }: { snap: Snapshot; ctx: TvContext }) {
  const { s, room } = snap;
  const seats = Array.from({ length: MAX_PLAYERS }, (_, i) => s.players[i] ?? null);
  const mode = MODE_TEXT[s.settings.mode];
  const enough = s.players.length >= 2;
  const host = s.players.find((p) => p.id === s.hostId);
  return (
    <div class="lobby">
      <Board s={s} full={false}>
        <div class="center wide">
          <div class="lobby-join">
            <div class="wordmark">
              <Mark class="mark" />
              <h1>Перевал</h1>
            </div>
            {ctx.demo ? (
              <div class="lobby-demo">
                <p>В настоящей игре здесь QR-код: гости наводят камеру и входят со своих телефонов.</p>
                <p>В демо телефон уже подключён. Нажмите на нём «Начать партию».</p>
              </div>
            ) : (
              <div class="lobby-qr">
                <Qr text={ctx.url} label="QR-код для входа в игру" />
                <div class="lobby-how">
                  <p>Наведите камеру телефона на код</p>
                  <p class="lobby-or">или откройте</p>
                  <p class="lobby-url">
                    {ctx.url
                      .replace(/^https?:\/\//, '')
                      .replace(ctx.web ? /\/?#.*$/ : /\/j\/\d+$/, ctx.web ? '' : '/p')
                      .split('/')
                      .map((part, i) => (
                        <>
                          {i > 0 && '/'}
                          {i > 0 && <wbr />}
                          {part}
                        </>
                      ))}
                  </p>
                  <p class="lobby-or">и введите</p>
                  <p class={`lobby-code ${ctx.web ? 'long' : ''}`}>{showCode(ctx.code)}</p>
                </div>
              </div>
            )}
            <div class="lobby-foot">
              <span class={ctx.notice ? 'bad' : ''}>{ctx.notice || (ctx.demo ? 'Всё работает прямо на этой странице.' : ctx.web ? 'Телефонам нужен только интернет. Не закрывайте эту страницу, игра живёт на ней.' : 'Телефоны и телевизор должны быть в одной сети.')}</span>
              {ctx.urls.length > 1 && (
                <button class="tv-link" onClick={ctx.nextUrl}>
                  Телефон не открывает? Другой адрес
                </button>
              )}
            </div>
          </div>
        </div>
      </Board>

      <section class="lobby-list">
        <header>
          <h2>За столом</h2>
          <span>
            {s.players.length} из {MAX_PLAYERS}
          </span>
          {ctx.fullscreen && (
            <button class="tv-link" onClick={ctx.fullscreen}>
              Во весь экран
            </button>
          )}
        </header>
        <ol>
          {seats.map((p, i) => {
            return (
              <li key={p?.id ?? `empty${i}`} class={p ? 'taken' : ''}>
                {p ? (
                  <>
                    <Piece color={p.color} />
                    <span class="seat-name">
                      <b>{p.name}</b>
                      <small>
                        {p.bot ? 'Бот' : professionById(p.professionId)?.title ?? 'Персонажа раздаст игра'}
                        {p.id === s.hostId ? ', ведущий' : ''}
                        {!p.bot && room.online.indexOf(p.id) < 0 ? ', нет связи' : ''}
                      </small>
                    </span>
                    <span class="seat-peak">
                      {p.bot && <Bot size="2.4rem" />}
                      {s.settings.mode === 'full' && !p.bot ? peakById(p.peakId).dream : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <span class="seat-spot" />
                    <span class="seat-empty">{i === s.players.length ? 'Ждём игрока' : ''}</span>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        <footer>
          <div>
            <b>{mode.title}</b>, {mode.time}
            <br />
            <span>{mode.text}</span>
          </div>
          {enough && ctx.control ? (
            <button class="tv-button" autoFocus onClick={() => (ctx.fullscreen?.(), ctx.send({ m: 'start' }))}>
              Начать
            </button>
          ) : (
            <span class="lobby-hint">{host ? `Нужно ещё ${2 - s.players.length} ${plural(2 - s.players.length, 'игрок', 'игрока', 'игроков')} или бот` : 'Первый вошедший станет ведущим'}</span>
          )}
        </footer>
      </section>
    </div>
  );
}
