/**
 * Собирает сайт в папку site: игра без сервера в корне, демо против ботов в demo/, проверка связи в tv/.
 * Корень открывают на телевизоре, p/ на телефоне. Подходит для любого хостинга обычных файлов с https.
 */
import * as esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const site = 'site';
const out = site;
fs.rmSync(site, { recursive: true, force: true });
for (const d of [`${out}/fonts`, `${out}/p`, `${site}/demo`, `${site}/tv`, `${site}/play/p`]) fs.mkdirSync(d, { recursive: true });

for (const [pkg, short, weights] of [['jost', 'jost', [600, 800]], ['golos-text', 'golos', [400, 600]]]) {
  for (const w of weights) {
    for (const [set, tag] of [['cyrillic', 'cyr'], ['latin', 'lat']]) fs.copyFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-${set}-${w}-normal.woff2`, `${out}/fonts/${short}-${w}-${tag}.woff2`);
  }
  fs.copyFileSync(`node_modules/@fontsource/${pkg}/LICENSE`, `${out}/fonts/${short}-LICENSE.txt`);
}
fs.copyFileSync('assets/icon.svg', `${out}/icon.svg`);

const web = { bundle: true, minify: true, jsx: 'automatic', jsxImportSource: 'preact', external: ['*.woff2', '*.svg'], loader: { '.mp4': 'dataurl' }, legalComments: 'none', logLevel: 'warning', format: 'iife', charset: 'utf8' };
await Promise.all([
  esbuild.build({ ...web, entryPoints: { tv: 'src/web/tv.tsx' }, outdir: out, target: ['chrome63'] }),
  esbuild.build({ ...web, entryPoints: { phone: 'src/web/phone.tsx' }, outdir: out, target: ['chrome70', 'safari13', 'firefox78'], supported: { destructuring: true } }),
]);

// Номер сборки в адресе: после обновления браузер не возьмёт старый файл из памяти.
const ref = (file) => `${file}?${createHash('sha1').update(fs.readFileSync(`${out}/${file}`)).digest('hex').slice(0, 8)}`;
const page = ({ name, up = '', viewport, head = '' }) => `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Перевал</title>
${head}<meta name="viewport" content="${viewport}">
<meta name="theme-color" content="#14513f">
<meta name="description" content="Перевал: игра о деньгах и свободе. Поле на телевизоре, ходы на телефонах.">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="${up}icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}${ref(`${name}.css`)}">
</head>
<body>
<div id="app"></div>
<noscript>Для игры нужен JavaScript.</noscript>
<script src="${up}${ref(`${name}.js`)}"></script>
</body>
</html>
`;
// Телефону по этому адресу поле ни к чему: сразу отправляем его на свою страницу. ?tv оставляет поле.
const toPhone = `<script>if (/(android(?!.*(tv|aft|bravia|shield)).*mobile|iphone|ipod|windows phone)/i.test(navigator.userAgent) && !/[?&]tv\\b/.test(location.search)) location.replace('p/' + location.hash);</script>\n`;
const remote = `<script>${fs.readFileSync('src/demo/remote.js', 'utf8')}</script>\n`;
fs.writeFileSync(`${out}/index.html`, page({ name: 'tv', viewport: 'width=device-width, initial-scale=1', head: toPhone + remote }));
fs.writeFileSync(`${out}/p/index.html`, page({ name: 'phone', up: '../', viewport: 'width=device-width, initial-scale=1, viewport-fit=cover' }));

for (const script of ['scripts/demo.mjs', 'linktest/build.mjs']) execFileSync(process.execPath, [script], { stdio: 'inherit' });
fs.copyFileSync('dist/demo.html', `${site}/demo/index.html`);
fs.copyFileSync('linktest/dist/index.html', `${site}/tv/index.html`);
// Раньше игра жила в play/. Начатые партии и старые QR-коды ведут туда, где она теперь.
const moved = (to) => `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Перевал</title>
<meta name="robots" content="noindex">
<script>location.replace('${to}' + location.search + location.hash);</script>
</head>
<body><a href="${to}">Игра переехала, открыть</a></body>
</html>
`;
fs.writeFileSync(`${site}/play/index.html`, moved('../'));
fs.writeFileSync(`${site}/play/p/index.html`, moved('../../p/'));
fs.writeFileSync(`${site}/.nojekyll`, '');
for (const f of ['index.html', 'tv.js', 'tv.css', 'p/index.html', 'phone.js', 'phone.css', 'demo/index.html', 'tv/index.html', 'play/index.html', 'play/p/index.html']) console.log(`site/${f}: ${Math.ceil(fs.statSync(`${site}/${f}`).size / 1024)} КБ`);
