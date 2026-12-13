# Uygulama simgesini (ikon.ico) üretir: koyu yuvarlak kare üstünde Kick yeşili kronometre.
# Küçük boyutlar (16-48) klasik bitmap, büyükler PNG olarak saklanır; saat yanında da net görünür.
param([string]$Cikis = "$PSScriptRoot\ikon.ico")
Add-Type -AssemblyName System.Drawing

function Ciz([int]$n) {
  $bmp = New-Object System.Drawing.Bitmap $n, $n, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'
  # arka plan: koyu yuvarlak kare
  $r = [single]($n * 0.22); $s = [single]($n - 1)
  $yol = New-Object System.Drawing.Drawing2D.GraphicsPath
  $yol.AddArc(0, 0, 2*$r, 2*$r, 180, 90); $yol.AddArc($s-2*$r, 0, 2*$r, 2*$r, 270, 90)
  $yol.AddArc($s-2*$r, $s-2*$r, 2*$r, 2*$r, 0, 90); $yol.AddArc(0, $s-2*$r, 2*$r, 2*$r, 90, 90); $yol.CloseFigure()
  $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 16, 20, 24))), $yol)
  $yesil = [System.Drawing.Color]::FromArgb(255, 83, 252, 24)
  # kronometre gövdesi
  $cx = $n / 2; $cy = $n * 0.565; $yr = $n * 0.295; $kal = [Math]::Max(1.6, $n * 0.095)
  $kalem = New-Object System.Drawing.Pen $yesil, ([single]$kal)
  $g.DrawEllipse($kalem, [single]($cx - $yr), [single]($cy - $yr), [single](2*$yr), [single](2*$yr))
  # tepe düğmesi (küçük boyutlarda çizilmez, kalabalık olmasın)
  if ($n -ge 24) {
    $dw = $n * 0.2; $dh = $n * 0.085
    $g.FillRectangle((New-Object System.Drawing.SolidBrush $yesil), [single]($cx - $dw/2), [single]($cy - $yr - $kal/2 - $dh*1.2), [single]$dw, [single]$dh)
  }
  # ibre
  $ibre = New-Object System.Drawing.Pen $yesil, ([single]([Math]::Max(1.4, $kal * 0.85)))
  $ibre.StartCap = 'Round'; $ibre.EndCap = 'Round'
  $a = -55 * [Math]::PI / 180
  $g.DrawLine($ibre, [single]$cx, [single]$cy, [single]($cx + [Math]::Cos($a) * $yr * 0.62), [single]($cy + [Math]::Sin($a) * $yr * 0.62))
  $g.Dispose()
  return $bmp
}

# Klasik ICO bitmap'i: BITMAPINFOHEADER + 32 bit BGRA (alttan üste) + boş AND maskesi
function Dib($bmp) {
  $n = $bmp.Width
  $veri = $bmp.LockBits((New-Object System.Drawing.Rectangle 0, 0, $n, $n), 'ReadOnly', ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb))
  $satir = $n * 4
  $piks = New-Object byte[] ($satir * $n)
  for ($y = 0; $y -lt $n; $y++) {
    [System.Runtime.InteropServices.Marshal]::Copy([IntPtr]($veri.Scan0.ToInt64() + $y * $veri.Stride), $piks, ($n - 1 - $y) * $satir, $satir)
  }
  $bmp.UnlockBits($veri)
  $maske = [int][Math]::Ceiling($n / 32.0) * 4 * $n
  $ms = New-Object System.IO.MemoryStream
  $w = New-Object System.IO.BinaryWriter $ms
  $w.Write([UInt32]40); $w.Write([Int32]$n); $w.Write([Int32]($n * 2)); $w.Write([UInt16]1); $w.Write([UInt16]32)
  $w.Write([UInt32]0); $w.Write([UInt32]($piks.Length + $maske)); $w.Write([Int32]0); $w.Write([Int32]0); $w.Write([UInt32]0); $w.Write([UInt32]0)
  $w.Write($piks)
  $w.Write((New-Object byte[] $maske))
  $w.Flush()
  return ,$ms.ToArray()
}

function Png($bmp) {
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  return ,$ms.ToArray()
}

$boyutlar = 16, 20, 24, 32, 40, 48, 64, 128, 256
$resimler = foreach ($b in $boyutlar) {
  $bmp = Ciz $b
  if ($b -le 48) { ,(Dib $bmp) } else { ,(Png $bmp) }
  $bmp.Dispose()
}

$out = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter $out
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]$boyutlar.Count)
$ofset = 6 + 16 * $boyutlar.Count
for ($i = 0; $i -lt $boyutlar.Count; $i++) {
  $b = $boyutlar[$i]; $veri = $resimler[$i]
  $kenar = $(if ($b -ge 256) { 0 } else { $b })
  $w.Write([byte]$kenar); $w.Write([byte]$kenar); $w.Write([byte]0); $w.Write([byte]0)
  $w.Write([UInt16]1); $w.Write([UInt16]32); $w.Write([UInt32]$veri.Length); $w.Write([UInt32]$ofset)
  $ofset += $veri.Length
}
foreach ($veri in $resimler) { $w.Write($veri) }
$w.Flush()
[System.IO.File]::WriteAllBytes($Cikis, $out.ToArray())
Write-Output "ikon: $Cikis"
# Önizleme için 256 px PNG (pakete girmez)
$on = Ciz 256; $on.Save([IO.Path]::ChangeExtension($Cikis, '.png'), [System.Drawing.Imaging.ImageFormat]::Png); $on.Dispose()
