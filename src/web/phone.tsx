import '../ui/polyfill.ts';
import { render } from 'preact';
import { openGuest } from '../net/guest.ts';
import { PhoneApp, hashCode, webCode } from '../phone/app.tsx';
import '../phone/phone.css';
import { localBrokers } from './local.ts';

// Тот же адрес с другим кодом: человек навёл камеру на другой телевизор.
const first = hashCode();
window.addEventListener('hashchange', () => hashCode() && hashCode() !== first && location.reload());

const root = document.getElementById('app')!;
if (window.crypto?.subtle && typeof WebSocket === 'function') render(<PhoneApp open={openGuest(webCode, { brokers: localBrokers() })} web />, root);
else root.innerHTML = '<div class="phone"><div class="p-wait"><p>Этот браузер не подходит для игры. Откройте ссылку в Safari или Chrome.</p></div></div>';
