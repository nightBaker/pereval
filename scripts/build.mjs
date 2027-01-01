/** Собирает сервер и страницы в dist. npm run build, с --watch пересобирает при изменениях. */
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const watch = process.argv.includes('--watch');
const out = 'dist/public';
fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync(`${out}/fonts`, { recursive: true });

for (const [pkg, short, weights] of [['sofia-sans-extra-condensed', 'sofia', [700, 900]], ['golos-text', 'golos', [400, 600]]]) {
  for (const w of weights) {
    for (const [set, tag] of [['cyrillic', 'cyr'], ['latin', 'lat']]) fs.copyFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-${set}-${w}-normal.woff2`, `${out}/fonts/${short}-${w}-${tag}.woff2`);
  }
  fs.copyFileSync(`node_modules/@fontsource/${pkg}/LICENSE`, `${out}/fonts/${short}-LICENSE.txt`);
}
fs.copyFileSync('assets/map.svg', `${out}/map.svg`);
fs.copyFileSync('assets/icon.svg', `${out}/icon.svg`);

// Лицензии всего, что попало в сборку.
const used = ['preact', 'ws', 'qrcode-generator', 'lucide-preact'];
const license = (pkg) => {
  const file = fs.readdirSync(`node_modules/${pkg}`).find((f) => /^licen[sc]e/i.test(f));
  const text = file ? fs.readFileSync(`node_modules/${pkg}/${file}`, 'utf8') : JSON.parse(fs.readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).license;
  return `${pkg}\n${'='.repeat(pkg.length)}\n\n${text.trim()}\n`;
};
fs.writeFileSync('dist/LICENSES.txt', used.map(license).join('\n\n'));

const page = (name, title, viewport) => `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="viewport" content="${viewport}">
<meta name="theme-color" content="#ffffff">
<meta name="description" content="Перевал: игра о деньгах и свободе. Карта на телевизоре, ходы на телефонах.">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/${name}.css">
</head>
<body>
<div id="app"></div>
<noscript>Для игры нужен JavaScript.</noscript>
<script src="/${name}.js"></script>
</body>
</html>
`;
fs.writeFileSync(`${out}/tv.html`, page('tv', 'Перевал', 'width=device-width, initial-scale=1'));
fs.writeFileSync(`${out}/phone.html`, page('phone', 'Перевал', 'width=device-width, initial-scale=1, viewport-fit=cover'));

const web = { bundle: true, minify: !watch, jsx: 'automatic', jsxImportSource: 'preact', external: ['*.woff2', '*.svg'], loader: { '.mp4': 'dataurl' }, legalComments: 'none', logLevel: 'info', format: 'iife', charset: 'utf8' };
const jobs = [
  // Браузеры телевизоров отстают на годы: собираем под Chromium 63.
  { ...web, entryPoints: { tv: 'src/tv/main.tsx' }, outdir: out, target: ['chrome63'] },
  { ...web, entryPoints: { phone: 'src/phone/main.tsx' }, outdir: out, target: ['chrome70', 'safari13', 'firefox78'], supported: { destructuring: true } },
  { entryPoints: ['src/server/main.ts'], outfile: 'dist/server.cjs', bundle: true, platform: 'node', format: 'cjs', target: 'node18', logLevel: 'info', legalComments: 'none', external: ['bufferutil', 'utf-8-validate'] },
];
if (watch) for (const j of jobs) await (await esbuild.context(j)).watch();
else await Promise.all(jobs.map((j) => esbuild.build(j)));
