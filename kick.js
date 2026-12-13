// Kick.com canlı sohbet bağlantısı (Kick'in herkese açık Pusher WebSocket'i; giriş/şifre gerekmez).
// Node 22+ içindeki yerleşik WebSocket kullanılır, ek paket gerekmez.
import { EventEmitter } from 'node:events';

const YEDEK_ANAHTAR = { app_key: '34bf7a0ff419a2a775b9', cluster: 'us2' };

async function pusherAnahtari() {
  // Kick'in web sitesinin de kullandığı uç: güncel Pusher anahtarını verir (Kick anahtarı değiştirirse diye)
  try {
    const r = await fetch('https://web.kick.com/api/v1/realtime/connection', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client: { id: 'subathon-timer', type: 'web' }, capabilities: { accepted_providers: [{ provider: 'pusher' }] } }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json();
    const c = j?.data?.connections?.find(x => x.provider === 'pusher')?.credentials;
    if (c?.app_key && c?.cluster) return c;
  } catch {}
  return YEDEK_ANAHTAR;
}

export class KickBaglanti extends EventEmitter {
  constructor({ chatroomId, kanalId }) {
    super();
    this.chatroomId = String(chatroomId || '').trim();
    this.kanalId = String(kanalId || '').trim();
    this.durdu = false; this.ws = null; this.deneme = 0; this.zaman = null; this.ping = null;
  }
  kanallar() {
    const c = this.chatroomId, k = this.kanalId;
    const l = [`chatrooms.${c}.v2`, `chatroom_${c}`];
    if (k) l.push(`channel_${k}`, `channel.${k}`);
    return l;
  }
  async baslat() {
    if (this.durdu) return;
    const { app_key, cluster } = await pusherAnahtari();
    if (this.durdu) return;
    const ws = new WebSocket(`wss://ws-${cluster}.pusher.com/app/${app_key}?protocol=7&client=js&version=8.4.0&flash=false`);
    this.ws = ws;
    ws.addEventListener('message', ev => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.event === 'pusher:connection_established') {
        this.deneme = 0;
        for (const ch of this.kanallar()) ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: ch } }));
        clearInterval(this.ping);
        this.ping = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ event: 'pusher:ping', data: {} })); }, 60000);
        this.emit('baglandi');
        return;
      }
      if (m.event === 'pusher:ping') { ws.send(JSON.stringify({ event: 'pusher:pong', data: {} })); return; }
      if (m.event === 'pusher:pong' || m.event === 'pusher_internal:subscription_succeeded') return;
      if (m.event === 'pusher:error') { this.emit('uyari', `Pusher hatası: ${JSON.stringify(m.data)}`); return; }
      let veri = m.data;
      if (typeof veri === 'string') { try { veri = JSON.parse(veri); } catch {} } // Kick veriyi iki kez kodluyor
      this.emit('olay', String(m.event || ''), veri || {}, m.channel);
    });
    ws.addEventListener('error', () => this.emit('uyari', 'WebSocket hatası'));
    ws.addEventListener('close', ev => {
      clearInterval(this.ping);
      if (this.durdu) return;
      this.deneme++;
      const bekle = Math.min(60, 3 * this.deneme);
      this.emit('koptu', { kod: ev.code, bekle });
      clearTimeout(this.zaman);
      this.zaman = setTimeout(() => this.baslat(), bekle * 1000);
    });
  }
  durdur() {
    this.durdu = true;
    clearTimeout(this.zaman); clearInterval(this.ping);
    try { this.ws?.close(); } catch {}
    this.removeAllListeners();
  }
}

// Kullanıcının tarayıcıdan kopyaladığı https://kick.com/api/v2/channels/<kanal> sayfasından numaraları çıkar
export function kanalBilgisiCoz(metin) {
  const s = String(metin || '');
  try {
    const j = JSON.parse(s);
    const chatroomId = j?.chatroom?.id ?? j?.chatroom_id;
    if (chatroomId) return { kanalId: j.id ? String(j.id) : '', chatroomId: String(chatroomId), kanal: j.slug || '' };
  } catch {}
  const chat = /"chatroom"\s*:\s*\{[^{}]*?"id"\s*:\s*(\d+)/.exec(s);
  const id = /^\s*\{\s*"id"\s*:\s*(\d+)/.exec(s);
  const slug = /"slug"\s*:\s*"([^"]+)"/.exec(s);
  if (chat) return { kanalId: id ? id[1] : '', chatroomId: chat[1], kanal: slug ? slug[1] : '' };
  return null;
}
