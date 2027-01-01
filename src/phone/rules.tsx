import { PEAK_COST, PLATEAU_BASE_INCOME, SPACE_INFO } from '../shared/data.ts';
import type { PlateauSpace, Settings, ValleySpace } from '../shared/types.ts';
import { SPACE_COLORS, SPACE_ICONS } from '../ui/icons.tsx';

const VALLEY_SIGNS: ValleySpace[] = ['pay', 'deal', 'market', 'want', 'school', 'rest', 'family', 'storm'];
const PLATEAU_SIGNS: PlateauSpace[] = ['income', 'project', 'peak', 'event', 'slide', 'audit', 'fund'];

function Signs({ list }: { list: (ValleySpace | PlateauSpace)[] }) {
  return (
    <ul class="signs">
      {list.map((k) => {
        const Icon = SPACE_ICONS[k];
        return (
          <li key={k}>
            <Icon size={26} color={SPACE_COLORS[k]} />
            <span>
              <b>{SPACE_INFO[k].title}.</b> {SPACE_INFO[k].text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function Rules({ mode, $ }: { mode: Settings['mode']; $: (n: number) => string }) {
  return (
    <div class="rules">
      <h2>Цель</h2>
      <p>У каждого есть работа, расходы и долги. Покупайте то, что приносит доход без вас. Когда пассивный доход покроет расходы, откроется перевал.</p>
      <p>{mode === 'short' ? 'Кто первым пройдёт перевал, тот победил.' : `За перевалом плато: там доход начинается от ${$(PLATEAU_BASE_INCOME)} в месяц. Накопите ${$(PEAK_COST)}, дойдите до своей вершины и победите.`}</p>
      <h2>Ход</h2>
      <p>Бросьте кубик. Фишка пройдёт по доске, а на телефоне появится решение. В конце хода нажмите «Завершить ход». Кредиты, страховка, погашение долгов и переводы доступны в любое время.</p>
      <h2>Клетки долины</h2>
      <Signs list={VALLEY_SIGNS} />
      <h2>Сделки</h2>
      <p>Имущество покупают за первый взнос, остальное берёт на себя ипотека, и она уже учтена в потоке. Не подходит сделка? Выставьте её на торги и заработайте на праве.</p>
      <p>Акции покупает тот, кто открыл карточку, а продать по этой цене может каждый.</p>
      <h2>Воля и навыки</h2>
      <p>Одна воля позволяет пройти мимо соблазна. Восстанавливается на привале. Навыки из школы работают до конца партии.</p>
      <h2>Погода</h2>
      <p>Меняется раз в два круга и влияет на ставку банка, цены покупателей, взносы и расходы. Прогноз виден на экране заранее.</p>
      <h2>Если деньги кончились</h2>
      <p>Возьмите кредит или продайте имущество банку за полцены. Если и этого мало, вы начнёте заново: без имущества и мелких долгов, но из игры не вылетите.</p>
      {mode === 'full' && (
        <>
          <h2>Клетки плато</h2>
          <Signs list={PLATEAU_SIGNS} />
        </>
      )}
    </div>
  );
}
