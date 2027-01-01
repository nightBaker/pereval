/** Рисует местность для экрана ТВ: рельеф, лес, воду и городок. npx tsx scripts/map.ts */
import { contours } from 'd3-contour';
import fs from 'node:fs';
import { MAP_H, MAP_W, PLATEAU_POINTS, VALLEY_POINTS, type Point } from '../src/shared/track.ts';

const STEP = 7;
// Запас по краям, чтобы горизонтали уходили за обрез листа, а не замыкались вдоль него.
const PAD = 6;
const nx = Math.ceil(MAP_W / STEP) + PAD * 2;
const ny = Math.ceil(MAP_H / STEP) + PAD * 2;

const hash = (x: number, y: number, k: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2147483647 ^ 99194853);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
function noise(x: number, y: number, k: number): number {
  const [xi, yi] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(x - xi), smooth(y - yi)];
  const a = hash(xi, yi, k) * (1 - u) + hash(xi + 1, yi, k) * u;
  const b = hash(xi, yi + 1, k) * (1 - u) + hash(xi + 1, yi + 1, k) * u;
  return a * (1 - v) + b * v;
}
const fbm = (x: number, y: number, k: number) => noise(x, y, k) * 0.55 + noise(x * 2.1, y * 2.1, k + 1) * 0.28 + noise(x * 4.3, y * 4.3, k + 2) * 0.17;
const bump = (x: number, y: number, cx: number, cy: number, r: number, squash = 1) => Math.exp(-(((x - cx) / r) ** 2 + ((y - cy) / (r * squash)) ** 2));

// ─── Рельеф ──────────────────────────────────────────────────────────────────

const riverY = (x: number) => 790 + Math.sin(x / 150) * 34 + Math.sin(x / 61) * 12;

function height(x: number, y: number): number {
  // Долина внизу, подъём к плато, край плато примерно на y = 470.
  const climb = 1 / (1 + Math.exp((y - 478 - Math.sin(x / 130) * 16) / 26));
  let h = 6 + climb * 46;
  h += fbm(x / 210, y / 210, 11) * 26;
  h += bump(x, y, 690, 235, 300, 0.42) * 16;
  h += bump(x, y, 1330, 60, 190) * 20 + bump(x, y, 40, 60, 170) * 18;
  h += bump(x, y, 40, 1040, 200) * 15 + bump(x, y, 1370, 1030, 190) * 17;
  h += bump(x, y, 1340, 560, 120) * 10 + bump(x, y, 60, 560, 110) * 9;
  // Седловина перевала.
  h -= bump(x, y, 690, 470, 70, 1.3) * 13;
  const d = Math.abs(y - riverY(x));
  h -= Math.exp(-((d / 62) ** 2)) * 9 * (1 - climb);
  return h;
}

const grid = (f: (x: number, y: number) => number) => {
  const a = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) a[j * nx + i] = f((i - PAD) * STEP, (j - PAD) * STEP);
  return a;
};
const toMap = ([x, y]: number[]): Point => [(x - 0.5 - PAD) * STEP, (y - 0.5 - PAD) * STEP];
const fmt = (n: number) => String(Math.round(n * 10) / 10);

function ringPath(ring: number[][]): string {
  // Точек больше, чем видно глазу: берём каждую вторую и сглаживаем квадратичными кривыми.
  const pts = ring.slice(0, -1).filter((_, i) => i % 2 === 0).map(toMap);
  if (pts.length < 4) return '';
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[pts.length - 1], pts[0]);
  let d = `M${fmt(start[0])} ${fmt(start[1])}`;
  for (let i = 0; i < pts.length; i++) {
    const m = mid(pts[i], pts[(i + 1) % pts.length]);
    d += `Q${fmt(pts[i][0])} ${fmt(pts[i][1])} ${fmt(m[0])} ${fmt(m[1])}`;
  }
  return d + 'Z';
}
const area = (values: Float64Array, level: number) => contours().size([nx, ny]).smooth(true).contour(Array.from(values), level).coordinates.flat().map(ringPath).join('');

const H = grid(height);
const levels = Array.from({ length: 26 }, (_, i) => 6 + i * 3.4);

// ─── Растительность ──────────────────────────────────────────────────────────

const forest = grid((x, y) => fbm(x / 170 + 9, y / 150, 41) + (y < 470 ? 0.02 : -0.03) - bump(x, y, 700, 790, 360, 0.34) * 0.32);
const field = grid((x, y) => fbm(x / 230 + 3, y / 170 + 5, 77) - (y < 500 ? 0.16 : 0) + bump(x, y, 700, 800, 420, 0.4) * 0.1 - bump(x, y, 1210, 450, 160) * 0.2);

// ─── Вода ────────────────────────────────────────────────────────────────────

const river: Point[] = [];
for (let x = -20; x <= MAP_W + 20; x += 20) river.push([x, riverY(x)]);
const poly = (pts: Point[]) => {
  let d = `M${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) d += `Q${fmt(pts[i][0])} ${fmt(pts[i][1])} ${fmt((pts[i][0] + pts[i + 1][0]) / 2)} ${fmt((pts[i][1] + pts[i + 1][1]) / 2)}`;
  const last = pts[pts.length - 1];
  return d + `L${fmt(last[0])} ${fmt(last[1])}`;
};
function lake(cx: number, cy: number, rx: number, ry: number, k: number): string {
  const pts: number[][] = [];
  for (let i = 0; i <= 48; i++) {
    const a = ((i % 48) / 48) * Math.PI * 2;
    const r = 0.8 + fbm(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + 5, k) * 0.45;
    pts.push([(cx + Math.cos(a) * rx * r) / STEP + 0.5 + PAD, (cy + Math.sin(a) * ry * r) / STEP + 0.5 + PAD]);
  }
  return ringPath(pts);
}
const lakes = [lake(1010, 790, 92, 46, 5), lake(1010, 236, 66, 30, 8)];

// ─── Городок ─────────────────────────────────────────────────────────────────

const houses: string[] = [];
const near = (x: number, y: number, pts: Point[], r: number) => pts.some(([a, b]) => Math.hypot(a - x, b - y) < r);
for (let row = 0; row < 7; row++) {
  for (let col = 0; col < 22; col++) {
    const r = hash(col, row, 501);
    if (r < 0.34) continue;
    const x = 300 + col * 25 + (row % 2) * 8 + hash(col, row, 502) * 7;
    const y = 664 + row * 34 + hash(col, row, 503) * 8 + Math.sin(x / 90) * 8;
    if (Math.abs(y - riverY(x)) < 26 || near(x, y, VALLEY_POINTS, 52)) continue;
    const w = 7 + hash(col, row, 504) * 11;
    const h = 6 + hash(col, row, 505) * 7;
    houses.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" transform="rotate(${fmt(Math.sin(x / 90) * 10)} ${fmt(x)} ${fmt(y)})"/>`);
  }
}

// ─── Мелочи: камни, обрывы, болото ───────────────────────────────────────────

const stones: string[] = [];
const cliffs: string[] = [];
for (let i = 0; i < 520; i++) {
  const x = hash(i, 1, 601) * MAP_W;
  const y = hash(i, 2, 602) * MAP_H;
  if (near(x, y, VALLEY_POINTS, 46) || near(x, y, PLATEAU_POINTS, 46) || Math.hypot((x - 1010) / 80, (y - 236) / 42) < 1) continue;
  const gx = height(x + 4, y) - height(x - 4, y);
  const gy = height(x, y + 4) - height(x, y - 4);
  const slope = Math.hypot(gx, gy);
  if (slope > 3.1 && cliffs.length < 46) {
    const a = Math.atan2(gy, gx) + Math.PI / 2;
    const len = 13 + hash(i, 3, 603) * 16;
    const [dx, dy] = [Math.cos(a) * len, Math.sin(a) * len];
    let d = `M${fmt(x - dx / 2)} ${fmt(y - dy / 2)}L${fmt(x + dx / 2)} ${fmt(y + dy / 2)}`;
    for (let k = 0; k <= 3; k++) {
      const [px, py] = [x - dx / 2 + (dx * k) / 3, y - dy / 2 + (dy * k) / 3];
      d += `M${fmt(px)} ${fmt(py)}l${fmt((-gx / slope) * 6)} ${fmt((-gy / slope) * 6)}`;
    }
    cliffs.push(d);
  } else if (y < 520 && stones.length < 60 && hash(i, 4, 604) > 0.45) stones.push(`<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(1.6 + hash(i, 5, 605) * 1.8)}"/>`);
}
const marsh: string[] = [];
for (let i = 0; i < 11; i++) {
  const y = 846 + i * 7;
  const half = Math.sqrt(Math.max(0, 1 - ((i - 5) / 5.6) ** 2)) * 78;
  const shift = (hash(i, 9, 701) - 0.5) * 18;
  marsh.push(`M${fmt(1160 - half + shift)} ${y}H${fmt(1160 + half + shift)}`);
}

// ─── Дороги ──────────────────────────────────────────────────────────────────

const road = poly([[-20, 880], [120, 866], [300, 846], [470, 850], [640, 842], [820, 868], [980, 880], [1130, 940], [1260, 820], [1420, 800]]);
const track = poly([[640, 842], [610, 740], [640, 650], [690, 540], [668, 500], [700, 468], [684, 430], [720, 340], [680, 250], [760, 190]]);
const path2 = poly([[684, 430], [560, 300], [420, 230], [300, 250]]);
const path3 = poly([[700, 300], [860, 290], [1000, 306], [1100, 280], [1180, 230]]);

const contour = (i: number) => area(H, levels[i]);
const thin = levels.map((_, i) => (i % 5 === 2 ? '' : contour(i))).join('');
const thick = levels.map((_, i) => (i % 5 === 2 ? contour(i) : '')).join('');
const north = Array.from({ length: 7 }, (_, i) => `M${100 + i * 200} 0V${MAP_H}`).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAP_W} ${MAP_H}" width="${MAP_W}" height="${MAP_H}">
<rect width="${MAP_W}" height="${MAP_H}" fill="#F3F7EF"/>
<path d="${area(field, 0.56)}" fill="#FFE2A0"/>
<path d="${area(field, 0.66)}" fill="#FFCB5C"/>
<path d="${area(forest, 0.53)}" fill="#CDEBC6"/>
<path d="${area(forest, 0.61)}" fill="#9AD8A8"/>
<path d="${area(forest, 0.7)}" fill="#5FBE8B"/>
<g fill="none" stroke="#C2702F" stroke-linejoin="round"><path d="${thin}" stroke-width="1.15" opacity=".72"/><path d="${thick}" stroke-width="2.3" opacity=".78"/></g>
<path d="${marsh.join('')}" stroke="#3FA9D8" stroke-width="2.2" stroke-linecap="round"/>
<path d="${poly(river)}" fill="none" stroke="#1B6FA8" stroke-width="15"/><path d="${poly(river)}" fill="none" stroke="#6CCBF2" stroke-width="11.5"/>
<path d="${lakes.join('')}" fill="#6CCBF2" stroke="#1B6FA8" stroke-width="2"/>
<path d="${road}" fill="none" stroke="#1B2430" stroke-width="7.5"/><path d="${road}" fill="none" stroke="#E7B48A" stroke-width="4.5"/>
<path d="${track}${path2}${path3}" fill="none" stroke="#1B2430" stroke-width="2.6" stroke-dasharray="11 6"/>
<path d="${cliffs.join('')}" fill="none" stroke="#1B2430" stroke-width="1.7"/>
<g fill="#1B2430">${stones.join('')}</g>
<g fill="#39424E">${houses.join('')}</g>
<path d="${north}" stroke="#2F86C4" stroke-width="1" opacity=".4"/>
</svg>`;

fs.mkdirSync('assets', { recursive: true });
fs.writeFileSync('assets/map.svg', svg);
console.log(`assets/map.svg: ${(svg.length / 1024).toFixed(0)} КБ, домов ${houses.length}, обрывов ${cliffs.length}`);
const gaps = (pts: Point[]) => pts.map((p, i) => Math.hypot(p[0] - pts[(i + 1) % pts.length][0], p[1] - pts[(i + 1) % pts.length][1]));
console.log('шаг долины', Math.min(...gaps(VALLEY_POINTS)).toFixed(0), 'шаг плато', Math.min(...gaps(PLATEAU_POINTS)).toFixed(0));
