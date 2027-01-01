import { useEffect, useState } from 'preact/hooks';
import clip from '../../assets/wake.mp4';
import { vault } from './socket.ts';

type Lock = { release(): Promise<void> };
const native = () => (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Lock> } }).wakeLock;

const OFF = 'pereval.sleep';
/** Нет обычного запрета засыпания: по адресу без https браузеры его не дают. */
export const needsClip = () => clipAllowed && !native();

let clipAllowed = true;
/** В демо ролик не нужен: там экран и телефон на одной странице. */
export const forbidClip = () => void (clipAllowed = false);

/** Переключатель «не гасить экран». Ролик занимает звук телефона, поэтому его можно выключить. */
export function useAwake(): [boolean, (on: boolean) => void] {
  const [on, set] = useState(() => vault.get(OFF) !== '1');
  return [
    on,
    (v) => {
      if (v) vault.remove(OFF);
      else vault.set(OFF, '1');
      set(v);
      window.dispatchEvent(new Event(OFF));
    },
  ];
}

/**
 * Экран не гаснет, пока идёт партия. В домашней сети страница открыта без https,
 * и там вместо запрета засыпания беззвучно играет крошечный ролик из пустых кадров.
 */
export function useWakeLock(place: 'tv' | 'phone') {
  useEffect(() => (native() ? holdNative() : needsClip() ? holdClip(place) : undefined), []);
}

function holdNative(): () => void {
  let lock: Lock | null = null;
  const ask = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      lock = (await native()?.request('screen')) ?? null;
    } catch {
      lock = null;
    }
  };
  void ask();
  document.addEventListener('visibilitychange', ask);
  return () => {
    document.removeEventListener('visibilitychange', ask);
    void lock?.release();
  };
}

function holdClip(place: 'tv' | 'phone'): () => void {
  const v = document.createElement('video');
  v.setAttribute('playsinline', '');
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  v.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
  // На телевизоре без нажатий можно играть только без звука. С первым нажатием звуковая дорожка включается.
  v.muted = place === 'tv';
  v.src = clip;
  // Зацикленный ролик айфон не считает просмотром, поэтому перематываем сами.
  const rewind = () => {
    if (v.currentTime > 9) v.currentTime = 0.1;
  };
  v.addEventListener('timeupdate', rewind);
  document.body.appendChild(v);

  const play = () => {
    if (document.visibilityState !== 'visible' || (place === 'phone' && vault.get(OFF) === '1')) return v.pause();
    if (v.paused) void v.play()?.catch(() => undefined);
  };
  const touch = () => {
    if (place === 'tv') v.muted = false;
    play();
  };
  play();
  const gestures = ['click', 'keydown'] as const;
  for (const g of gestures) window.addEventListener(g, touch);
  document.addEventListener('visibilitychange', play);
  window.addEventListener(OFF, play);
  return () => {
    for (const g of gestures) window.removeEventListener(g, touch);
    document.removeEventListener('visibilitychange', play);
    window.removeEventListener(OFF, play);
    v.pause();
    v.remove();
  };
}
