// Streamlabs ve StreamElements bağış bağlantıları.
// Bynogame ve benzeri Türk bağış siteleri bağışları bu iki servise iletir; sayaç da buradan yakalar.
// Ek paket yok: Node'un yerleşik WebSocket'i kullanılır (sunucudan gelen ping'e otomatik cevap verir).
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';

class TemelBaglanti extends EventEmitter {
  constructor(token) {
    super();
    this.token = String(token || '').trim();
    this.durdu = false; this.ws = null; this.deneme = 0; this.zaman = null;
  }
  yenidenDene(sebep) {
    if (this.durdu) return;
    this.deneme++;
    const bekle = Math.min(60, 2 ** Math.min(this.deneme, 6));
    this.emit('koptu', { sebep, bekle });
    clearTimeout(this.zaman);
    this.zaman = setTimeout(() => this.baslat(), bekle * 1000);
  }
  durdur() {
    this.durdu = true;
    clearTimeout(this.zaman); this.temizle?.();
    try { this.ws?.close(); } catch {}
    this.removeAllListeners();
  }
}

// ---------- Streamlabs (Socket API, socket.io v2 / Engine.IO v3 protokolü elle) ----------
export class StreamlabsBaglanti extends TemelBaglanti {
  temizle() { clearInterval(this.ping); }
  baslat() {
    if (this.durdu) return;
    const ws = new WebSocket(`wss://sockets.streamlabs.com/socket.io/?token=${encodeURIComponent(this.token)}&EIO=3&transport=websocket`);
    this.ws = ws;
    let acildi = false;
    ws.addEventListener('message', ev => {
      const s = String(ev.data);
      if (s.startsWith('0')) { // Engine.IO açılış: ping aralığını al
        let aralik = 25000; try { aralik = JSON.parse(s.slice(1)).pingInterval || aralik; } catch {}
        clearInterval(this.ping);
        this.ping = setInterval(() => { if (ws.readyState === 1) ws.send('2'); }, aralik);
        return;
      }
      if (s === '40') { acildi = true; this.deneme = 0; this.emit('baglandi'); return; }
      if (s.startsWith('44')) { // socket.io bağlantı hatası = anahtar geçersiz; boşuna tekrar deneme
        this.emit('uyari', 'Streamlabs cevabı: ' + s.slice(2));
        this.emit('yetkisiz');
        this.durdu = true; this.temizle();
        try { ws.close(); } catch {}
        return;
      }
      if (!s.startsWith('42')) return; // 3 = pong vb.
      let p; try { p = JSON.parse(s.slice(2)); } catch { return; }
      if (p[0] !== 'event') return;
      for (const olay of [].concat(p[1] || [])) this.isle(olay);
    });
    ws.addEventListener('error', () => {});
    ws.addEventListener('close', ev => {
      this.temizle();
      this.yenidenDene(acildi ? `kod ${ev.code}` : 'bağlanamadı (anahtar yanlış olabilir)');
    });
  }
  isle(olay) {
    if (olay?.type !== 'donation') return;
    if (olay.for && olay.for !== 'streamlabs') return;
    for (const m of [].concat(olay.message || [])) {
      this.emit('bagis', {
        id: 'sl:' + (m._id || m.id || olay.event_id),
        kullanici: m.name || m.from || 'Anonim',
        miktar: Number(m.amount) || 0,
        paraBirimi: String(m.currency || '').toUpperCase(),
        mesaj: m.message || '',
        test: !!(m.isTest || m.is_test || olay.isTest),
        servis: 'Streamlabs',
      });
    }
  }
}

// ---------- StreamElements (Astro websocket, channel.tips konusu) ----------
export class StreamElementsBaglanti extends TemelBaglanti {
  baslat(reconnectToken) {
    if (this.durdu) return;
    const url = 'wss://astro.streamelements.com' + (reconnectToken ? `/?reconnect_token=${encodeURIComponent(reconnectToken)}` : '');
    const ws = new WebSocket(url);
    this.ws = ws;
    let planliYenileme = false;
    ws.addEventListener('message', ev => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'welcome') {
        this.deneme = 0;
        if (!reconnectToken) {
          ws.send(JSON.stringify({ type: 'subscribe', nonce: crypto.randomUUID(), data: { topic: 'channel.tips', token: this.token, token_type: 'jwt' } }));
        } else this.emit('baglandi');
        return;
      }
      if (m.type === 'response') {
        if (m.error) {
          this.emit('uyari', `StreamElements cevabı: ${m.error} (${m.data?.message || ''})`);
          if (m.error === 'err_unauthorized' || m.error === 'err_bad_request') {
            this.emit('yetkisiz'); this.durdu = true; try { ws.close(); } catch {}
          }
        }
        else this.emit('baglandi');
        return;
      }
      if (m.type === 'reconnect' && m.data?.reconnect_token) {
        planliYenileme = true;
        const tok = m.data.reconnect_token;
        try { ws.close(); } catch {}
        setTimeout(() => this.baslat(tok), 200);
        return;
      }
      if (m.type === 'message' && m.topic === 'channel.tips') this.isle(m.data || {});
    });
    ws.addEventListener('error', () => {});
    ws.addEventListener('close', ev => { if (!planliYenileme) this.yenidenDene(`kod ${ev.code}`); });
  }
  isle(d) {
    const don = d.donation || {};
    if (d.status && String(d.status).toLowerCase() !== 'success') return;
    if (d.approved && String(d.approved).toLowerCase() === 'denied') return;
    this.emit('bagis', {
      id: 'se:' + (d._id || d.transactionId || crypto.randomUUID()),
      kullanici: don.user?.username || don.name || 'Anonim',
      miktar: Number(don.amount) || 0,
      paraBirimi: String(don.currency || '').toUpperCase(),
      mesaj: don.message || '',
      test: !!(d.isMock || d.mock),
      servis: 'StreamElements',
    });
  }
}
