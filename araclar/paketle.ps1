# Arkadaşa gönderilecek, kurulum gerektirmeyen paketi hazırlar:
#   dagitim\KickSubathonTimer\
#     KickSubathonTimer.exe   ← çift tıkla (siyah pencere yok, saatin yanında simge)
#     BENI-OKU.txt
#     KULLANIM-REHBERI.html   ← her bölümün ayrıntılı anlatımı
#     uygulama\               ← sunucu, panel, taşınabilir Node.js, yedek Baslat.bat
#   dagitim\KickSubathonTimer.zip            ← kurulumsuz kullanım (çıkar, çalıştır)
#   dagitim\KickSubathonTimer-Kurulum.exe    ← tek dosyalık kurulum programı (zip'i içinde taşır)
# Uygulama ayrıca proje klasörüne de kopyalanır (kendi bilgisayarında Baslat.bat yerine kullanmak için).
$ErrorActionPreference = 'Stop'
$kok = Split-Path $PSScriptRoot -Parent
$uygKaynak = Join-Path $PSScriptRoot 'uygulama'
$dagitim = Join-Path $kok 'dagitim'
$hedef = Join-Path $dagitim 'KickSubathonTimer'
$uyg = Join-Path $hedef 'uygulama'
$zip = Join-Path $dagitim 'KickSubathonTimer.zip'

if (Test-Path $hedef) { Remove-Item -Recurse -Force $hedef }
if (Test-Path $zip) { Remove-Item -Force $zip }
New-Item -ItemType Directory -Force (Join-Path $uyg 'node') | Out-Null

# 1) Windows uygulaması: Windows'un kendi C# derleyicisiyle (internetten bir şey indirilmez)
Write-Host 'Uygulama derleniyor...'
& (Join-Path $uygKaynak 'ikon.ps1') | Out-Null
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe = Join-Path $hedef 'KickSubathonTimer.exe'
& $csc /nologo /target:winexe /codepage:65001 /optimize+ "/win32icon:$(Join-Path $uygKaynak 'ikon.ico')" "/out:$exe" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll (Join-Path $uygKaynak 'KickSubathonTimer.cs')
if ($LASTEXITCODE -ne 0) { throw 'Uygulama derlenemedi' }
try { Copy-Item $exe (Join-Path $kok 'KickSubathonTimer.exe') -Force }
catch { Write-Host 'Not: proje klasöründeki KickSubathonTimer.exe açık olduğu için güncellenemedi (paket yine de hazırlandı).' }

# 2) Sunucu ve panel
foreach ($f in 'server.js', 'kick.js', 'bagis.js', 'package.json', 'Baslat.bat', 'README.md') {
  Copy-Item (Join-Path $kok $f) $uyg
}
Copy-Item -Recurse (Join-Path $kok 'public') $uyg
Copy-Item (Join-Path $kok 'BENI-OKU.txt') $hedef
# Kullanım rehberi: zip'in en üstünde çift tıklanarak da açılsın (panelden /rehber ile de açılır)
Copy-Item (Join-Path $kok 'public\rehber.html') (Join-Path $hedef 'KULLANIM-REHBERI.html')
# veri\ klasörü bilerek kopyalanmaz: arkadaş temiz ayarlarla ve kendine ait webhook anahtarıyla başlar.

# 3) Taşınabilir Node.js
$node = (Get-Command node -ErrorAction Stop).Source
Copy-Item $node (Join-Path $uyg 'node\node.exe')

Compress-Archive -Path $hedef -DestinationPath $zip -CompressionLevel Optimal
$mb = [math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host "`nHazir: $zip ($mb MB)"

# 4) Tek dosyalık kurulum programı: az önceki zip'i içine gömer
Write-Host 'Kurulum programı derleniyor...'
$kurulum = Join-Path $dagitim 'KickSubathonTimer-Kurulum.exe'
if (Test-Path $kurulum) { Remove-Item -Force $kurulum }
& $csc /nologo /target:winexe /codepage:65001 /optimize+ "/win32icon:$(Join-Path $uygKaynak 'ikon.ico')" "/out:$kurulum" "/resource:$zip,payload.zip" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll (Join-Path $uygKaynak 'Kurulum.cs')
if ($LASTEXITCODE -ne 0) { throw 'Kurulum programı derlenemedi' }
$mb = [math]::Round((Get-Item $kurulum).Length / 1MB, 1)
Write-Host "Hazir: $kurulum ($mb MB)`n"
