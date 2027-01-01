/** Маленький посредник MQTT для тестов и проверок на своём компьютере. Умеет терять письма. */
import { WebSocketServer } from 'ws';

export function startBroker(port = 0, { loss = 0 } = {}) {
  const wss = new WebSocketServer({ port, handleProtocols: () => 'mqtt' });
  const subs = new Map();
  const stats = { messages: 0, bytes: 0, biggest: 0 };
  const broker = { wss, stats, loss, seen: [], ready: new Promise((ok) => wss.on('listening', ok)), get port() { return wss.address().port; } };
  broker.stop = () => {
    for (const ws of wss.clients) ws.terminate();
    return new Promise((ok) => wss.close(ok));
  };
  wss.on('connection', (ws) => {
    subs.set(ws, new Set());
    ws.on('close', () => subs.delete(ws));
    ws.on('message', (raw) => {
      const b = Buffer.from(raw);
      let i = 1;
      let mul = 1;
      let n = 0;
      let d;
      do {
        d = b[i++];
        n += (d & 127) * mul;
        mul *= 128;
      } while (d & 128);
      const body = b.subarray(i, i + n);
      const kind = b[0] >> 4;
      if (kind === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      else if (kind === 12) ws.send(Buffer.from([0xd0, 0]));
      else if (kind === 8) {
        const codes = [];
        for (let p = 2; p < body.length; ) {
          const len = body.readUInt16BE(p);
          subs.get(ws).add(body.subarray(p + 2, p + 2 + len).toString());
          p += 3 + len;
          codes.push(0);
        }
        ws.send(Buffer.from([0x90, 2 + codes.length, body[0], body[1], ...codes]));
      } else if (kind === 3) {
        stats.messages++;
        stats.bytes += b.length;
        stats.biggest = Math.max(stats.biggest, b.length);
        if (broker.seen.length < 50) broker.seen.push(b.toString('latin1'));
        if (Math.random() < broker.loss) return;
        const topic = body.subarray(2, 2 + body.readUInt16BE(0)).toString();
        for (const [to, topics] of subs) if (topics.has(topic) && to.readyState === 1) to.send(b);
      }
    });
  });
  return broker;
}
