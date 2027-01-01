/** Собирает демо в один файл dist/demo.html: играть можно без сервера и установки. */
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const data = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const font = (name) => {
  const [short, weight, tag] = name.split('-');
  const pkg = short === 'sofia' ? 'sofia-sans-extra-condensed' : 'golos-text';
  return data(`node_modules/@fontsource/${pkg}/files/${pkg}-${tag === 'cyr' ? 'cyrillic' : 'latin'}-${weight}-normal.woff2`, 'font/woff2');
};
const fonts = [];
const css = {
  name: 'css-text',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const r = await esbuild.build({ entryPoints: [path], bundle: true, write: false, external: ['*.woff2', '*.svg'] });
      // Шрифты объявляются один раз на всю страницу, карта приходит переменной.
      const text = r.outputFiles[0].text.replace(/@font-face\s*\{[^}]*\}/g, (m) => (fonts.includes(m) || fonts.push(m), '')).replace(/url\(["']?map\.svg["']?\)/g, 'var(--map)');
      return { contents: text, loader: 'text' };
    });
  },
};
const js = await esbuild.build({ entryPoints: ['src/demo/main.tsx'], bundle: true, write: false, format: 'iife', loader: { '.mp4': 'dataurl' }, jsx: 'automatic', jsxImportSource: 'preact', target: 'es2020', charset: 'utf8', minify: true, legalComments: 'none', plugins: [css] });
const faces = fonts.join('\n').replace(/url\(["']?fonts\/([\w-]+)\.woff2["']?\)/g, (_, n) => `url(${font(n)})`);
const shell = fs.readFileSync('src/demo/shell.html', 'utf8');
const html = shell.replace('/*REMOTE*/', () => fs.readFileSync('src/demo/remote.js', 'utf8')).replace('/*FONTS*/', () => faces).replace('/*MAP*/', () => `:root { --map: url("${data('assets/map.svg', 'image/svg+xml')}"); }`).replace('/*SCRIPT*/', () => js.outputFiles[0].text.replace(/<\/script/g, '<\\/script'));
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/demo.html', html);
console.log(`dist/demo.html: ${Math.round(html.length / 1024)} КБ`);
