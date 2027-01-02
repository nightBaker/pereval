/**
 * Полная партия в настоящем браузере: телевизор, три телефона и бот.
 * npm run e2e. Переменные: CHROME (путь к браузеру), SHOTS (папка снимков), MODE=short|full, SEED.
 * WEB=1 проверяет игру без сервера: страницы из папки site и два посредника на этом компьютере.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startBroker } from './broker.mjs';

const shots = process.env.SHOTS ?? 'shots/e2e';
const mode = process.env.MODE ?? 'full';
const currency = process.env.CURRENCY ?? '$';
fs.rmSync(shots, { recursive: true, force: true });
fs.mkdirSync(shots, { recursive: true });
let n = Number(process.env.SEED ?? 7);
const rnd = () => (n = Math.imul(n ^ (n >>> 15), 2246822519) + 0x9e3779b9, ((n ^ (n >>> 13)) >>> 0) / 2 ** 32);

const web = process.env.WEB === '1';
const port = 4300 + Math.floor(Math.random() * 500);
let server = null;
let brokers = [];
let base;
let query = '?speed=12';
if (web) {
  brokers = [startBroker(), startBroker()];
  await Promise.all(brokers.map((b) => b.ready));
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/pereval/, '').replace(/\/$/, '/index.html');
    const file = path.join('site', path.normalize(name));
    if (!fs.existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(port, ok));
  // Шифрование в браузере работает только по https и на localhost.
  base = `http://localhost:${port}/pereval`;
  query += `&pace=0.05&brokers=${brokers.map((b) => b.port)}`;
} else {
  server = spawn('node', ['dist/server.cjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: 'off', BOT_PACE: '0.05' }, stdio: ['ignore', 'ignore', 'inherit'] });
  // Адрес домашней сети, как у настоящих телефонов: без https часть возможностей браузера закрыта.
  const lan = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address ?? 'localhost';
  process.on('exit', () => server.kill());
  base = `http://${lan}:${port}`;
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--no-proxy-server'] });
const problems = [];
const listen = (page, who) => {
  page.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
  // Посредника посреди партии выключает сама проверка.
  page.on('console', (m) => m.type() === 'error' && !(web && /WebSocket connection to/.test(m.text())) && problems.push(`${who}: ${m.text()}`));
};
const seen = new Set();
const shot = async (page, name) => {
  if (seen.has(name)) return;
  seen.add(name);
  await page.screenshot({ path: `${shots}/${name}.png` });
};

/** Ничего не вылезает за края экрана и не обрезано. */
const overflow = (page) =>
  page.evaluate(() => {
    const bad = [];
    const w = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('.phone *, .center *, .side *, .cell *, .finish *, .lobby *')) {
      if (el.closest('svg') || el.closest('.pop') || el.closest('.log')) continue;
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > w + 1 || r.left < -1)) bad.push(`${el.className || el.tagName}: ${el.textContent.slice(0, 40)}`);
      if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === 'hidden' && !el.classList.contains('p-name')) bad.push(`обрезано ${el.className}: ${el.textContent.slice(0, 40)}`);
    }
    // Карточка живёт в середине доски и не должна закрывать клетки по краю.
    const t = document.querySelector('.table');
    const c = document.querySelector('.center');
    if (t && c) {
      if (t.offsetHeight > c.clientHeight + 2) bad.push(`карточка выше середины доски: ${t.offsetHeight} из ${c.clientHeight}`);
    }
    for (const el of document.querySelectorAll('.cell')) {
      const m = el.getBoundingClientRect();
      for (const t of el.querySelectorAll('b, span')) {
        const r = document.createRange();
        r.selectNodeContents(t);
        const k = r.getBoundingClientRect();
        if (k.left < m.left || k.right > m.right || k.top < m.top || k.bottom > m.bottom) bad.push(`надпись шире клетки: ${t.textContent}`);
      }
    }
    return bad.slice(0, 4);
  });
const check = async (page, who) => {
  for (const b of await overflow(page)) if (!problems.includes(`${who}: ${b}`)) problems.push(`${who}: ${b}`);
};

const tv = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
listen(tv, 'ТВ');
await tv.goto(web ? `${base}/${query}` : `${base}/tv${query}`);
const code = (await tv.textContent('.lobby-code')).replace(/\s/g, '');

const phones = [];
for (const [i, name] of ['Аня', 'Константин К.', 'Вера'].entries()) {
  const size = [{ width: 390, height: 780 }, { width: 360, height: 640 }, { width: 430, height: 932 }][i];
  const page = await (await browser.newContext({ viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage();
  listen(page, name);
  await page.goto(web ? `${base}/p/${query}#${code}` : `${base}/j/${code}${query}`);
  await page.fill('input[autocomplete=nickname]', name);
  await page.click('.btn');
  await page.waitForSelector('.colors');
  phones.push({ page, name, size });
}
const host = phones[0].page;
await host.click('text=Добавить бота');
if (mode === 'short') await host.click('text=До Сити');
await host.click(`.setting .segment button:text-is("${currency}")`);
await host.click('text=На выбор');
await host.waitForSelector('text=Кем вы работаете');
await shot(host, 'phone-lobby');
for (const p of phones) await check(p.page, p.name);
await host.click('text=Случайные');
await host.waitForTimeout(150);
await shot(tv, 'tv-lobby');
await host.click('text=Начать партию');
await tv.waitForSelector('.game');

const STAGE = () => {
  const s = document.querySelector('.p-main');
  if (!s) return '';
  if (document.querySelector('.vote')) return 'голосование';
  if (/Партнёры собрались/.test(s.textContent)) return 'Партнёры собрались';
  const a = document.querySelector('.p-actions');
  return `${s.querySelector('.sheet-head')?.textContent ?? ''}|${s.querySelector('h2')?.textContent ?? ''}|${a?.textContent ?? ''}`;
};

let clicks = 0;
let idle = 0;
let reloads = 0;
const started = Date.now();
const names = { голосование: 'vote', 'Партнёры выбирают': 'gather', 'зовёт в долю': 'join', 'Позвать в долю': 'invite', 'Партнёры собрались': 'together', Завершить: 'end', 'Бросить': 'roll', 'Малая сделка': 'deck', 'Взять эту': 'pick', Устоять: 'tempt', Заплатить: 'accident', Пропустить: 'school', 'Просто отдохнуть': 'rest', 'Не участвовать': 'bid', 'Больше ничего': 'market', Готово: 'stock', 'На торги': 'asset', Отказаться: 'deal', Вложить: 'project', 'Подняться в Сити': 'cross', 'Подняться на вершину': 'peak', 'Вызвать аварийную': 'slide', Начать: 'rescue' };

while (Date.now() - started < 9 * 60_000) {
  if (await tv.$('.finish')) break;
  let did = false;
  for (const p of phones) {
    const buttons = await p.page.$$eval('.p-actions button:not([disabled]), .pick .btn, .p-main > .box > .btn:not(.small), .box .vote .btn:not([disabled]), .cards .btn:not([disabled])', (list) => list.map((b) => b.textContent.trim()));
    if (!buttons.length) continue;
    const state = await p.page.evaluate(STAGE);
    const kind = Object.entries(names).find(([k]) => state.includes(k))?.[1] ?? 'other';
    if (!seen.has(`phone-${kind}`)) {
      await p.page.waitForTimeout(60);
      await shot(p.page, `phone-${kind}`);
      await tv.waitForTimeout(350);
      await shot(tv, `tv-${kind}`);
    }
    if (clicks % 5 === 0) {
      await check(p.page, p.name);
      await check(tv, 'ТВ');
    }
    // Осмысленный выбор: к цели идём всегда, в остальном случайность.
    const want = (t) => buttons.findIndex((b) => b.startsWith(t));
    let i = [want('Подняться на вершину'), want('Подняться в Сити'), want('Продать'), want('Взять кредит')].find((k) => k >= 0) ?? -1;
    if (i < 0) i = want('Купить') >= 0 && rnd() < 0.85 ? want('Купить') : want('Вложить') >= 0 && rnd() < 0.5 ? want('Вложить') : Math.floor(rnd() * buttons.length);
    if (want('Купить вместе с') >= 0 && rnd() < 0.5) i = want('Купить вместе с');
    if (want('Позвать') >= 0) i = want('Позвать');
    if (want('За продажу') >= 0 && rnd() < 0.7) i = want('За продажу');
    if (buttons[i].startsWith('Купить') && buttons.includes('Готово') && rnd() < 0.5) i = buttons.indexOf('Готово');
    const all = await p.page.$$('.p-actions button:not([disabled]), .pick .btn, .p-main > .box > .btn:not(.small), .box .vote .btn:not([disabled]), .cards .btn:not([disabled])');
    try {
      await all[i]?.click({ timeout: 800 });
      clicks++;
      did = true;
    } catch {
      continue;
    }
    // Иногда телефон перезагружается посреди хода и должен вернуться в ту же партию.
    if (rnd() < 0.012) {
      await p.page.reload();
      await p.page.waitForSelector('.p-head', { timeout: 5000 });
      reloads++;
    }
  }
  idle = did ? 0 : idle + 1;
  if (idle > 200) {
    problems.push(`партия встала: ${await tv.textContent('.game')}`);
    await tv.screenshot({ path: `${shots}/stuck.png` });
    break;
  }
  await tv.waitForTimeout(did ? 25 : 60);
  if (web && clicks === 120) await brokers[0].stop();
  if (clicks === 60) {
    await tv.reload();
    await tv.waitForSelector('.game');
    reloads++;
  }
  if (clicks % 60 === 20) {
    const p = phones[Math.floor(rnd() * 3)];
    for (const [tab, name] of [['Финансы', 'ledger'], [/Имущество|Проекты/, 'assets'], ['Игроки', 'people']]) {
      await p.page.locator('.p-tabs button', { hasText: tab }).click({ timeout: 1500 }).catch(() => {});
      if (name === 'people') await p.page.locator('.player-head').first().click({ timeout: 1500 }).catch(() => {});
      await check(p.page, p.name);
      if (clicks > 100) await shot(p.page, `phone-${name}`);
    }
    await p.page.locator('.p-tabs button', { hasText: 'Ход' }).click({ timeout: 1500 }).catch(() => {});
  }
}
const done = !!(await tv.$('.finish'));
await tv.waitForTimeout(400);
const paths = web ? await tv.evaluate(() => window.pereval.host.paths) : undefined;
await shot(tv, 'tv-finish');
await shot(host, 'phone-finish');
await check(tv, 'ТВ');
if (done) {
  await host.click('text=Сыграть ещё');
  await tv.waitForSelector('.lobby');
  await host.waitForSelector('.colors');
}
console.log(JSON.stringify({ done, clicks, reloads, seconds: Math.round((Date.now() - started) / 1000), screens: [...seen].length, paths, relayed: web ? brokers.map((b) => b.stats) : undefined }));
if (problems.length) console.log('Проблемы:\n' + problems.join('\n'));
await browser.close();
if (web) await brokers[1].stop();
else server.kill();
process.exit(done && problems.length === 0 ? 0 : 1);
