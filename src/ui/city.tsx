import type { ComponentChildren } from 'preact';
import type { AssetKind, PlateauSpace, ValleySpace } from '../shared/types.ts';

// Город нарисован кодом: один набор красок, одна толщина контура, земля на высоте 58.
const INK = '#131C28';
const GLASS = '#BFE3F5';
const LIT = '#FFD45C';
const WALL = '#F6EFE2';
const BRICK = '#C65A3C';
const SAND = '#F0B45A';
const SLATE = '#3A4D66';
const LEAF = '#3E9A55';
const LEAF_2 = '#2C7C47';
const WATER = '#3E8FCB';
const RED = '#D7263D';
const BLUE = '#1B66B0';

/** Ряды окон одним контуром. */
const panes = (x: number, y: number, cols: number, rows: number, w: number, h: number, dx: number, dy: number) =>
  Array.from({ length: cols * rows }, (_, i) => `M${x + (i % cols) * dx} ${y + Math.floor(i / cols) * dy}h${w}v${h}h${-w}z`).join('');
/** Полосатый навес над витриной. */
function Awning({ x, y, n, w, color }: { x: number; y: number; n: number; w: number; color: string }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={`M${x + i * w} ${y}h${w}v7a${w / 2} ${w / 2} 0 0 1 ${-w} 0z`} fill={i % 2 ? '#fff' : color} stroke-width="1.4" />
      ))}
    </>
  );
}
const Waves = ({ y = 51 }: { y?: number }) => (
  <>
    <path d={`M2 ${y}q5-4 10 0t10 0 10 0 10 0 10 0 10 0 10 0 10 0 12 0V58H2z`} fill={WATER} />
    <path d={`M14 ${y + 4.5}h9M44 ${y + 3.5}h11M72 ${y + 4.5}h9`} stroke="#fff" stroke-width="1.5" />
  </>
);
const Tree = ({ x, r = 9, y = 58, h = 20, fruit }: { x: number; r?: number; y?: number; h?: number; fruit?: boolean }) => (
  <>
    <path d={`M${x} ${y}v${-h + r}`} stroke-width="3" />
    <circle cx={x} cy={y - h} r={r} fill={LEAF} />
    {fruit && <path d={`M${x - 3} ${y - h - 2}h.1M${x + 4} ${y - h + 1}h.1M${x - 1} ${y - h + 4.5}h.1`} stroke={RED} stroke-width="3.6" />}
  </>
);
const Pine = ({ x, h = 34, w = 18 }: { x: number; h?: number; w?: number }) => (
  <>
    <path d={`M${x} 58v-6`} stroke-width="3" />
    <path d={`M${x} ${58 - h}l${w * 0.34} ${h * 0.34}h${-w * 0.12}l${w * 0.28} ${h * 0.5}h${-w}l${w * 0.28} ${-h * 0.5}h${-w * 0.12}z`} fill={LEAF_2} />
  </>
);

/** Здания улиц: рисунок отвечает названию. */
const STREETS: Record<string, ComponentChildren> = {
  Булочная: (
    <>
      <path d="M17 24h62v34H17z" fill={WALL} />
      <path d="M13 16h70v9H13z" fill={BRICK} />
      <path d="M35 15.5c-3-9 5-12 13-12s16 3 13 12z" fill={SAND} />
      <path d="M43 5.5l-2 5M49 5l-2 5.5M55 6l-2 5" stroke-width="1.5" />
      <path d="M23 35h28v15H23z" fill={GLASS} />
      <path d="M58 35h14v23H58z" fill={BLUE} />
      <path d="M26 50c0-5 9-5 9 0M37 50c0-5 9-5 9 0" fill={SAND} stroke-width="1.4" />
      <Awning x={20} y={26} n={8} w={7} color={RED} />
    </>
  ),
  Кофейная: (
    <>
      <path d="M21 20h54v38H21z" fill="#8E5B3F" />
      <path d="M17 14h62v7H17z" fill={WALL} />
      <path d="M40 4h14v8a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3z" fill="#fff" />
      <path d="M54 6h3a2.5 2.5 0 0 1 0 5h-3" />
      <path d="M26 37h24v14H26z" fill={LIT} />
      <path d="M57 36h12v22H57z" fill={WALL} />
      <Awning x={24} y={27} n={7} w={7} color={LEAF_2} />
      <path d="M31 58v-8M45 58v-8M26 50h10M40 50h10" stroke={INK} stroke-width="1.8" />
    </>
  ),
  Базарная: (
    <>
      <path d="M8 58V33C18 14 32 8 48 8s30 6 40 25v25z" fill={SAND} />
      <path d="M18 34C26 21 36 17 48 17s22 4 30 17z" fill={GLASS} />
      <path d="M48 17v17M33 21l-4 13M63 21l4 13" />
      <Awning x={13} y={39} n={10} w={7} color={RED} />
      <path d="M17 58v-9h17v9M39 58v-9h17v9M61 58v-9h17v9" fill="#fff" />
      <path d="M48 8V2M48 2h9v4h-9" fill={RED} stroke-width="1.6" />
      <path d="M21 52h.1M26 52h.1M30 52h.1" stroke={LEAF} stroke-width="3.6" />
      <path d="M43 52h.1M48 52h.1M52 52h.1" stroke={RED} stroke-width="3.6" />
      <path d="M65 52h.1M70 52h.1M74 52h.1" stroke={SAND} stroke-width="3.6" />
    </>
  ),
  Речная: (
    <>
      <path d="M12 54V22l12-11 12 11v32z" fill="#F4D9A6" />
      <path d="M36 54V17l12-11 12 11v37z" fill={BRICK} />
      <path d="M60 54V24l12-11 12 11v30z" fill={WALL} />
      <path d={`${panes(17, 25, 2, 3, 5, 5, 8.5, 8)}${panes(65, 27, 2, 3, 5, 5, 8.5, 8)}`} fill={GLASS} stroke-width="1.3" />
      <path d={panes(41, 21, 2, 3, 5, 6, 8.5, 9.5)} fill={LIT} stroke-width="1.3" />
      <Waves y={50} />
    </>
  ),
  Мостовая: (
    <>
      <path d="M2 30C14 30 22 24 28 9 36 32 60 32 68 9c6 15 14 21 26 21" fill="none" />
      <path d="M12 29v11M20 24v16M36 22v18M44 26v14M52 26v14M60 22v18M76 24v16M84 29v11" stroke-width="1.3" />
      <path d="M25 8h6v46h-6zM65 8h6v46h-6z" fill={RED} />
      <path d="M2 38h92v6H2z" fill={SLATE} />
      <path d="M40 31h13l2 7H38z" fill={LIT} stroke-width="1.5" />
      <Waves y={51} />
    </>
  ),
  Паромная: (
    <>
      <path d="M56 24v-14h9v14z" fill={RED} />
      <path d="M60 7c0-4 6-2 6-5" fill="none" stroke-width="1.6" />
      <path d="M26 24h44v9H26z" fill="#fff" />
      <path d="M18 33h60v8H18z" fill={WALL} />
      <path d={`${panes(31, 26.5, 6, 1, 3.6, 3.6, 6.2, 0)}${panes(24, 35, 8, 1, 3.6, 3.6, 6.6, 0)}`} fill={BLUE} stroke="none" />
      <path d="M8 41h80l-8 15H18z" fill={BLUE} />
      <path d="M12 46h72" stroke="#fff" stroke-width="2" />
      <Waves y={52} />
    </>
  ),
  Ткацкая: (
    <>
      <path d="M10 58V30l17-13v13l17-13v13l17-13v13l17-13h8v41z" fill={BRICK} />
      <path d="M14.5 30.5L24 23v7.5zM31.5 30.5L41 23v7.5zM48.5 30.5L58 23v7.5z" fill={GLASS} stroke-width="1.4" />
      <path d={panes(16, 37, 4, 1, 9, 10, 13, 0)} fill={LIT} stroke-width="1.4" />
      <path d="M69 40h11v18H69z" fill={SLATE} />
      <path d="M20.5 37v10M33.5 37v10M46.5 37v10M59.5 37v10" stroke-width="1.2" />
    </>
  ),
  Литейная: (
    <>
      <path d="M62 32V15h8v17zM76 32V20h7v12z" fill={BRICK} />
      <path d="M66 11c-4-3 3-5 0-9M79.5 16c-3-3 3-4 0-8" fill="none" stroke="#8A97A6" stroke-width="2.6" />
      <path d="M62 20h8M76 25h7" stroke="#fff" stroke-width="2.6" />
      <path d="M8 58V30l26-12 26 12h28v28z" fill={SLATE} />
      <path d="M22 58V42a12 12 0 0 1 24 0v16z" fill={SAND} />
      <path d="M28 58V46a6 6 0 0 1 12 0v12z" fill={RED} />
      <path d={panes(56, 38, 3, 2, 6, 5, 10, 9)} fill={LIT} stroke-width="1.3" />
    </>
  ),
  Часовая: (
    <>
      <path d="M10 58V36h76v22z" fill={WALL} />
      <path d="M36 58V16h24v42z" fill={SAND} />
      <path d="M33 17L48 1l15 16z" fill={LEAF_2} />
      <circle cx="48" cy="27" r="8" fill="#fff" />
      <path d="M48 22v5l3.5 2.5" fill="none" stroke-width="1.8" />
      <path d={`${panes(15, 42, 2, 1, 6, 8, 10, 0)}${panes(65, 42, 2, 1, 6, 8, 10, 0)}`} fill={GLASS} stroke-width="1.3" />
      <path d="M43 58V46a5 5 0 0 1 10 0v12z" fill={SLATE} />
    </>
  ),
  Садовая: (
    <>
      <path d="M30 58V32h36v26z" fill={WALL} />
      <path d="M25 34L48 14l23 20z" fill={BRICK} />
      <path d="M43 58V44h10v14z" fill={BLUE} />
      <path d={`${panes(34, 39, 1, 1, 6, 7, 0, 0)}${panes(56, 39, 1, 1, 6, 7, 0, 0)}`} fill={LIT} stroke-width="1.3" />
      <Tree x={15} r={11} h={24} fruit />
      <Tree x={82} r={10} h={21} fruit />
    </>
  ),
  Парковая: (
    <>
      <path d="M52 30L40 58M52 30l12 28" fill="none" stroke-width="2.6" />
      <circle cx="52" cy="27" r="22" fill="none" stroke={BLUE} stroke-width="2.6" />
      <path d="M52 5v44M30 27h44M36.5 11.5l31 31M67.5 11.5l-31 31" stroke={BLUE} stroke-width="1.3" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => (
        <circle key={a} cx={52 + 22 * Math.cos((a * Math.PI) / 180)} cy={27 + 22 * Math.sin((a * Math.PI) / 180)} r="3.8" fill={i % 2 ? LIT : RED} stroke-width="1.4" />
      ))}
      <Tree x={12} r={9} h={19} />
      <Tree x={85} r={8} h={16} />
    </>
  ),
  Сосновая: (
    <>
      <Pine x={13} h={38} />
      <Pine x={84} h={42} w={20} />
      <path d="M30 58V38h36v20z" fill="#B9794A" />
      <path d="M25 39l23-18 23 18z" fill={SLATE} />
      <path d="M56 26v-9h6v14" fill={BRICK} />
      <path d="M31 44h35M31 51h35" stroke-width="1" />
      <path d="M36 43h9v8h-9z" fill={LIT} />
      <path d="M52 44h9v14h-9z" fill={WALL} />
      <Pine x={26} h={23} w={13} />
    </>
  ),
};

/** Остальные клетки города. */
const PLACES: Partial<Record<ValleySpace | PlateauSpace, ComponentChildren>> = {
  pay: (
    <>
      <path d="M8 22L48 3l40 19z" fill={WALL} />
      <circle cx="48" cy="14.5" r="4.6" fill={LIT} stroke-width="1.6" />
      <path d="M12 22h72v6H12z" fill="#fff" />
      <path d="M15 28h66v23H15z" fill="#8FB8A2" />
      <path d={panes(17, 28, 5, 1, 7, 23, 13.7, 0)} fill="#fff" />
      <path d="M9 51h78v7H9z" fill={WALL} />
      <path d="M9 54.5h78" stroke-width="1.2" />
    </>
  ),
  want: (
    <>
      <path d="M8 24h80v34H8z" fill={GLASS} />
      <path d="M8 24h80v9H8z" fill="#F08A3C" />
      <path d="M24 33v25M40 33v25M56 33v25M72 33v25" stroke-width="1.3" />
      <path d="M36 42h24v16H36z" fill={LIT} />
      <path d="M48 42v16" stroke-width="1.3" />
      <path d="M38 8h20l2 16H36z" fill={RED} />
      <path d="M43 12V8a5 5 0 0 1 10 0v4" fill="none" />
      <path d="M12 46l5-5M12 54l8-8M76 46l6-6M78 54l6-6" stroke="#fff" stroke-width="1.8" />
    </>
  ),
  market: (
    <>
      <path d="M12 12h72v46H12z" fill={SLATE} />
      <path d="M18 18h60v24H18z" fill="#0F1B2B" />
      <path d="M22 37l10-6 8 4 11-11 8 5 14-9" fill="none" stroke="#5FD08A" stroke-width="2.6" />
      <path d="M67 19.5h6.5V26" fill="none" stroke="#5FD08A" stroke-width="2.6" />
      <path d={`${panes(19, 47, 2, 1, 8, 5, 12, 0)}${panes(57, 47, 2, 1, 8, 5, 12, 0)}`} fill={LIT} stroke-width="1.3" />
      <path d="M43 58V46h10v12z" fill={WALL} />
      <path d="M48 12V3" />
    </>
  ),
  school: (
    <>
      <path d="M8 30h80v28H8z" fill="#E9C46A" />
      <path d="M34 58V20l14-10 14 10v38z" fill={WALL} />
      <path d="M48 10V1h10v5H48" fill={RED} stroke-width="1.6" />
      <circle cx="48" cy="26" r="5" fill="#fff" stroke-width="1.6" />
      <path d="M48 23.5V26l2 1.2" fill="none" stroke-width="1.3" />
      <path d={`${panes(13, 36, 2, 2, 6, 6, 10, 10)}${panes(67, 36, 2, 2, 6, 6, 10, 10)}`} fill={GLASS} stroke-width="1.3" />
      <path d="M41 58V40h14v18z" fill={BLUE} />
      <path d="M48 40v18" stroke-width="1.3" />
    </>
  ),
  rest: (
    <>
      <Tree x={16} r={12} h={28} />
      <Tree x={79} r={11} h={24} />
      <path d="M48 42V20" stroke={WATER} stroke-width="3" />
      <path d="M48 20c-9-2-12 6-12 16M48 20c9-2 12 6 12 16M48 20c-4-1-6 7-6 18M48 20c4-1 6 7 6 18" fill="none" stroke={WATER} stroke-width="2.4" />
      <path d="M30 42h36c0 6-5 9-12 9H42c-7 0-12-3-12-9z" fill={WALL} />
      <path d="M40 58l2-7h12l2 7z" fill={WALL} />
      <path d="M4 58h88" stroke={LEAF_2} stroke-width="3" />
    </>
  ),
  family: (
    <>
      <path d="M18 58V28h42v30z" fill="#F7D6DF" />
      <path d="M13 30L39 9l26 21z" fill="#B0427E" />
      <path d="M39 27.5c-5-5.5-10 1.5 0 7.5 10-6 5-13 0-7.5z" fill={RED} stroke-width="1.5" />
      <path d="M24 42h11v8H24z" fill={LIT} />
      <path d="M43 42h11v16H43z" fill={WALL} />
      <path d="M77 27v22M87 22c0 12-8 12-10 27" fill="none" stroke-width="1.3" />
      <ellipse cx="77" cy="19" rx="6.5" ry="8" fill={LIT} />
      <ellipse cx="88" cy="15" rx="6" ry="7.5" fill={BLUE} />
      <path d="M70 49h13v5a4 4 0 0 1-4 4h-5a4 4 0 0 1-4-4z" fill="#fff" />
    </>
  ),
  storm: (
    <>
      <path d="M30 58V24h34v34z" fill="#8795A6" />
      <path d={panes(36, 30, 3, 3, 6, 5, 8.5, 9)} fill="#2C3A4C" stroke-width="1.3" />
      <path d="M36 30h6v5h-6z" fill={LIT} stroke-width="1.3" />
      <path d="M24 25a7 7 0 0 1 1-13.5A11 11 0 0 1 46 9a8 8 0 0 1 14 2 7 7 0 0 1 8 14z" fill={SLATE} />
      <path d="M76 20l-9 15h7l-5 13 14-18h-7l6-10z" fill={LIT} />
      <path d="M9 47h14v11H9z" fill="#D9A766" />
      <path d="M9 47l3-4h14l-3 4M13 43v-5h5v5" fill={WALL} stroke-width="1.5" />
    </>
  ),
};

/** Имущество на карточках сделок. */
const ASSETS: Record<AssetKind, ComponentChildren> = {
  garage: (
    <>
      <path d="M12 58V24h72v34z" fill="#9AA8B7" />
      <path d="M8 18h80v8H8z" fill={SLATE} />
      <path d="M20 34h34v24H20z" fill="#fff" />
      <path d="M20 40h34M20 46h34M20 52h34" stroke-width="1.3" />
      <path d="M62 36h14v22H62z" fill={BLUE} />
      <path d="M73 47h.1" stroke-width="3" />
    </>
  ),
  studio: (
    <>
      <path d="M28 58V6h40v52z" fill={WALL} />
      <path d="M24 3h48v5H24z" fill={SLATE} />
      <path d={panes(34, 13, 3, 3, 7, 7, 10.5, 11)} fill={GLASS} stroke-width="1.3" />
      <path d="M44.5 24h7v7h-7z" fill={LIT} />
      <path d="M43 58V47h10v11z" fill={BRICK} />
      <Tree x={14} r={9} h={19} />
      <Tree x={82} r={8} h={16} />
    </>
  ),
  flat: (
    <>
      <path d="M16 58V8h64v50z" fill="#E7B58C" />
      <path d="M12 4h72v6H12z" fill={BRICK} />
      <path d={panes(23, 15, 5, 3, 7, 7, 10.8, 11)} fill={GLASS} stroke-width="1.3" />
      <path d={panes(33.8, 26, 2, 1, 7, 7, 10.8, 0)} fill={LIT} stroke-width="1.3" />
      <path d="M32 34h21v3.5H32z" fill="#fff" stroke-width="1.3" />
      <path d="M43 58V48h10v10z" fill={SLATE} />
    </>
  ),
  house: (
    <>
      <path d="M22 58V30h48v28z" fill={WALL} />
      <path d="M16 32L46 9l30 23z" fill={BRICK} />
      <path d="M60 19V9h7v15" fill={SLATE} />
      <path d="M41 24a5 5 0 0 1 10 0z" fill={GLASS} stroke-width="1.5" />
      <path d={`${panes(28, 38, 1, 1, 9, 9, 0, 0)}${panes(56, 38, 1, 1, 9, 9, 0, 0)}`} fill={LIT} stroke-width="1.5" />
      <path d="M41 58V42h10v16z" fill={LEAF_2} />
      <Tree x={85} r={8} h={17} />
      <path d="M4 58V50M10 58V50M16 58V50M2 53.5h18" stroke-width="2" />
    </>
  ),
  land: (
    <>
      <path d="M4 58c8-9 22-12 42-11s38 4 46 11z" fill="#9CC96B" />
      <path d="M36 50V33M60 50V33" stroke-width="2.6" />
      <path d="M26 14h44v21H26z" fill="#fff" />
      <path d="M32 21h32M32 28h20" stroke={BLUE} stroke-width="3" />
      <path d="M8 57V47M18 54V44M78 54V44M88 57V47" stroke-width="2.4" />
      <path d="M6 50l14-3M76 47l14 3" stroke="#F08A3C" stroke-width="2.4" />
    </>
  ),
  building: (
    <>
      <path d="M12 58V14h72v44z" fill={SAND} />
      <path d="M8 9h80v6H8z" fill="#fff" />
      <path d="M36 9l12-7 12 7z" fill="#fff" />
      <path d={panes(18, 19, 6, 2, 6, 8, 10.8, 13)} fill={GLASS} stroke-width="1.3" />
      <path d={`${panes(28.8, 19, 1, 1, 6, 8, 0, 0)}${panes(61.2, 32, 1, 1, 6, 8, 0, 0)}`} fill={LIT} stroke-width="1.3" />
      <path d="M12 43h72" stroke-width="1.5" />
      <path d="M43 58V47a5 5 0 0 1 10 0v11z" fill={BRICK} />
      <path d={`${panes(18, 47, 2, 1, 8, 7, 12, 0)}${panes(58, 47, 2, 1, 8, 7, 12, 0)}`} fill={GLASS} stroke-width="1.3" />
    </>
  ),
  shop: (
    <>
      <path d="M14 58V8h68v50z" fill="#A9C7B2" />
      <path d={panes(22, 13, 4, 1, 8, 8, 14.6, 0)} fill={GLASS} stroke-width="1.3" />
      <path d="M10 26h76v7H10z" fill={SLATE} />
      <path d="M28 29.5h40" stroke="#fff" stroke-width="2.4" />
      <path d="M20 40h34v13H20z" fill={LIT} />
      <path d="M61 39h14v19H61z" fill={WALL} />
      <Awning x={17} y={33} n={9} w={7} color={BLUE} />
    </>
  ),
  kiosk: (
    <>
      <path d="M26 58V24h44v34z" fill="#F08A3C" />
      <path d="M20 12h56l-4 9H24z" fill={WALL} />
      <path d="M32 30h32v14H32z" fill={LIT} />
      <path d="M29 44h38v4H29z" fill="#fff" />
      <Awning x={23} y={20} n={7} w={7.1} color={RED} />
      <path d="M38 44v-5h4v5M46 44v-7h5v7" fill={BLUE} stroke-width="1.3" />
      <path d="M84 58V38M80 38h8" stroke-width="2.4" />
      <path d="M78 30h12l-2 8h-8z" fill={LEAF} />
    </>
  ),
  business: (
    <>
      <path d="M8 58V32h34v26z" fill={BRICK} />
      <path d={panes(14, 38, 2, 1, 8, 7, 13, 0)} fill={LIT} stroke-width="1.3" />
      <path d="M42 58V6h40v52z" fill={BLUE} />
      <path d={panes(48, 12, 3, 4, 7, 6, 10.5, 9)} fill={GLASS} stroke-width="1.3" />
      <path d={`${panes(58.5, 12, 1, 1, 7, 6, 0, 0)}${panes(48, 30, 1, 1, 7, 6, 0, 0)}`} fill={LIT} stroke-width="1.3" />
      <path d="M56 58V49h12v9z" fill={WALL} />
      <path d="M62 6V1" />
    </>
  ),
};

const Scene = ({ children, class: cls }: { children: ComponentChildren; class?: string }) => (
  <svg class={`scene ${cls ?? ''}`} viewBox="0 0 96 60" fill="none" stroke={INK} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    {children}
  </svg>
);

export const StreetView = ({ name }: { name: string }) => <Scene>{STREETS[name]}</Scene>;
export const AssetView = ({ kind }: { kind: AssetKind }) => <Scene class="asset-view">{ASSETS[kind]}</Scene>;
export const PlaceView = ({ space }: { space: ValleySpace | PlateauSpace }) => (PLACES[space] ? <Scene>{PLACES[space]}</Scene> : null);
export const hasPlace = (space: ValleySpace | PlateauSpace) => !!PLACES[space];

// ─── Название игры ───────────────────────────────────────────────────────────

/** Буквы слова «Мегаполис» стоят как дома: ширина штриха одна, высота у каждой своя, «А» выше всех. */
const LETTERS: [width: number, height: number, draw: (w: number, h: number, t: number) => string][] = [
  [46, 62, (w, h, t) => `M0 0V${-h}H${t}L${w / 2} ${-h + 25}L${w - t} ${-h}H${w}V0H${w - t}V${-h + 20}L${w / 2} ${-h + 43}L${t} ${-h + 20}V0Z`],
  [32, 72, (w, h, t) => `M0 0V${-h}H${w}V${-h + t}H${t}V${-h / 2 - t / 2}H${w - 4}V${-h / 2 + t / 2}H${t}V${-t}H${w}V0Z`],
  [30, 64, (w, h, t) => `M0 0V${-h}H${w}V${-h + t}H${t}V0Z`],
  [52, 104, (w, h, t) => `M0 0L${w / 2 - 6} ${-h}H${w / 2 + 6}L${w} 0H${w - t - 1}L${w - t - 4.5} ${-18}H${t + 4.5}L${t + 1} 0ZM${t + 6.5} ${-29}H${w - t - 6.5}L${w / 2} ${-h + 26}Z`],
  [38, 80, (w, h, t) => `M0 0V${-h}H${w}V0H${w - t}V${-h + t}H${t}V0Z`],
  [38, 68, (w, h, t) => `M0 -7L7 0H${w - 7}L${w} -7V${-h + 7}L${w - 7} ${-h}H7L0 ${-h + 7}ZM${t} ${-t}V${-h + t}H${w - t}V${-t}Z`],
  [41, 76, (w, h, t) => `M0 0L7 ${-h}H${w}V0H${w - t}V${-h + t}H${t + 6}L${t} 0Z`],
  [40, 62, (w, h, t) => `M0 0V${-h}H${t}V${-t - 11}L${w - t} ${-h}H${w}V0H${w - t}V${-h + t + 11}L${t} 0Z`],
  [32, 70, (w, h, t) => `M0 0V${-h}H${w}V${-h + t}H${t}V${-t}H${w}V0Z`],
];
const GAP = 7;
const STROKE = 12;
const WORD = LETTERS.reduce((s, [w]) => s + w + GAP, -GAP);
const FLAG_X = LETTERS.slice(0, 3).reduce((s, [w]) => s + w + GAP, 0) + 26;
let pen = 0;
const WORD_PATHS = LETTERS.map(([w, h, draw]) => {
  const x = pen;
  pen += w + GAP;
  return { x, d: draw(w, h, STROKE) };
});

export function Wordmark() {
  return (
    <h1 class="wordmark" aria-label="Мегаполис">
      <svg viewBox={`-2 -126 ${WORD + 4} 128`} aria-hidden="true">
        {WORD_PATHS.map((l) => (
          <path key={l.x} d={l.d} transform={`translate(${l.x} 0)`} fill="currentColor" fill-rule="evenodd" />
        ))}
        <path d={`M${FLAG_X - 1.5} -104v-20h3v20z`} fill="currentColor" />
        <path d={`M${FLAG_X + 1.5} -124l20 6.5-20 6.5z`} fill={RED} />
      </svg>
    </h1>
  );
}

// ─── Небо и силуэт города ────────────────────────────────────────────────────

/** Дальние дома за карточками. Одна фигура на всю ширину, полупрозрачная: подходит к любой погоде. */
const FAR = 'M0 200V120h40V92h34v28h18V70h10V54h22v16h10v62h26V104h44v34h16V40l17-22 17 22v92h20V86h48v40h14V60h8V44h28v16h8v70h30V98h38v30h20V34h9V14h6v20h9v94h22V76h44v44h16V100h40v32h16V62l20-14 20 14v66h24V90h46v30h18V112H800v88z';
export const Skyline = () => (
  <svg class="far" viewBox="0 0 800 200" aria-hidden="true">
    <path d={FAR} />
  </svg>
);
