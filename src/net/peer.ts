/** Прямое соединение WebRTC в домашней сети. Телевизор предлагает, телефон отвечает: старому браузеру так легче. */
const ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
const GATHER = 1500;
/** Safari не принимает большие сообщения одним куском. */
const PIECE = 12_000;

export const canPeer = () => typeof RTCPeerConnection === 'function';

// Из-за этой строки соединение срывается в Chromium 69 и на webOS 5.
const clean = (sdp: string) => sdp.replace(/a=extmap-allow-mixed\r?\n/g, '');

export class Peer {
  open = false;
  /** Когда по прямому пути в последний раз что-то пришло. */
  heard = 0;
  private pc = new RTCPeerConnection({ iceServers: ICE });
  private dc: RTCDataChannel | null = null;
  private done = false;
  private parts = new Map<string, string[]>();
  private made = 0;

  constructor(private on: { frame(text: string): void; up(): void; down(): void }) {
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'closed') this.close();
    };
    this.pc.ondatachannel = (e) => this.wire(e.channel);
  }

  get alive(): boolean {
    return this.open && Date.now() - this.heard < 6000;
  }

  async offer(): Promise<string> {
    this.wire(this.pc.createDataChannel('pereval'));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    return this.described();
  }

  async answer(sdp: string): Promise<string> {
    await this.pc.setRemoteDescription({ type: 'offer', sdp: clean(sdp) });
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    return this.described();
  }

  async accept(sdp: string): Promise<void> {
    await this.pc.setRemoteDescription({ type: 'answer', sdp: clean(sdp) });
  }

  send(text: string): void {
    if (!this.dc || this.dc.readyState !== 'open') return;
    try {
      if (text.length <= PIECE) return this.dc.send(text);
      const id = `${++this.made}`;
      const count = Math.ceil(text.length / PIECE);
      for (let i = 0; i < count; i++) this.dc.send(`~${id}/${i}/${count}/${text.slice(i * PIECE, (i + 1) * PIECE)}`);
    } catch {
      this.close();
    }
  }

  close(): void {
    if (this.done) return;
    this.done = true;
    this.open = false;
    try {
      this.pc.close();
    } catch {
      // Уже закрыто.
    }
    this.on.down();
  }

  private wire(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.onopen = () => {
      if (this.done) return;
      this.open = true;
      this.heard = Date.now();
      this.on.up();
    };
    dc.onclose = () => this.close();
    dc.onmessage = (e) => {
      this.heard = Date.now();
      const t = String(e.data);
      if (t[0] !== '~') return this.on.frame(t);
      const m = /^~(\d+)\/(\d+)\/(\d+)\//.exec(t);
      if (!m || Number(m[3]) > 200) return;
      const list = this.parts.get(m[1]) ?? [];
      list[Number(m[2])] = t.slice(m[0].length);
      this.parts.set(m[1], list);
      if (Object.keys(list).length < Number(m[3])) return;
      this.parts.delete(m[1]);
      this.on.frame(list.join(''));
    };
  }

  private described(): Promise<string> {
    return new Promise((ok) => {
      const finish = () => ok(clean(this.pc.localDescription!.sdp));
      if (this.pc.iceGatheringState === 'complete') return finish();
      const t = setTimeout(finish, GATHER);
      this.pc.onicecandidate = (e) => {
        if (e.candidate) return;
        clearTimeout(t);
        finish();
      };
    });
  }
}
