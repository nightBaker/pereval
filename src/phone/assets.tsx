import { useState } from 'preact/hooks';
import { ASSET_INFO, MAX_WILL, SKILLS, TICKERS, TICKER_IDS, peakById, professionById } from '../shared/data.ts';
import type { Holding } from '../shared/types.ts';
import { shareOf } from '../shared/partners.ts';
import { ASSET_ICONS, PROFESSION_ICONS } from '../ui/icons.tsx';
import { SharesBar, ownerSlices } from '../ui/shares.tsx';
import type { Ctx } from './context.ts';
import { Line, Stepper, WillPips } from './parts.tsx';

export function Assets({ ctx }: { ctx: Ctx }) {
  const { me, $ } = ctx;
  const job = professionById(me.professionId);
  const Job = job ? PROFESSION_ICONS[job.id] : null;
  const peak = peakById(me.peakId);
  const tickers = TICKER_IDS.filter((t) => me.stocks[t]);

  return (
    <main class="p-main">
      {me.plateau ? (
        me.plateau.projects.length ? (
          me.plateau.projects.map((p) => (
            <section key={p.id} class="box">
              <h3>{p.title}</h3>
              <Line title="Доход" value={$(p.flow, true)} tone="good" />
              <Line title="Вложено" value={$(p.cost)} />
            </section>
          ))
        ) : (
          <div class="notice">
            <h2>Проектов пока нет</h2>
            <p>Остановитесь на клетке «Проект», чтобы вложиться и поднять доход в Сити.</p>
          </div>
        )
      ) : (
        <>
          {me.holdings.length === 0 && tickers.length === 0 && (
            <div class="notice">
              <h2>Имущества пока нет</h2>
              <p>Оно появится после первой сделки. Именно имущество приносит пассивный доход и открывает лифт в Сити.</p>
            </div>
          )}
          {me.holdings.map((h) => (
            <HoldingBox key={h.id} ctx={ctx} h={h} />
          ))}
          {tickers.map((t) => {
            const lot = me.stocks[t]!;
            const info = TICKERS[t];
            return (
              <section key={t} class="box">
                <h3>Акции «{info.name}»</h3>
                <Line title="Количество" value={`${lot.qty} шт.`} />
                <Line title="Куплены в среднем по" value={$(lot.cost / lot.qty)} />
                {info.dividend > 0 && <Line title="Доход в месяц" value={$(Math.floor(lot.qty * info.dividend), true)} tone="good" />}
                <p class="box-note">Продать можно, когда кто-то откроет карточку с этими акциями.</p>
              </section>
            );
          })}
        </>
      )}

      {job && (
        <section class="box">
          <h3 class="with-icon">
            {Job && <Job size={24} />} {job.title}
          </h3>
          <Line title={job.perkTitle} note={job.perkText} />
          {!me.plateau && <Line title="Воля" note="Помогает устоять перед соблазном" value={<WillPips will={me.will} max={MAX_WILL} />} />}
          {me.skills.map((k) => (
            <Line key={k} title={SKILLS[k].title} note={SKILLS[k].text} />
          ))}
          {ctx.s.settings.mode === 'full' && <Line title={`Башня «${peak.name}»`} note={peak.dream} />}
        </section>
      )}
    </main>
  );
}

function HoldingBox({ ctx, h }: { ctx: Ctx; h: Holding }) {
  const { s, me, act, $ } = ctx;
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [price, setPrice] = useState(h.down);
  const offer = s.offers.find((o) => o.holdingId === h.id);
  const others = s.players.filter((p) => p.id !== me.id && !p.left && p.track === 'valley');
  const Icon = ASSET_ICONS[h.kind];
  const partners = h.deal ? ownerSlices(s, h.deal).filter((x) => x.p.id !== me.id) : [];
  return (
    <section class="box">
      <h3 class="with-icon">
        <Icon size={24} /> {h.title}
      </h3>
      {h.deal && (
        <>
          <SharesBar list={ownerSlices(s, h.deal)} rest="У банка" />
          <p class="box-note shares-note">
            Ваша доля {shareOf(h)}%{partners.length ? `. Партнёры: ${partners.map((x) => `${x.p.name} ${x.share}%`).join(', ')}` : ''}. Суммы ниже за вашу долю.
          </p>
        </>
      )}
      <Line title="Поток в месяц" value={$(h.flow, true)} tone={h.flow > 0 ? 'good' : h.flow < 0 ? 'bad' : undefined} />
      <Line title={ASSET_INFO[h.kind].one} value={$(h.price)} note={h.debt ? `${ASSET_INFO[h.kind].group === 'estate' ? 'Ипотека' : 'Кредит дела'} ${$(h.debt)}, вы вложили ${$(h.down)}` : `Вы вложили ${$(h.down)}`} />
      {s.phase === 'play' && others.length > 0 && (
        offer ? (
          <div class="pending">
            <span>
              Предложено: {s.players.find((p) => p.id === offer.to)?.name}, {$(offer.price)}
            </span>
            <button class="btn small second" onClick={() => act({ t: 'offerReply', id: offer.id, accept: false })}>
              Отозвать
            </button>
          </div>
        ) : open ? (
          <>
            <div class="chips">
              {others.map((p) => (
                <button key={p.id} class={to === p.id ? 'on' : ''} onClick={() => setTo(p.id)}>
                  {p.name}
                </button>
              ))}
            </div>
            <Stepper label="Цена для игрока" value={price} min={0} max={Math.max(50000, h.down * 5)} step={500} onChange={setPrice} format={(n) => $(n)} />
            <button
              class="btn small"
              disabled={!to}
              onClick={() => {
                act({ t: 'offer', to, holdingId: h.id, price });
                setOpen(false);
              }}
            >
              {to ? `Предложить за ${$(price)}` : 'Выберите игрока'}
            </button>
          </>
        ) : (
          <button class="btn small second" onClick={() => setOpen(true)}>
            {h.deal ? 'Продать долю игроку' : 'Предложить игроку'}
          </button>
        )
      )}
    </section>
  );
}
