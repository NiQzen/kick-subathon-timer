// Kick Subathon Timer — yerel sunucu.
// Kontrol paneli: http://localhost:3737      OBS katmanı: http://localhost:3737/overlay
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { KickBaglanti, kanalBilgisiCoz } from './kick.js';
import { StreamlabsBaglanti, StreamElementsBaglanti } from './bagis.js';

const KOK = path.dirname(fileURLToPath(import.meta.url));
const VERI = path.join(KOK, 'veri');
const AYAR_DOSYA = path.join(VERI, 'ayarlar.json');
const DURUM_DOSYA = path.join(VERI, 'durum.json');
fs.mkdirSync(VERI, { recursive: true });

// ---------- Ayarlar ----------
const VARSAYILAN_AYAR = {
  port: 3737,
  kanal: '', chatroomId: '', kanalId: '',
  baslangicDakika: 60,
  maksDakika: 0, // 0 = sınırsız. Sayaç bundan fazlasını gösteremez.
  kurallar: {
    bagis: { aktif: true, miktar: 200, dakika: 10 }, // 200 TL = 10 dk
    abone: { aktif: true, miktar: 1, dakika: 10 },   // 1 abone = 10 dk
    kicks: { aktif: true, miktar: 500, dakika: 10 }, // 500 Kicks = 10 dk
  },
  // oranti | altsinir | tamkat (ayrıntı: sureHesapla). Varsayılan: kuraldaki miktarın altı süre eklemez.
  hesapSekli: 'altsinir',
  gorunum: {
    baslik: 'SUBATHON',
    yaziTipi: 'Bebas Neue',
    renk: '#53fc18',
    baslikRenk: '#ffffff',
    boyut: 120,
    kutu: true,
    animasyon: true,
    sonDestekci: true,
    // Son destekçi yazısı: sayacın altında/üstünde, boyutu (%) ve kaydırma (px)
    sonKonum: 'alt', sonBoyut: 100, sonX: 0, sonY: 0,
    // Sayaç rakamlarının opaklığı (%) ve duraklatılınca soluklaşsın mı
    // parlama: rakamların etrafında renkli hale (kapalıyken rakamlar keskin ve tam opak)
    saatOpaklik: 100, durdukSoluk: false, parlama: false,
    // Degrade: rakamlar renk → renk2 geçişli boyanır (açı derece)
    degrade: false, renk2: '#00e5ff', degradeAci: 90,
    // Kutu stili (arka plan kutusu açıkken): klasik | yuvarlak | cam | serit | neon | alt
    kutuStil: 'klasik',
    // Yayın saati: "8. SAAT" yazısı ({n} = kaçıncı saat). Yeri son destekçi yazısı gibi ayarlanır.
    yayinSaati: false, ysYazi: '{n}. SAAT', ysRenk: '#ffffff', ysKonum: 'ust', ysBoyut: 100, ysX: 0, ysY: 0,
    // Dış çizgi: rakamların etrafında renkli kontur (kalınlık px)
    cizgi: false, cizgiRenk: '#000000', cizgiKalinlik: 3,
  },
  webhookAnahtar: crypto.randomBytes(9).toString('hex'),
  // Bağış servisleri (Bynogame vb. bağışları bunlara iletir)
  streamlabsToken: '',
  streamelementsToken: '',
  // TL dışı bağışlar için 1 birim kaç TL. 0 = o para birimindeki bağışları sayma.
  kurlar: { USD: 0, EUR: 0 },
  // Kick sohbet komutu: yayıncı ve moderatörler "!subtime 10m" yazınca süre ekler
  // Komut listesi panelden düzenlenir. tur: bagis (TL) | abone | kicks | sure.
  // sabit boşsa miktar komutla yazılır ("!donate 600"); doluysa komut tek başına o miktarı ekler ("!papara" = 100 TL).
  chatKomut: {
    aktif: true, vip: false, kullanicilar: [],
    komutlar: [
      { ad: '!donate', tur: 'bagis', sabit: '' },
      { ad: '!subtime', tur: 'sure', sabit: '' },
      { ad: '!isim', tur: 'isim', sabit: '' }, // son destekçinin adını değiştirir (küfürlü isimler için)
    ],
  },
  // Bu kelimelerden birini içeren destekçi adları ekranda "Anonim" gösterilir (küçük/büyük harf fark etmez)
  yasakliKelimeler: [],
  // Paneldeki kartların sırası ve boyutları (panelden sürükle-bırak ile ayarlanır)
  panelDuzen: {},
};

function oku(dosya, yedek) {
  try { return JSON.parse(fs.readFileSync(dosya, 'utf8')); } catch { return yedek; }
}
function birlestir(a, b) {
  const o = { ...a };
  for (const k of Object.keys(b || {})) {
    o[k] = a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? birlestir(a[k], b[k]) : b[k];
  }
  return o;
}
let ayar = birlestir(VARSAYILAN_AYAR, oku(AYAR_DOSYA, {}));
// Eski sürümden geçiş: ayrı "ad" / "bagisAd" alanları → komut listesi
{
  const c = ayar.chatKomut;
  if ('ad' in c || 'bagisAd' in c) {
    const eski = oku(AYAR_DOSYA, {}).chatKomut || {};
    if (!Array.isArray(eski.komutlar)) {
      c.komutlar = [
        { ad: c.bagisAd || '!donate', tur: 'bagis', sabit: '' },
        { ad: c.ad || '!subtime', tur: 'sure', sabit: '' },
      ];
    }
    delete c.ad; delete c.bagisAd;
  }
  // Önceki sürümde duraklatınca soluklaşma varsayılan açıktı ve rakamlar saydam görünüyordu: bir kez kapat
  if (!ayar.keskinSaatGecisi) { ayar.gorunum.durdukSoluk = false; ayar.gorunum.parlama = false; ayar.keskinSaatGecisi = true; }
  // Eski kurulumlara "!isim" komutunu bir kez ekle (kullanıcı sonradan silerse geri eklenmez)
  if (!ayar.isimKomutuEklendi) {
    if (!c.komutlar.some(k => k.tur === 'isim') && !c.komutlar.some(k => k.ad.toLowerCase() === '!isim')) c.komutlar.push({ ad: '!isim', tur: 'isim', sabit: '' });
    ayar.isimKomutuEklendi = true;
  }
}
const ayarKaydet = () => fs.writeFileSync(AYAR_DOSYA, JSON.stringify(ayar, null, 2));
ayarKaydet();

// ---------- Sayaç durumu ----------
// Çalışırken "bitis" (bitiş anı, ms) esastır; dururken "kalan" (ms).
let durum = birlestir({
  calisiyor: false, bitis: 0, kalan: ayar.baslangicDakika * 60000, bitti: false,
  toplamEklenen: 0,
  istatistik: { bagis: 0, abone: 0, kicks: 0 },
  sonDestekci: null,
  gecmis: [],
  // Planlı başlangıç: { baslangic, bitis } (ms). Sayaç "baslangic" anında kendiliğinden başlar.
  plan: null,
  // Yayın saati ("8. SAAT"): sayacın çalışarak geçirdiği toplam süre. gecen = önceki çalışmalardan biriken ms,
  // calismaBas = sayacın son başladığı an (çalışırken). Duraklatınca geçen süre de durur.
  gecen: 0, calismaBas: 0,
}, oku(DURUM_DOSYA, {}));

let kaydetZaman = null;
function durumKaydet() {
  clearTimeout(kaydetZaman);
  kaydetZaman = setTimeout(() => fs.writeFile(DURUM_DOSYA, JSON.stringify(durum, null, 2), () => {}), 300);
}
const gecenMs = (an = Date.now()) => Math.max(0, durum.gecen + (durum.calisiyor ? an - durum.calismaBas : 0));
// Sayaç durmadan önce çağrılır: o ana kadar çalışılan süre biriken süreye eklenir
function calismaBitir(an = Date.now()) { if (durum.calisiyor) durum.gecen = gecenMs(an); }
const kalanMs = () => durum.calisiyor ? Math.max(0, durum.bitis - Date.now()) : Math.max(0, durum.kalan);

// Kullanıcı sınırı değil: aşırı uzun bir sayı yazılırsa sayaç "Infinity" olup durum dosyası bozulmasın
const TEKNIK_TAVAN = 1e15;
function kalanAyarla(ms) {
  ms = Math.min(TEKNIK_TAVAN, Math.max(0, Math.round(ms)));
  if (ayar.maksDakika > 0) ms = Math.min(ms, ayar.maksDakika * 60000);
  if (durum.calisiyor) durum.bitis = Date.now() + ms; else durum.kalan = ms;
  if (ms > 0) durum.bitti = false;
}

// ---------- Canlı yayın (SSE) ----------
const istemciler = new Set();
function yayinla(nesne) {
  const s = `data: ${JSON.stringify(nesne)}\n\n`;
  for (const r of istemciler) r.write(s);
}
// Katman sayfasının sürümü (dosyanın değişme zamanı). OBS'teki katman bunu görüp, dosya güncellenince kendini yeniler;
// böylece OBS'te tarayıcı kaynağını elle yenilemek gerekmez. Diske her seferinde bakmamak için 2 sn saklanır.
let katmanSurum = { deger: 0, zaman: 0 };
function katmanSurumu() {
  if (Date.now() - katmanSurum.zaman > 2000) {
    try { katmanSurum = { deger: fs.statSync(path.join(KOK, 'public', 'overlay.html')).mtimeMs, zaman: Date.now() }; } catch { katmanSurum.zaman = Date.now(); }
  }
  return katmanSurum.deger;
}
// Katman dosyası değişince bağlı katmanlara hemen haber ver (başka olay beklemeden yenilensinler)
let sonSurum = 0;
setInterval(() => { const v = katmanSurumu(); if (sonSurum && v !== sonSurum) yayinla(genelDurum()); sonSurum = v; }, 3000).unref();
function genelDurum() {
  return {
    type: 'durum', simdi: Date.now(), katmanSurum: katmanSurumu(),
    calisiyor: durum.calisiyor, bitis: durum.bitis, kalan: kalanMs(), bitti: durum.bitti, gecen: gecenMs(),
    toplamEklenen: durum.toplamEklenen, istatistik: durum.istatistik, sonDestekci: durum.sonDestekci,
    plan: durum.plan, gecmis: durum.gecmis.slice(0, 30), gorunum: ayar.gorunum, kick: kickDurum, servisler: servisDurum,
  };
}
// Anahtarlar panele/tarayıcıya geri gönderilmez, sadece "girilmiş mi" bilgisi gider
function ayarGuvenli() {
  const { streamlabsToken, streamelementsToken, ...a } = ayar;
  return { ...a, streamlabsVar: !!streamlabsToken, streamelementsVar: !!streamelementsToken };
}
const durumYayinla = () => { yayinla(genelDurum()); durumKaydet(); };

// Planlı başlangıç anı geldiyse sayacı başlat. Bitiş, başlangıç anına göre hesaplanır:
// program geç açılsa bile sayaç planlanan saatte biter (beklerken eklenen süreler de dahil).
function planKontrol() {
  const p = durum.plan;
  if (!p || durum.calisiyor || Date.now() < p.baslangic) return;
  durum.plan = null;
  durum.bitis = p.baslangic + durum.kalan;
  durum.calisiyor = true; durum.calismaBas = p.baslangic;
  log(`Planlı başlangıç: sayaç başladı, ${new Date(durum.bitis).toLocaleString('tr-TR')} itibarıyla bitecek.`);
  durumYayinla();
}
const tarihYazi = ms => new Date(ms).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Sayaç sıfıra ulaşınca durdur
setInterval(() => {
  planKontrol();
  if (durum.calisiyor && Date.now() >= durum.bitis) {
    calismaBitir(durum.bitis);
    durum.calisiyor = false; durum.kalan = 0; durum.bitti = true;
    log('Süre doldu! Subathon bitti.');
    durumYayinla();
  }
}, 250);

// ---------- Süre ekleme ----------
const TUR_ADI = { bagis: 'Bağış', abone: 'Abonelik', kicks: 'Kicks', manuel: 'Süre' };
const TUR_BIRIM = { bagis: 'TL', abone: 'abone', kicks: 'Kicks' };
// Hesaplama şekilleri (kural örneği: 200 TL = 10 dk):
//   oranti   → her miktar sayılır:                 100 TL = 5 dk,   300 TL = 15 dk
//   altsinir → kuraldaki miktarın altı sayılmaz:   100 TL = 0,      300 TL = 15 dk
//   tamkat   → sadece tam katları sayılır:         100 TL = 0,      300 TL = 10 dk
const HESAP_SEKILLERI = ['oranti', 'altsinir', 'tamkat'];
function sureHesapla(tur, miktar) {
  const k = ayar.kurallar[tur];
  if (!k || !k.aktif || !(k.miktar > 0) || !(miktar > 0)) return 0;
  let kat = miktar / k.miktar;
  if (ayar.hesapSekli === 'altsinir' && miktar < k.miktar) kat = 0;
  if (ayar.hesapSekli === 'tamkat') kat = Math.floor(kat + 1e-9); // 1e-9: 0.6/0.2 gibi kayan nokta hatalarına karşı
  return Math.round(kat * k.dakika * 60) * 1000; // saniyeye yuvarla
}
// Eksi miktar (bağış çıkarma) toplamı sıfırın altına düşürmez
const istatistikEkle = (tur, miktar) => { durum.istatistik[tur] = Math.max(0, durum.istatistik[tur] + miktar); };
// Süre eklemeyen bağış (alt sınırın altında ya da kural kapalı): sayaca dokunmaz ama istatistiğe ve geçmişe yazılır
function sureEklemeyenBagis(tur, miktar, kullanici, kaynak, giren) {
  const k = ayar.kurallar[tur];
  const sebep = !k?.aktif ? 'kural kapalı' : `${k.miktar} ${TUR_BIRIM[tur]} altı süre eklemez`;
  istatistikEkle(tur, miktar);
  durum.gecmis.unshift({ t: Date.now(), tur, miktar, ...isimAlanlari(kullanici), ms: 0, kaynak, not: sebep, ...(giren ? { giren } : {}) });
  durum.gecmis.length = Math.min(durum.gecmis.length, 200);
  durumYayinla();
  log(`${TUR_ADI[tur]}: ${kullanici || '-'} ${miktar} ${TUR_BIRIM[tur]} → süre eklenmedi (${sebep}).`);
}
// ---------- Küfür / istenmeyen isim filtresi ----------
// Yasaklı kelime listesindeki bir kelimeyi içeren isim ekranda "Anonim" görünür. Nokta, boşluk gibi
// araya konan işaretlerle kaçmayı da yakalar ("k.ü.f.ü.r"). Asıl isim sadece panelde görünür.
const sadelestir = s => String(s || '').toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]/gu, '');
function adFiltrele(ad) {
  const ham = String(ad || '').toLocaleLowerCase('tr'), sade = sadelestir(ad);
  for (const k of ayar.yasakliKelimeler || []) {
    const kk = String(k).toLocaleLowerCase('tr').trim(), ks = sadelestir(k);
    if ((kk && ham.includes(kk)) || (ks.length >= 2 && sade.includes(ks))) return 'Anonim';
  }
  return ad;
}
// Kayıt için isim alanları: ekranda görünen ad + filtrelendiyse asıl ad (sadece panel için)
function isimAlanlari(kullanici) {
  const asil = String(kullanici || '').slice(0, 40);
  const goster = adFiltrele(asil);
  return goster === asil ? { kullanici: asil } : { kullanici: goster, asilAd: asil };
}
// OBS katmanına giden veride asıl (filtrelenmiş) isim bulunmasın
const ekranIcin = k => { if (!k) return k; const { asilAd, ...gerisi } = k; return gerisi; };

// Son destekçinin adını değiştirir (!isim komutu ya da panel). Geçmişteki aynı kayıt da güncellenir.
function sonDestekciDegistir(yeniAd, kim) {
  const s = durum.sonDestekci;
  if (!s) { log(`İsim: ${kim || 'Panel'} değiştirmek istedi ama henüz son destekçi yok.`); return false; }
  const eski = s.asilAd || s.kullanici;
  const ad = String(yeniAd || '').replace(/^@/, '').trim().slice(0, 40) || 'Anonim';
  for (const k of [s, ...durum.gecmis.filter(g => g.t === s.t && g.tur === s.tur)]) { k.kullanici = ad; delete k.asilAd; }
  durumYayinla();
  log(`İsim: son destekçi "${eski}" → "${ad}" olarak değiştirildi (${kim || 'Panel'}).`);
  return true;
}

// giren: komutla elle girildiyse komutu yazan kişi (panel geçmişinde gösterilir, OBS'te gösterilmez)
function sureEkle({ tur, miktar = 0, kullanici = '', ms = null, kaynak = 'panel', giren = '' }) {
  miktar = Number(miktar) || 0;
  // Eksi miktar, aynı artı miktarın ekleyeceği süreyi geri alır
  const eklenecek = ms != null ? Math.round(Number(ms) || 0) : Math.sign(miktar) * sureHesapla(tur, Math.abs(miktar));
  if (!eklenecek) {
    if (ms == null && miktar !== 0 && tur in durum.istatistik) sureEklemeyenBagis(tur, miktar, kullanici, kaynak, giren);
    return 0;
  }
  const once = kalanMs();
  kalanAyarla(once + eklenecek);
  const gercek = kalanMs() - once;
  durum.toplamEklenen += gercek;
  if (tur in durum.istatistik) istatistikEkle(tur, miktar);
  const kayit = { t: Date.now(), tur, miktar, ...isimAlanlari(kullanici), ms: gercek, kaynak, ...(giren ? { giren: String(giren).slice(0, 40) } : {}) };
  if (kayit.asilAd) log(`Filtre: "${kayit.asilAd}" adı yasaklı kelime içerdiği için ekranda "Anonim" gösteriliyor.`);
  durum.gecmis.unshift(kayit);
  durum.gecmis.length = Math.min(durum.gecmis.length, 200);
  if (kullanici && tur !== 'manuel' && miktar > 0) durum.sonDestekci = kayit; // çıkarma "son destek" sayılmaz
  yayinla({ type: 'eklendi', ...ekranIcin(kayit) });
  durumYayinla();
  // Panelden elle eklenen sürede isim yoksa "Panel" yazar (eskiden "-" görünüyordu)
  log(`${TUR_ADI[tur] || tur}: ${kullanici || giren || (kaynak === 'panel' ? 'Panel' : '-')} ${miktar ? miktar + ' ' : ''}→ ${gercek >= 0 ? '+' : ''}${Math.round(gercek / 1000)} sn`);
  return gercek;
}

// ---------- Günlük ----------
const gunluk = [];
function log(m) {
  const satir = `[${new Date().toLocaleTimeString('tr-TR')}] ${m}`;
  console.log(satir);
  gunluk.unshift(satir); gunluk.length = Math.min(gunluk.length, 100);
  yayinla({ type: 'log', satir });
}

// ---------- Kick ----------
let kick = null;
let kickDurum = { durum: 'ayarsiz', mesaj: 'Kick kanal bilgisi girilmedi.' };
function kickDurumYaz(d, mesaj) { kickDurum = { durum: d, mesaj }; log('Kick: ' + mesaj); yayinla(genelDurum()); }

const sonOlaylar = new Map(); // aynı olay birden fazla kanaldan gelebilir → tekrar sayma
function tekrarMi(ad, d) {
  const anahtar = ad + '|' + JSON.stringify(d);
  const t = Date.now();
  for (const [k, v] of sonOlaylar) if (t - v > 15000) sonOlaylar.delete(k);
  if (sonOlaylar.has(anahtar)) return true;
  sonOlaylar.set(anahtar, t);
  return false;
}
const bilinmeyen = new Set();
const SESSIZ = new Set(['ChatMessageEvent', 'ChatMessageSentEvent', 'MessageDeletedEvent', 'PinnedMessageCreatedEvent',
  'PinnedMessageDeletedEvent', 'ChatroomUpdatedEvent', 'ChatroomClearEvent', 'UserBannedEvent', 'UserUnbannedEvent',
  'StreamHostEvent', 'StreamHostedEvent', 'PollUpdateEvent', 'PollDeleteEvent', 'LivestreamUpdated', 'ChannelSubscriptionEvent',
  'FollowersUpdated', 'LuckyUsersWhoGotGiftSubscriptionsEvent', 'GiftsLeaderboardUpdated', 'RewardRedeemedEvent']);

// "10m", "1h30m", "90sn", "2sa", "-5dk", "10" (birimsiz = dakika) → milisaniye. Anlaşılmazsa null.
const BIRIM = { saat: 3600, sa: 3600, h: 3600, dakika: 60, dk: 60, min: 60, m: 60, saniye: 1, sn: 1, s: 1 };
const BIRIM_RE = 'saat|sa|h|dakika|dk|min|m|saniye|sn|s';
function sureCoz(metin) {
  let s = String(metin || '').trim().toLowerCase().replace(/\s+/g, '');
  let isaret = 1;
  if (s[0] === '-' || s[0] === '+') { if (s[0] === '-') isaret = -1; s = s.slice(1); }
  if (!s || !new RegExp(`^(?:\\d+(?:[.,]\\d+)?(?:${BIRIM_RE})?)+$`).test(s)) return null;
  let sn = 0;
  for (const [, sayi, birim] of s.matchAll(new RegExp(`(\\d+(?:[.,]\\d+)?)(${BIRIM_RE})?`, 'g'))) {
    sn += parseFloat(sayi.replace(',', '.')) * BIRIM[birim || 'dk'];
  }
  return sn > 0 ? isaret * Math.min(TEKNIK_TAVAN, Math.round(sn) * 1000) : null;
}
function komutYetkisi(gonderen) {
  const k = ayar.chatKomut;
  const ad = String(gonderen?.slug || gonderen?.username || '').toLowerCase();
  const rozetler = (gonderen?.identity?.badges || []).map(b => b.type);
  if (rozetler.includes('broadcaster') || rozetler.includes('moderator')) return true;
  if (ayar.kanal && ad === String(ayar.kanal).toLowerCase()) return true;
  if (k.vip && rozetler.includes('vip')) return true;
  return k.kullanicilar.some(u => u.toLowerCase() === ad);
}
// "600", "600tl", "600₺", "1.500", "1500,50", "-600" (çıkarma) → sayı. Anlaşılmazsa null.
function tutarCoz(metin) {
  let s = String(metin || '').trim().toLowerCase().replace(/(tl|₺|try)$/, '');
  const isaret = s[0] === '-' ? -1 : 1;
  s = s.replace(/^[+-]/, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, ''); // 1.500 → 1500
  s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  return n > 0 ? isaret * Math.min(TEKNIK_TAVAN, n) : null;
}
// Komut türleri: ne eklediği ve birim adı. Tek seferde girilen miktarda üst sınır yoktur.
const KOMUT_TURLERI = {
  bagis: { birim: 'TL', kural: 'Bağış' },
  abone: { birim: 'abone', kural: 'Abonelik' },
  kicks: { birim: 'Kicks', kural: 'Kicks' },
  sure: { birim: '' },
  isim: { birim: '' }, // süre eklemez: son destekçinin adını değiştirir
};
const komutAdiTemizle = s => String(s || '').trim().split(/\s+/)[0].slice(0, 30);

// Bir komut tanımını doğrular. Hata metni ya da null döner.
function komutDogrula(c) {
  if (!c.ad) return 'Komut adı boş olamaz';
  if (!KOMUT_TURLERI[c.tur]) return `"${c.ad}" için tür seçilmedi`;
  if (c.sabit && c.tur !== 'isim') {
    const ok = c.tur === 'sure' ? sureCoz(c.sabit) != null : tutarCoz(c.sabit) != null;
    if (!ok) return `"${c.ad}" için sabit miktar anlaşılmadı: "${c.sabit}"` + (c.tur === 'sure' ? ' (örnek: 10m)' : ' (örnek: 600)');
  }
  return null;
}

function chatMesaji(d) {
  const k = ayar.chatKomut;
  if (!k.aktif) return;
  const parcalar = String(d.content || '').trim().split(/\s+/);
  const tanim = k.komutlar.find(c => c.ad.toLowerCase() === parcalar[0].toLowerCase());
  if (!tanim) return;
  const kim = d.sender?.username || '?';
  if (!komutYetkisi(d.sender)) return log(`Komut: ${kim} yetkisi olmadığı için "${d.content}" yok sayıldı.`);
  const t = KOMUT_TURLERI[tanim.tur];
  const ornek = `${tanim.ad} ${tanim.tur === 'sure' ? '10m' : tanim.tur === 'abone' ? '5' : '600'}`;

  if (tanim.tur === 'isim') {
    // "!isim Yeni Ad" → son destekçinin adı değişir; "!isim" tek başına → "Anonim"
    sonDestekciDegistir(parcalar.slice(1).join(' '), kim);
    return;
  }

  if (tanim.tur === 'sure') {
    // Sabit süre varsa yazılan her şey yok sayılır; yoksa komuttan sonraki her şey süre olarak okunur
    const ms = sureCoz(tanim.sabit || parcalar.slice(1).join(''));
    if (ms == null) return log(`Komut: ${kim} "${d.content}" yazdı ama süre anlaşılmadı. Örnek: ${ornek}`);
    // Süre komutu bir bağış değildir: OBS'te isim çıkmaz, panel geçmişinde kimin girdiği yazar
    sureEkle({ tur: 'manuel', ms, kaynak: 'komut', giren: kim });
    return;
  }

  // Bağış / abone / Kicks: "!komut 600 [ad]"  ya da sabit miktarlıysa "!komut [ad]"
  let miktar, adParcalari;
  if (tanim.sabit) {
    miktar = tutarCoz(tanim.sabit); adParcalari = parcalar.slice(1);
    if (adParcalari.length && tutarCoz(adParcalari[0]) != null) { // sabit komuta sayı yazılmış: isim sanma
      log(`Komut: ${tanim.ad} sabit ${tanim.sabit} ${t.birim} ekler, yazılan "${adParcalari[0]}" yok sayıldı.`);
      adParcalari = adParcalari.slice(1);
    }
  }
  else { miktar = tutarCoz(parcalar[1]); adParcalari = parcalar.slice(2); }
  if (miktar == null) return log(`Komut: ${kim} "${d.content}" yazdı ama miktar anlaşılmadı. Örnek: ${ornek}`);
  if (tanim.tur === 'abone') miktar = Math.sign(miktar) * Math.max(1, Math.round(Math.abs(miktar)));
  if (!ayar.kurallar[tanim.tur].aktif) return log(`Komut: "${t.kural}" kuralı kapalı olduğu için ${miktar} ${t.birim} süre eklemedi. Panelden kuralı aç.`);
  // Bağışçının adı komuttan sonra yazılır ("!donate 600 Ahmet"). Yazılmazsa "Anonim" sayılır:
  // komutu yazan moderatör bağışçı değildir, "son destekçi" olarak gösterilmemeli.
  const destekci = adParcalari.join(' ').replace(/^@/, '').slice(0, 40);
  if (miktar < 0) { // çıkarma: isim yazılmadıysa "Anonim" diye bir bağışçı uydurma
    log(`Komut: ${kim} ${-miktar} ${t.birim} çıkardı.`);
    sureEkle({ tur: tanim.tur, miktar, kullanici: destekci, kaynak: 'komut', giren: kim });
    return;
  }
  log(destekci ?`Komut: ${kim}, ${destekci} adına ${miktar} ${t.birim} girdi.`
               : `Komut: ${kim} ${miktar} ${t.birim} girdi. İsim yazılmadığı için "Anonim" gösteriliyor (örnek: ${tanim.ad} ${miktar} Ahmet).`);
  sureEkle({ tur: tanim.tur, miktar, kullanici: destekci || 'Anonim', kaynak: 'komut', giren: kim });
}

function kickOlay(ad, d) {
  const e = ad.replace(/^App\\Events\\/, '');
  if (e === 'ChatMessageEvent' || e === 'ChatMessageSentEvent') {
    if (!tekrarMi(e, d)) chatMesaji(d);
    return;
  }
  if (SESSIZ.has(e)) return;
  if (tekrarMi(e, d)) return;
  switch (e) {
    case 'SubscriptionEvent':
      return sureEkle({ tur: 'abone', miktar: 1, kullanici: d.username, kaynak: 'kick' });
    case 'GiftedSubscriptionsEvent': {
      const adet = Array.isArray(d.gifted_usernames) ? d.gifted_usernames.length : Number(d.quantity) || 1;
      return sureEkle({ tur: 'abone', miktar: Math.max(1, adet), kullanici: d.gifter_username || 'Anonim', kaynak: 'kick' });
    }
    case 'KicksGifted': {
      const miktar = Number(d.gift?.amount ?? d.amount ?? d.kicks) || 0;
      return sureEkle({ tur: 'kicks', miktar, kullanici: d.sender?.username || d.username || 'Anonim', kaynak: 'kick' });
    }
    case 'StreamerIsLive': return log('Kick: yayın başladı.');
    case 'StopStreamBroadcast': return log('Kick: yayın bitti.');
    default:
      if (!bilinmeyen.has(e)) { bilinmeyen.add(e); log(`Kick: tanınmayan olay "${e}" → ${JSON.stringify(d).slice(0, 300)}`); }
  }
}

function kickBaslat() {
  kick?.durdur(); kick = null;
  if (!ayar.chatroomId) return kickDurumYaz('ayarsiz', 'Kanal bilgisi girilmedi. Panelde "Kick Bağlantısı" adımlarını izleyin.');
  const b = new KickBaglanti({ chatroomId: ayar.chatroomId, kanalId: ayar.kanalId });
  kick = b;
  kickDurumYaz('baglaniyor', `${ayar.kanal || ayar.chatroomId} kanalına bağlanılıyor…`);
  b.on('baglandi', () => kickDurumYaz('bagli', `Bağlandı ✓ ${ayar.kanal || ''} dinleniyor${ayar.kanalId ? '' : ' (kanal numarası yok, Kicks gelmeyebilir)'}.`));
  b.on('koptu', ({ kod, bekle }) => kickDurumYaz('koptu', `Bağlantı koptu (kod ${kod}). ${bekle} sn sonra tekrar denenecek.`));
  b.on('uyari', m => log('Kick uyarı: ' + m));
  b.on('olay', (ad, d) => { try { kickOlay(ad, d); } catch (err) { log('Olay işlenemedi: ' + err.message); } });
  b.baslat().catch(err => kickDurumYaz('koptu', 'Bağlanamadı: ' + err.message));
}

// ---------- Streamlabs / StreamElements bağışları ----------
const servisler = {};
const servisDurum = {
  streamlabs: { durum: 'ayarsiz', mesaj: 'Anahtar girilmedi.' },
  streamelements: { durum: 'ayarsiz', mesaj: 'Anahtar girilmedi.' },
};
const gorulenBagislar = new Set();
const TL = new Set(['', 'TRY', 'TL']);

function bagisGeldi(b) {
  if (gorulenBagislar.has(b.id)) return;
  gorulenBagislar.add(b.id);
  if (gorulenBagislar.size > 2000) gorulenBagislar.delete(gorulenBagislar.values().next().value);
  let tl = b.miktar;
  if (!TL.has(b.paraBirimi)) {
    const kur = Number(ayar.kurlar?.[b.paraBirimi]) || 0;
    if (!kur) return log(`${b.servis}: ${b.kullanici} ${b.miktar} ${b.paraBirimi} bağışladı ama ${b.paraBirimi} kuru girilmediği için süre eklenmedi. Panelden kuru girebilir ya da chat komutuyla ekleyebilirsin.`);
    tl = Math.round(b.miktar * kur * 100) / 100;
    log(`${b.servis}: ${b.miktar} ${b.paraBirimi} → ${tl} TL olarak hesaplandı.`);
  }
  sureEkle({ tur: 'bagis', miktar: tl, kullanici: b.kullanici, kaynak: b.test ? 'test' : b.servis.toLowerCase() });
}

function servisBaslat(ad) {
  servisler[ad]?.durdur(); delete servisler[ad];
  const token = ad === 'streamlabs' ? ayar.streamlabsToken : ayar.streamelementsToken;
  const isim = ad === 'streamlabs' ? 'Streamlabs' : 'StreamElements';
  const yaz = (d, mesaj) => { servisDurum[ad] = { durum: d, mesaj }; log(`${isim}: ${mesaj}`); yayinla(genelDurum()); };
  if (!token) { servisDurum[ad] = { durum: 'ayarsiz', mesaj: 'Anahtar girilmedi.' }; yayinla(genelDurum()); return; }
  const b = ad === 'streamlabs' ? new StreamlabsBaglanti(token) : new StreamElementsBaglanti(token);
  servisler[ad] = b;
  yaz('baglaniyor', 'Bağlanılıyor…');
  b.on('baglandi', () => yaz('bagli', 'Bağlandı ✓ Bağışlar dinleniyor.'));
  b.on('koptu', ({ sebep, bekle }) => yaz('koptu', `Bağlantı yok (${sebep}). ${bekle} sn sonra tekrar denenecek.`));
  b.on('yetkisiz', () => yaz('hata', 'Anahtar reddedildi. Doğru anahtarı kopyaladığından emin ol.'));
  b.on('uyari', m => log(m));
  b.on('bagis', bg => { try { bagisGeldi(bg); } catch (err) { log('Bağış işlenemedi: ' + err.message); } });
  b.baslat();
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
function json(res, kod, nesne) { res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(nesne)); }
function govdeOku(req) {
  return new Promise(ok => {
    let s = ''; req.on('data', c => { s += c; if (s.length > 1e6) req.destroy(); });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { ok({}); } });
  });
}
function dosyaGonder(res, ad) {
  const p = path.join(KOK, 'public', ad);
  if (!p.startsWith(path.join(KOK, 'public'))) return json(res, 403, {});
  fs.readFile(p, (err, veri) => {
    if (err) return json(res, 404, { hata: 'Bulunamadı' });
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(veri);
  });
}
const sayi = (v, min = 0) => Math.max(min, Number(v) || 0);

const sunucu = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const yol = url.pathname;

  if (req.method === 'GET') {
    if (yol === '/' || yol === '/panel') return dosyaGonder(res, 'panel.html');
    if (yol === '/overlay') return dosyaGonder(res, 'overlay.html');
    if (yol === '/rehber') return dosyaGonder(res, 'rehber.html');
    if (yol === '/api/durum') return json(res, 200, { ...genelDurum(), ayar: ayarGuvenli(), gunluk });
    // Windows uygulamasının saat yanındaki simgesi için kısa özet
    if (yol === '/api/ozet') return json(res, 200, { kalan: kalanMs(), calisiyor: durum.calisiyor, bitti: durum.bitti, kick: kickDurum.durum });
    if (yol === '/api/akis') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(genelDurum())}\n\n`);
      istemciler.add(res);
      const canli = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clearInterval(canli); istemciler.delete(res); });
      return;
    }
  }

  // Dış bağış platformları / Streamer.bot vb. için: anahtar gerekli. GET veya POST.
  if (yol === '/api/webhook') {
    const g = req.method === 'POST' ? await govdeOku(req) : {};
    const p = k => g[k] ?? url.searchParams.get(k);
    if (p('anahtar') !== ayar.webhookAnahtar) return json(res, 403, { hata: 'Anahtar yanlış' });
    const tur = p('tur') || 'bagis';
    if (!['bagis', 'abone', 'kicks', 'dakika'].includes(tur)) return json(res, 400, { hata: 'tur: bagis | abone | kicks | dakika' });
    const eklendi = tur === 'dakika'
      ? sureEkle({ tur: 'manuel', ms: sayi(p('miktar')) * 60000, kullanici: p('kullanici'), kaynak: 'webhook' })
      : sureEkle({ tur, miktar: sayi(p('miktar')), kullanici: p('kullanici'), kaynak: 'webhook' });
    return json(res, 200, { ok: true, eklenenSaniye: Math.round(eklendi / 1000) });
  }

  // Panel uçları: yalnızca JSON POST (başka sitelerin tarayıcı üzerinden tetiklemesini engeller)
  if (req.method === 'POST' && yol.startsWith('/api/')) {
    if (!String(req.headers['content-type'] || '').includes('application/json')) return json(res, 415, { hata: 'JSON gerekli' });
    const g = await govdeOku(req);

    if (yol === '/api/kontrol') {
      switch (g.islem) {
        case 'baslat':
          if (durum.plan) { durum.plan = null; log('Plan iptal edildi (sayaç elle başlatıldı).'); }
          if (!durum.calisiyor && kalanMs() > 0) { durum.bitis = Date.now() + durum.kalan; durum.calisiyor = true; durum.calismaBas = Date.now(); log('Sayaç başlatıldı.'); }
          break;
        case 'duraklat':
          if (durum.calisiyor) { durum.kalan = kalanMs(); calismaBitir(); durum.calisiyor = false; log('Sayaç duraklatıldı.'); }
          break;
        case 'ayarla': {
          kalanAyarla(sayi(g.dakika) * 60000);
          // Günlüğe yazılanı değil uygulanan süreyi yaz (negatif/geçersiz → 0, üst sınır varsa sınır)
          const k = kalanMs(), kdk = Math.round(k / 60000);
          log(`Süre ${k < 60000 && k > 0 ? Math.round(k / 1000) + ' sn' : kdk + ' dk'} olarak ayarlandı.` + (ayar.maksDakika > 0 && k >= ayar.maksDakika * 60000 && sayi(g.dakika) > ayar.maksDakika ? ` (üst sınır ${ayar.maksDakika} dk)` : ''));
          break;
        }
        case 'planla': {
          // baslangic boşsa ya da geçmişteyse sayaç hemen çalışır ve tam "bitis" anında biter
          const simdi = Date.now(), bitis = Number(g.bitis), bas = Number(g.baslangic) || 0;
          if (!(bitis > simdi)) return json(res, 400, { hata: 'Bitiş zamanı ileride olmalı' });
          if (bas && bitis <= bas) return json(res, 400, { hata: 'Bitiş, başlangıçtan sonra olmalı' });
          if (bas > simdi) {
            calismaBitir(simdi);
            durum.calisiyor = false;
            kalanAyarla(bitis - bas);
            durum.plan = { baslangic: bas, bitis: bas + durum.kalan };
            log(`Plan: sayaç ${tarihYazi(bas)} anında başlayacak, ${tarihYazi(durum.plan.bitis)} anında bitecek.`);
          } else {
            durum.plan = null;
            if (!durum.calisiyor) durum.calismaBas = simdi;
            durum.calisiyor = true;
            kalanAyarla(bitis - simdi);
            log(`Bitiş ${tarihYazi(durum.bitis)} olarak ayarlandı, sayaç çalışıyor.`);
          }
          durum.bitti = false;
          break;
        }
        case 'gecenAyarla': {
          // Yayın saatini elle düzelt (örn. program kapanıp açıldıysa ya da sayaç yayın ortasında kurulduysa)
          const ms = Math.min(TEKNIK_TAVAN, Math.max(0, Math.round(sayi(g.dakika) * 60000)));
          durum.gecen = ms; durum.calismaBas = Date.now();
          log(`Yayın süresi ${Math.floor(ms / 3600000)} sa ${Math.round(ms % 3600000 / 60000)} dk olarak ayarlandı.`);
          break;
        }
        case 'planIptal':
          if (durum.plan) { durum.plan = null; log('Planlı başlangıç iptal edildi.'); }
          break;
        case 'sifirla':
          durum.calisiyor = false; durum.kalan = ayar.baslangicDakika * 60000; durum.bitti = false; durum.toplamEklenen = 0;
          durum.istatistik = { bagis: 0, abone: 0, kicks: 0 }; durum.sonDestekci = null; durum.gecmis = []; durum.plan = null;
          durum.gecen = 0; durum.calismaBas = 0;
          log('Sayaç ve istatistikler sıfırlandı.');
          break;
        default: return json(res, 400, { hata: 'Bilinmeyen işlem' });
      }
      durumYayinla();
      return json(res, 200, { ok: true });
    }

    if (yol === '/api/ekle') {
      const tur = g.tur;
      let eklendi;
      if (tur === 'dakika') eklendi = sureEkle({ tur: 'manuel', ms: (Number(g.miktar) || 0) * 60000, kullanici: g.kullanici, kaynak: 'panel' });
      else if (['bagis', 'abone', 'kicks'].includes(tur)) eklendi = sureEkle({ tur, miktar: sayi(g.miktar), kullanici: g.kullanici, kaynak: g.test ? 'test' : 'panel' });
      else return json(res, 400, { hata: 'Bilinmeyen tür' });
      return json(res, 200, { ok: true, eklenenSaniye: Math.round(eklendi / 1000) });
    }

    if (yol === '/api/ayar') {
      const k = g.kurallar || {};
      for (const t of ['bagis', 'abone', 'kicks']) {
        if (!k[t]) continue;
        ayar.kurallar[t] = { aktif: !!k[t].aktif, miktar: sayi(k[t].miktar), dakika: sayi(k[t].dakika) };
      }
      if (g.baslangicDakika != null) ayar.baslangicDakika = sayi(g.baslangicDakika);
      if (HESAP_SEKILLERI.includes(g.hesapSekli)) ayar.hesapSekli = g.hesapSekli;
      if (g.maksDakika != null) ayar.maksDakika = sayi(g.maksDakika);
      if (g.gorunum) ayar.gorunum = birlestir(ayar.gorunum, g.gorunum);
      if (g.yeniAnahtar) ayar.webhookAnahtar = crypto.randomBytes(9).toString('hex');
      if (g.chatKomut) {
        const c = g.chatKomut;
        if (Array.isArray(c.komutlar)) { // önce doğrula, hata varsa hiçbir ayar değişmesin
          const liste = c.komutlar.slice(0, 30).map(x => ({
            ad: komutAdiTemizle(x?.ad), tur: String(x?.tur || ''), sabit: String(x?.sabit ?? '').trim().slice(0, 20),
          })).filter(x => x.ad);
          const gorulen = new Set();
          for (const x of liste) {
            const h = komutDogrula(x);
            if (h) return json(res, 400, { hata: h });
            if (gorulen.has(x.ad.toLowerCase())) return json(res, 400, { hata: `"${x.ad}" komutu iki kez yazılmış` });
            gorulen.add(x.ad.toLowerCase());
          }
          ayar.chatKomut.komutlar = liste;
        }
        if (c.aktif != null) ayar.chatKomut.aktif = !!c.aktif;
        if (c.vip != null) ayar.chatKomut.vip = !!c.vip;
        if (Array.isArray(c.kullanicilar)) ayar.chatKomut.kullanicilar = c.kullanicilar.map(u => String(u).trim().replace(/^@/, '')).filter(Boolean).slice(0, 100);
      }
      if (Array.isArray(g.yasakliKelimeler)) ayar.yasakliKelimeler = g.yasakliKelimeler.map(s => String(s).trim().slice(0, 40)).filter(Boolean).slice(0, 300);
      if (g.panelDuzen && typeof g.panelDuzen === 'object') {
        // { sayfa: [ { id, w (2-12 sütun), h (px ya da 0 = otomatik) } ] }
        const temiz = {};
        for (const [sayfa, liste] of Object.entries(g.panelDuzen).slice(0, 20)) {
          if (!Array.isArray(liste)) continue;
          temiz[String(sayfa).slice(0, 30)] = liste.slice(0, 40).map(x => ({
            id: String(x?.id || '').slice(0, 30), w: Math.min(12, Math.max(2, Math.round(Number(x?.w) || 6))),
            h: Math.min(3000, Math.max(0, Math.round(Number(x?.h) || 0))),
          })).filter(x => x.id);
        }
        ayar.panelDuzen = temiz;
      }
      if (g.kurlar) for (const [k, v] of Object.entries(g.kurlar)) if (/^[A-Z]{3}$/.test(k)) ayar.kurlar[k] = sayi(v);
      const yenidenBaglan = [];
      if (typeof g.streamlabsToken === 'string') { ayar.streamlabsToken = g.streamlabsToken.trim(); yenidenBaglan.push('streamlabs'); }
      if (typeof g.streamelementsToken === 'string') { ayar.streamelementsToken = g.streamelementsToken.trim(); yenidenBaglan.push('streamelements'); }
      ayarKaydet();
      yenidenBaglan.forEach(servisBaslat);
      if (ayar.maksDakika > 0 && kalanMs() > ayar.maksDakika * 60000) kalanAyarla(kalanMs());
      durumYayinla();
      return json(res, 200, { ok: true, ayar: ayarGuvenli() });
    }

    if (yol === '/api/kanal') {
      let bilgi = null;
      if (g.metin) bilgi = kanalBilgisiCoz(g.metin);
      else if (g.chatroomId) bilgi = { chatroomId: String(g.chatroomId).replace(/\D/g, ''), kanalId: String(g.kanalId || '').replace(/\D/g, ''), kanal: g.kanal || '' };
      if (!bilgi?.chatroomId) return json(res, 400, { hata: 'Kanal bilgisi çözülemedi. Sayfanın tamamını kopyaladığınızdan emin olun.' });
      ayar.chatroomId = bilgi.chatroomId; ayar.kanalId = bilgi.kanalId || ''; ayar.kanal = bilgi.kanal || g.kanal || ayar.kanal;
      ayarKaydet();
      kickBaslat();
      return json(res, 200, { ok: true, ...bilgi });
    }
    if (yol === '/api/sondestekci') {
      if (!sonDestekciDegistir(g.ad, 'Panel')) return json(res, 400, { hata: 'Henüz son destekçi yok' });
      return json(res, 200, { ok: true });
    }
    if (yol === '/api/kanal-kes') {
      ayar.chatroomId = ''; ayar.kanalId = ''; ayarKaydet(); kickBaslat();
      return json(res, 200, { ok: true });
    }
  }
  json(res, 404, { hata: 'Bulunamadı' });
});

sunucu.on('error', err => {
  if (err.code === 'EADDRINUSE') console.error(`\n${ayar.port} portu kullanımda. Program zaten açık olabilir: http://localhost:${ayar.port}\n`);
  else console.error(err);
  process.exit(1);
});
sunucu.listen(ayar.port, '127.0.0.1', () => {
  console.log('\n  ==== Kick Subathon Timer ====');
  console.log(`  Kontrol paneli : http://localhost:${ayar.port}`);
  console.log(`  OBS katmanı    : http://localhost:${ayar.port}/overlay`);
  console.log('  Kapatmak için bu pencereyi kapatın.\n');
  kickBaslat();
  planKontrol(); // program planlanan saatten sonra açıldıysa sayaç kaldığı yerden doğru süreyle başlar
  servisBaslat('streamlabs');
  servisBaslat('streamelements');
});
