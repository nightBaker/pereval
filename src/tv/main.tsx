import '../ui/polyfill.ts';
import { render } from 'preact';
import { openSocket } from '../ui/socket.ts';
import { TvApp } from './app.tsx';
import './tv.css';

/** 1rem всегда равен 10 пикселям макета 1920 × 1080, поэтому экран одинаков на любом телевизоре. */
function fit() {
  const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  document.documentElement.style.fontSize = `${k * 10}px`;
}
fit();
window.addEventListener('resize', fit);

render(<TvApp open={openSocket} />, document.getElementById('app')!);
