import os from 'node:os';

const VIRTUAL = /(docker|veth|vbox|virtualbox|vmware|vethernet|hyper-v|wsl|br-|tun|tap|utun|zt|tailscale|hamachi|loopback)/i;

/** Адреса этого компьютера в домашней сети, сначала самые вероятные. */
export function lanAddresses(): string[] {
  const found: { ip: string; rank: number }[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      let rank = 3;
      if (a.address.startsWith('192.168.')) rank = 0;
      else if (a.address.startsWith('10.')) rank = 1;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) rank = 2;
      if (VIRTUAL.test(name)) rank += 10;
      found.push({ ip: a.address, rank });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.ip);
}

const LOCAL = /^(localhost|127\.|\[?::1\]?|0\.0\.0\.0)/i;

/**
 * Какие адреса показать в QR-коде. Если телевизор сам открыл страницу не по localhost,
 * этот адрес точно рабочий, и он идёт первым.
 */
export function joinOrigins(host: string | undefined, secure: boolean, port: number, publicUrl: string | undefined): string[] {
  if (publicUrl) return [publicUrl.replace(/\/+$/, '')];
  const list: string[] = [];
  const scheme = secure ? 'https' : 'http';
  if (host && /^[\w.\-:[\]]+$/.test(host) && !LOCAL.test(host)) list.push(`${scheme}://${host}`);
  for (const ip of lanAddresses()) list.push(`http://${ip}:${port}`);
  if (list.length === 0) list.push(`http://localhost:${port}`);
  return [...new Set(list)];
}
