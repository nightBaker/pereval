/** Собирает проверочную страницу в один файл: node linktest/build.mjs. Адреса посредников и правила проверки в page.html. */
import fs from 'node:fs';

const at = (p) => new URL(p, import.meta.url);
const face = (family, pkg, weight) =>
  [['cyrillic', 'U+0301, U+0400-045F, U+0490-0491'], ['latin', 'U+0000-00FF, U+2000-206F']]
    .map(([set, range]) => {
      const data = fs.readFileSync(at(`../node_modules/@fontsource/${pkg}/files/${pkg}-${set}-${weight}-normal.woff2`)).toString('base64');
      return `@font-face { font-family: '${family}'; font-weight: ${weight}; src: url(data:font/woff2;base64,${data}) format('woff2'); unicode-range: ${range}; }`;
    })
    .join('\n');
const fonts = [face('Sofia Cond', 'sofia-sans-extra-condensed', 900), face('Golos', 'golos-text', 400), face('Golos', 'golos-text', 600)].join('\n');
const qr = fs.readFileSync(at('../node_modules/qrcode-generator/dist/qrcode.js'), 'utf8');
const html = fs.readFileSync(at('page.html'), 'utf8').replace('/*FONTS*/', () => fonts).replace('/*QR*/', () => qr);
fs.mkdirSync(at('dist/'), { recursive: true });
fs.writeFileSync(at('dist/index.html'), html);
console.log(`linktest/dist/index.html: ${Math.round(html.length / 1024)} КБ`);
