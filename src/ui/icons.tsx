import {
  Baby, BadgePercent, Bike, BookOpen, Bot, BriefcaseBusiness, Building2, Calculator, Camera, CarFront, ChevronLeft, ChevronRight, CircleHelp, CloudFog,
  CloudLightning, CloudRain, CodeXml, Coins, CookingPot, Crown, Factory, Flag, Gavel, Gift, GraduationCap, HandHeart, Handshake, House, KeyRound, LandPlot,
  LogOut, Megaphone, Minus, Mountain, MountainSnow, Percent, Plug, Plus, Scale, SearchCheck, ShieldCheck, ShoppingBag, Snowflake, Stethoscope, Store, Sun,
  Tent, ThermometerSun, TrendingUp, Tv, Volume2, VolumeX, Wallet, Warehouse, Wifi, WifiOff, Wind, Wrench, X,
} from 'lucide-preact';
import type { AssetKind, PlateauSpace, ValleySpace, WeatherId } from '../shared/types.ts';

export {
  BadgePercent, Bot, ChevronLeft, ChevronRight, CircleHelp, Coins, Crown, Flag, Gavel, HandHeart, Handshake, LogOut, Minus, Mountain, Percent, Plus, ShieldCheck,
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

/** Цвет знака на карте: по смыслу пункта. */
export const SPACE_COLORS: Record<ValleySpace | PlateauSpace, string> = {
  pay: '#12804A', deal: '#A0148E', want: '#D94A00', market: '#1467C8', school: '#1B2430', rest: '#12804A', family: '#1B2430', storm: '#C8193C',
  income: '#12804A', peak: '#A0148E', project: '#1467C8', event: '#D94A00', slide: '#C8193C', audit: '#C8193C', fund: '#12804A',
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

/** Флажок игрока: квадрат контрольного пункта, разделённый по диагонали. */
export function Prism(props: { color: string; ink?: string; name: string }) {
  return (
    <span class="prism" style={{ '--c': props.color, '--i': props.ink ?? '#fff' }}>
      <span class="prism-letter">{Array.from(props.name)[0]?.toUpperCase()}</span>
    </span>
  );
}
