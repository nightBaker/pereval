/** Шрифты игры: какие начертания и наборы знаков берём из пакетов и как они называются в стилях. */
import fs from 'node:fs';

const FONTS = [
  ['overpass', 800, [['cyrillic', 'cyr'], ['latin', 'lat'], ['latin-ext', 'cur']]],
  ['golos-text', 400, [['cyrillic', 'cyr'], ['latin', 'lat']]],
  ['golos-text', 600, [['cyrillic', 'cyr'], ['latin', 'lat']]],
];
const short = (pkg) => pkg.split('-')[0];

/** Имя файла в стилях и где лежит оригинал. */
export const fontFiles = FONTS.flatMap(([pkg, weight, sets]) => sets.map(([set, tag]) => ({ name: `${short(pkg)}-${weight}-${tag}`, file: `node_modules/@fontsource/${pkg}/files/${pkg}-${set}-${weight}-normal.woff2` })));

export function copyFonts(out) {
  fs.mkdirSync(out, { recursive: true });
  for (const f of fontFiles) fs.copyFileSync(f.file, `${out}/${f.name}.woff2`);
  for (const pkg of new Set(FONTS.map(([p]) => p))) fs.copyFileSync(`node_modules/@fontsource/${pkg}/LICENSE`, `${out}/${short(pkg)}-LICENSE.txt`);
}
