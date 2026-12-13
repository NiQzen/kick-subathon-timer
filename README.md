# Kick Subathon Timer

Kick yayınında **abonelik, hediye abonelik, Kicks ve bağış** geldikçe sayaca otomatik süre ekleyen subathon sayacı. OBS'e tarayıcı kaynağı olarak eklenir.

Ek paket kurmak gerekmez, sadece **Node.js 22 veya üstü** yeterli.

## Çalıştırma

1. `KickSubathonTimer.exe` uygulamasına çift tıkla. Siyah pencere açılmaz.
2. Kontrol paneli kendi penceresinde açılır (Chrome ya da Edge uygulama penceresi; adres çubuğu, sekme yok).
3. Saatin yanında yeşil kronometre simgesi çıkar. Panel küçültülünce görev çubuğundan kalkıp bu simgeye gizlenir. Panel kapansa da sayaç arka planda çalışır; simgeye tıklayınca panel geri gelir, sağ tıklayıp **Kapat** deyince tamamen kapanır. Simgenin üstüne gelince kalan süre görünür.
4. Kapatınca durum kaydedilir, tekrar açınca kaldığı yerden devam eder.

`Baslat.bat` yedek yöntem olarak duruyor (siyah pencereli, panel tarayıcı sekmesinde açılır). Paneli OBS'in içine yerleştirmek için: OBS → Docks → Custom Browser Docks → URL `http://localhost:3737`.

Uygulamayı ve zip'i yeniden üretmek için `paketle.bat` (Windows'un kendi C# derleyicisini kullanır, internetten bir şey indirmez).

## Dağıtım

`paketle.bat` iki şey üretir, ikisinde de Node.js gömülüdür (karşı tarafın hiçbir şey kurmasına gerek yok):

- `dagitim/KickSubathonTimer-Kurulum.exe`: tek dosyalık kurulum. `%LOCALAPPDATA%\Programs\KickSubathonTimer` klasörüne kurar (yönetici izni gerekmez), Başlat menüsü / masaüstü kısayolu ekler, Windows "Uygulamalar" listesinde görünür. Yeniden çalıştırınca günceller; `uygulama\veri` (ayarlar, sayaç) korunur. Kaldırma `KickSubathonTimer.exe --kaldir` ile yapılır ve sadece kurulumun yazdığı `kurulum.txt` olan klasörde çalışır.
- `dagitim/KickSubathonTimer.zip`: kurulumsuz sürüm (çıkar, `KickSubathonTimer.exe`'yi aç).

## Süre kuralları

Panelde "Süre Kuralları" bölümünden ayarlanır. Varsayılan kurallar: 200 TL = 10 dk, 1 abone = 10 dk, 500 Kicks = 10 dk.

Kuraldaki miktardan farklı tutarların nasıl sayılacağı da orada seçilir (örnek kural: 200 TL = 10 dk):

| Seçenek | 100 TL | 300 TL | 1000 TL |
|---|---|---|---|
| **Alt sınır** (varsayılan): kuraldaki miktarın altı süre eklemez, üstü orantılı | süre eklemez | 15 dk | 50 dk |
| **Tam katlar**: sadece kuraldaki miktarın tam katları sayılır | süre eklemez | 10 dk | 50 dk |
| **Orantılı**: her miktar sayılır | 5 dk | 15 dk | 50 dk |

Süre eklemeyen bağışlar da toplam bağış istatistiğine ve "Son Eklenenler" listesine ("süre eklemedi" diye) yazılır, OBS'te animasyon çıkmaz. Bu ayar Kick'ten, bağış sitelerinden, chat komutlarından ve webhook'tan gelen her şey için geçerlidir.

Her kural tek tek açılıp kapatılabilir. "Sayaç üst sınırı" ile sayacın gösterebileceği en fazla süre belirlenebilir (0 = sınırsız).

## Kick bağlantısı

Abonelikler, hediye abonelikler ve Kicks otomatik algılanır. Kick'e giriş yapmak gerekmez.

1. Panelde kanal adını yaz, **Kanal bilgisini aç** düğmesine bas.
2. Açılan sayfada `Ctrl+A`, `Ctrl+C`.
3. Paneldeki kutuya yapıştır, **Kaydet ve Bağlan**.

Sağ üstteki nokta yeşil olunca bağlantı tamamdır.

## TL bağışlar (Bynogame vb.)

Kick'in kendi TL bağış sistemi yok. Bağışlar şu yollarla sayaca girer:

- **Otomatik, Streamlabs / StreamElements üzerinden (önerilen):** Bynogame ve benzeri siteler bağışları bu servislere iletir. Paneldeki "Bağış Siteleri" bölümüne kullandığın servisin anahtarını yapıştır:
  - Streamlabs: Ayarlar → API Settings → API Tokens → "Your Socket API Token"
  - StreamElements: profil resmi → kanal adı → Show secrets → "JWT Token"

  Bynogame'de bildirim servisi olarak aynı servisin seçili olması gerekir. TL dışı bağışlar için panelden USD/EUR kuru girilebilir; kur 0 ise o bağış sayılmaz, sadece günlüğe yazılır.
- **Chat komutu:** Papara/IBAN gibi sisteme düşmeyen bağışlar için bir moderatör sohbete `!donate 600` yazar; süre bağış kuralına göre hesaplanır (aşağıya bak).
- **Otomatik:** Bağış sitesi, Streamer.bot veya kendi botun paneldeki webhook adresini çağırabilir:

  ```
  http://localhost:3737/api/webhook?anahtar=ANAHTAR&tur=bagis&miktar=200&kullanici=Ali
  ```

  `tur`: `bagis` | `abone` | `kicks` | `dakika` (doğrudan dakika ekler). Sunucu sadece bu bilgisayardan erişilebilir.

## Chat komutları

Komutları paneldeki "Chat Komutları" bölümünden kendin oluşturursun. Yayıncı ve moderatörler Kick sohbetine yazınca çalışır. Her komutun üç ayarı var:

- **Komut:** sohbete yazılacak kelime (`!donate`, `!papara`, `!bagis`…)
- **Ne ekler:** TL bağış, abone, Kicks ya da doğrudan süre. Bağış/abone/Kicks, paneldeki süre kuralına göre hesaplanır.
- **Sabit miktar:** boşsa miktar komutla birlikte yazılır; doluysa komut tek başına o miktarı ekler.

Örnekler (kural 200 TL = 10 dk iken):

| Komut ayarı | Sohbete yazılan | Sonuç |
|---|---|---|
| `!donate`, TL bağış, sabit boş | `!donate 600` | 600 TL → +30 dk |
| | `!donate 200 Ahmet` | Ahmet'ten 200 TL → +10 dk |
| `!papara`, TL bağış, sabit `100` | `!papara Mehmet` | Mehmet'ten 100 TL → +5 dk |
| `!sub`, abone, sabit boş | `!sub 3` | 3 abone → +30 dk |
| `!subtime`, süre, sabit boş | `!subtime 1h30m` | +1,5 saat (`-5m` çıkarır) |
| `!bonus`, süre, sabit `15m` | `!bonus` | +15 dk |

Tutar yazımı: `600`, `600tl`, `1.500`, `1500,50`. Süre yazımı: `10m`, `1h30m`, `45s`, `-5m`; Türkçe birimler de olur: `10dk`, `2sa`, `30sn`. Normal izleyicilerin yazdığı komut yok sayılır. Panelden VIP'lere izin verilebilir veya ek kişiler eklenebilir. Tek seferde girilen süre ya da miktarda üst sınır yoktur. Tutarın başına `-` konursa (`!donate -600`) o bağış geri alınır: süre ve toplam azalır (sıfırın altına inmez). Bağış/abone/Kicks komutları istatistiğe ve "son destekçi" yazısına da işlenir.

## OBS'e ekleme

1. OBS → Kaynaklar → **+** → **Tarayıcı**
2. URL: `http://localhost:3737/overlay`
3. Genişlik `900`, Yükseklik `300` (boyuta göre ayarla)

Arka plan şeffaftır. Yazı tipi, renk, boyut, başlık, "+10dk" animasyonu ve son destekçi yazısı panelden değiştirilir; OBS'te anında güncellenir.

## Dosyalar

- `server.js` sayaç ve web sunucusu
- `kick.js` Kick canlı bağlantısı
- `bagis.js` Streamlabs / StreamElements bağış bağlantısı
- `public/panel.html` kontrol paneli
- `public/overlay.html` OBS katmanı
- `public/rehber.html` kullanım rehberi (panelde "Rehber", pakette `KULLANIM-REHBERI.html`)
- `veri/` ayarlar, sayaç durumu ve `sunucu.log` (otomatik oluşur)
- `araclar/uygulama/KickSubathonTimer.cs` Windows uygulaması (saat yanı simgesi, panel penceresi)
- `araclar/uygulama/Kurulum.cs` tek dosyalık kurulum programı (zip'i içine gömer)
- `araclar/uygulama/ikon.ps1` uygulama simgesini üretir
- `araclar/paketle.ps1` uygulamayı derler ve `dagitim/KickSubathonTimer.zip`'i hazırlar
