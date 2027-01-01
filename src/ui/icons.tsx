import {
  Baby, BadgePercent, Bike, BookOpen, Bot, BriefcaseBusiness, Building2, Calculator, Camera, CarFront, ChevronLeft, ChevronRight, CircleHelp, CloudFog,
  CloudLightning, CloudRain, CodeXml, Coins, CookingPot, Crown, Dices, Factory, Flag, Gavel, Gift, GraduationCap, HandHeart, Handshake, House, KeyRound, LandPlot,
  LogOut, Maximize, Megaphone, Minus, Mountain, MountainSnow, Percent, Plug, Plus, Scale, SearchCheck, ShieldCheck, ShoppingBag, Snowflake, Stethoscope, Store, Sun,
  Tent, ThermometerSun, TrendingUp, Tv, Volume2, VolumeX, Wallet, Warehouse, Wifi, WifiOff, Wind, Wrench, X,
} from 'lucide-preact';
import { PLAYER_COLORS } from '../shared/data.ts';
import type { AssetKind, PlateauSpace, ValleySpace, WeatherId } from '../shared/types.ts';

export {
  BadgePercent, Bot, ChevronLeft, ChevronRight, CircleHelp, Coins, Crown, Dices, Flag, Gavel, HandHeart, Handshake, LogOut, Maximize, Minus, Mountain, Percent, Plus, ShieldCheck,
  ShoppingBag, TrendingUp, Tv, Volume2, VolumeX, Wallet, Wifi, WifiOff, X,
};

type Icon = typeof Flag;

/** Пиктограмма зуба: в наборе Lucide её нет. */
const Tooth = ((props: { size?: number | string; class?: string; strokeWidth?: number | string }) => (
  <svg width={props.size ?? 24} height={props.size ?? 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={props.strokeWidth ?? 2} stroke-linecap="round" stroke-linejoin="round" class={props.class}>
    <path d="M12 5.5C10.6 4.2 8.9 3.4 7.3 3.6 4.7 3.9 3.4 6.1 3.7 8.8c.2 2 1.2 3.1 1.5 5.1.3 2.3.6 6.6 2.5 6.6 1.9 0 1.7-5.5 4.3-5.5s2.4 5.5 4.3 5.5c1.9 0 2.2-4.3 2.5-6.6.3-2 1.3-3.1 1.5-5.1.3-2.7-1-4.9-3.6-5.2-1.6-.2-3.3.6-4.7 1.9z" />
  </svg>
)) as unknown as Icon;

export const SPACE_ICONS: Record<ValleySpace | PlateauSpace, Icon> = {
  pay: Wallet, deal: Handshake, want: ShoppingBag, market: Store, school: GraduationCap, rest: Tent, family: Baby, storm: CloudLightning,
  income: Coins, peak: Mountain, project: Factory, event: Megaphone, slide: MountainSnow, audit: SearchCheck, fund: HandHeart,
};

/** Цвет знака на клетке: по смыслу. */
export const SPACE_COLORS: Record<ValleySpace | PlateauSpace, string> = {
  pay: '#0F7A4C', deal: '#1F5FAF', want: '#C94A06', market: '#1B7FA6', school: '#7A3FA0', rest: '#0F7A4C', family: '#B0427E', storm: '#A8182B',
  income: '#0F7A4C', peak: '#A8700A', project: '#1F5FAF', event: '#C94A06', slide: '#A8182B', audit: '#A8182B', fund: '#7A3FA0',
};

export const WEATHER_ICONS: Record<WeatherId, Icon> = {
  clear: Sun, tailwind: Wind, fog: CloudFog, ice: Snowflake, thaw: Percent, rain: CloudRain, heat: ThermometerSun,
};

export const PROFESSION_ICONS: Record<string, Icon> = {
  courier: Bike, medic: Stethoscope, teacher: BookOpen, electrician: Plug, cook: CookingPot, photographer: Camera, accountant: Calculator, realtor: KeyRound,
  engineer: Wrench, developer: CodeXml, lawyer: Scale, dentist: Tooth,
};

export const ASSET_ICONS: Record<AssetKind, Icon> = {
  garage: Warehouse, studio: House, flat: House, house: House, land: LandPlot, building: Building2, shop: Store, kiosk: Store, business: BriefcaseBusiness,
};

export const PEAK_ICONS = { mountain: Mountain, gift: Gift, car: CarFront };

/** Силуэты фишек, сетка 24 × 24. Вырезы внутри получаются правилом evenodd. */
const PIECES: Record<(typeof PLAYER_COLORS)[number]['piece'], string> = {
  mug: 'M3 5h13.5v1.8H18a4.2 4.2 0 0 1 0 8.4h-2.1A5 5 0 0 1 11.2 18H8.3A5.3 5.3 0 0 1 3 12.7zM16.5 9v4H18a2 2 0 0 0 0-4zM2.5 19.6h14.5v2H2.5z',
  boat: 'M12.6 2v13.4H3.8zM14.2 5.4l6.4 10h-6.4zM2.6 17h18.8l-3.2 4.8H5.8z',
  pine: 'M12 1.6l5.2 6.2h-2.6l5 5.4h-3l5 5.6h-8V22h-3.2v-3.2h-8l5-5.6h-3l5-5.4H6.8z',
  bulb: 'M12 1.8a7.4 7.4 0 0 1 4.3 13.4V17H7.7v-1.8A7.4 7.4 0 0 1 12 1.8zM7.9 18.2h8.2V20H7.9zM9.6 21h4.8v1.6H9.6z',
  tram: 'M8.4 1.6h7.2v1.6h-2.7v1.2H18a2 2 0 0 1 2 2v11.4a2 2 0 0 1-2 2h-.8l1.6 2.6h-2.5l-1.5-2.6H9.2l-1.5 2.6H5.2l1.6-2.6H6a2 2 0 0 1-2-2V6.4a2 2 0 0 1 2-2h5.1V3.2H8.4zM6.2 7v5.6h4.9V7zM12.9 7v5.6h4.9V7zM8 14.9a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM16 14.9a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  rocket: 'M12 1.2c3.9 3 5.3 7.2 4.8 11.6l3.4 3.9v4.5l-5-3.1H8.8l-5 3.1v-4.5l3.4-3.9C6.7 8.4 8.1 4.2 12 1.200zM12 7a2.3 2.3 0 1 0 0 4.600A2.3 2.3 0 0 0 12 7zM9.8 19.400h4.400L12 23.200z',
  umbrella: 'M11 1.600h2v1.300a9.8 9.8 0 0 1 8.9 9.700c-1.8-1.7-3.8-1.7-5.4 0-1-1.2-2.2-1.7-3.5-1.500v7.800a3.3 3.3 0 0 1-6.6 0h2a1.3 1.3 0 0 0 2.6 0v-7.800c-1.3-.2-2.5.3-3.5 1.5-1.6-1.7-3.6-1.7-5.4 0A9.8 9.8 0 0 1 11 2.900z',
  key: 'M7.2 5.800a6.2 6.2 0 0 1 5.9 4.300H22.600v4.200h-2.400v3.300h-3.900v-3.300h-3.300A6.2 6.2 0 1 1 7.2 5.800zM7.2 9.800a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.600z',
};

/** Фишка игрока: толстый жетон своего цвета со своим силуэтом. */
export function Piece({ color }: { color: number }) {
  const c = PLAYER_COLORS[color];
  return (
    <span class="piece" style={{ '--c': c.hex, color: c.ink }}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={PIECES[c.piece]} fill="currentColor" fill-rule="evenodd" />
      </svg>
    </span>
  );
}

/** Знак игры: два дома, чьи крыши складываются в горный перевал. */
export function Mark({ class: cls }: { class?: string }) {
  return (
    <svg class={cls} viewBox="0 0 64 48" aria-hidden="true">
      <path d="M2 46V27L20 7l18 20v19z" fill="#F7F3E3" stroke="#14201A" stroke-width="3" stroke-linejoin="round" />
      <path d="M26 46V31L43 15l19 16v15z" fill="#F7F3E3" stroke="#14201A" stroke-width="3" stroke-linejoin="round" />
      <path d="M20 3L1 25l4.5 3.500L20 12l14.5 16.500L39 25z" fill="#C8202F" stroke="#14201A" stroke-width="2.6" stroke-linejoin="round" />
      <path d="M43 11L24.5 29l4.2 3.500L43 19l15 13 4.5-3.500z" fill="#1B7A4E" stroke="#14201A" stroke-width="2.6" stroke-linejoin="round" />
      <path d="M15.5 46v-9h8v9M39 46v-8h8v8" fill="#14201A" />
    </svg>
  );
}

/** Домик за недвижимость и контора за бизнес: стоят рядом с именем владельца. */
export function Building({ group, part }: { group: 'estate' | 'business'; part?: boolean }) {
  const [width, whole, half, fill] = group === 'estate' ? [24, 'M2 11.5L12 3l10 8.5V21H2z', 'M12 3v18H2v-9.5z', '#1F8A55'] : [30, 'M2 9l7-5h12l7 5v12H2z', 'M15 4v17H2V9l7-5z', '#C8202F'];
  return (
    <svg class="building" viewBox={`0 0 ${width} 24`} aria-hidden="true">
      <path d={whole} fill={part ? '#fff' : fill} />
      {part && <path d={half} fill={fill} />}
      <path d={whole} fill="none" stroke="#14201A" stroke-width="2" stroke-linejoin="round" />
    </svg>
  );
}
