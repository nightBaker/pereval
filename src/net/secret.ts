/**
 * Код партии и шифр. Посредники видят только шум: и ключ, и адрес комнаты выводятся из кода,
 * а код есть лишь на экране телевизора и в QR.
 */

/** Эти буквы одинаковы в русской и латинской раскладке, путать нечего. */
const ABC = '23456789ABCEHKMPTXY';
export const CODE_LENGTH = 8;
const CYRILLIC: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', Р: 'P', Т: 'T', Х: 'X', У: 'Y' };

const fill = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export function newCode(): string {
  let s = '';
  while (s.length < CODE_LENGTH) for (const b of fill(16)) if (b < 247 && s.length < CODE_LENGTH) s += ABC[b % ABC.length];
  return s;
}

/** Что угодно с клавиатуры или из адреса превращает в код: убирает пробелы, понимает русские буквы. */
export function cleanCode(text: string): string {
  let s = '';
  for (const ch of text.toUpperCase()) {
    const c = CYRILLIC[ch] ?? ch;
    if (ABC.includes(c)) s += c;
  }
  return s.slice(0, CODE_LENGTH);
}

export const showCode = (code: string) => (code.length === CODE_LENGTH ? `${code.slice(0, 4)} ${code.slice(4)}` : code);

export function randomId(bytes = 9): string {
  let s = '';
  for (const b of fill(bytes)) s += (b % 36).toString(36);
  return s;
}
export const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;

export interface Keys {
  /** Имя комнаты у посредников. По нему код не восстановить. */
  topic: string;
  key: CryptoKey;
}

/** Вывод ключа намеренно медленный: перебирать коды должно быть дорого. */
export async function deriveKeys(code: string, rounds = 150_000): Promise<Keys> {
  const text = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', text.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('pereval/room/1'), iterations: rounds }, base, 256);
  const key = await crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const mix = new Uint8Array(32 + 5);
  mix.set(new Uint8Array(bits));
  mix.set(text.encode('topic'), 32);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', mix));
  return { key, topic: Array.from(hash.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('') };
}

export async function seal(key: CryptoKey, data: unknown): Promise<Uint8Array> {
  const iv = fill(12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(data))));
  const out = new Uint8Array(12 + body.length);
  out.set(iv);
  out.set(body, 12);
  return out;
}

/** null, если сообщение чужое или испорченное. */
export async function unseal(key: CryptoKey, bytes: Uint8Array): Promise<unknown> {
  try {
    const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}
