import { render } from 'preact';
import { PhoneApp } from '../phone/app.tsx';
import phoneCss from '../phone/phone.css';
import type { ClientMessage } from '../shared/protocol.ts';
import { Room, type Client } from '../shared/room.ts';
import { TvApp } from '../tv/app.tsx';
import tvCss from '../tv/tv.css';
import type { Link, LinkHandlers, OpenLink } from '../ui/socket.ts';
import { forbidClip } from '../ui/wake.ts';

/**
 * Демо без сервера: комната, телевизор и телефон живут на одной странице.
 * Каждый экран в своём теневом дереве, чтобы стили ТВ и телефона не спорили.
 */
forbidClip();
const text = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 36).toString(36)).join('');
const room = new Room('2150', { secret: () => text(20), seed: () => Math.floor(Math.random() * 2 ** 31) });
(window as unknown as { pereval: Room }).pereval = room;

const connect =
  (attach: (client: Client, m: ClientMessage) => void): OpenLink =>
  (h: LinkHandlers): Link => {
    let closed = false;
    const client: Client = { send: (m) => queueMicrotask(() => !closed && h.onMessage(JSON.parse(JSON.stringify(m)))) };
    queueMicrotask(() => {
      h.onStatus('online');
      h.onOpen();
    });
    return {
      send(m) {
        if (m.m === 'tv' || m.m === 'join' || m.m === 'resume') attach(client, m);
        else room.handle(client, m);
      },
      close() {
        closed = true;
        room.detach(client);
      },
    };
  };

const tvLink = connect((client) => room.attachTv(client, ['https://pereval.example'], room.key));
const phoneLink = connect((client, m) => {
  if (m.m !== 'join') return;
  room.join(client, m.name);
  for (let i = 0; i < 3; i++) room.handle(client, { m: 'bot', add: true });
});

function mount(id: string, css: string, view: preact.ComponentChild) {
  const host = document.getElementById(id)!;
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  // Внутри теневого дерева нет :root, html и body: их роль играет сам узел.
  style.textContent = css.replace(/:root\b/g, ':host').replace(/\bhtml,\s*body\b/g, '.page').replace(/(^|[}\s])body\b/g, '$1.page').replace(/(^|[}\s])html\b/g, '$1.page');
  const page = document.createElement('div');
  page.className = 'page';
  const app = document.createElement('div');
  app.id = 'app';
  page.appendChild(app);
  root.append(style, page);
  render(view, app);
}

function fit() {
  const pane = document.getElementById('tv')!;
  document.documentElement.style.fontSize = `${(pane.clientWidth / 1920) * 10}px`;
}
fit();
new ResizeObserver(fit).observe(document.getElementById('tv')!);

mount('tv', tvCss, <TvApp open={tvLink} demo />);
mount('phone', phoneCss, <PhoneApp open={phoneLink} demo={{ code: '2150', name: 'Вы' }} />);
