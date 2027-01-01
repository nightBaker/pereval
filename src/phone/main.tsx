import '../ui/polyfill.ts';
import { render } from 'preact';
import { openSocket } from '../ui/socket.ts';
import { PhoneApp } from './app.tsx';
import './phone.css';

render(<PhoneApp open={openSocket} />, document.getElementById('app')!);
