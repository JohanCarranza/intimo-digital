# Genera versiones livianas de las imagenes en images/opt.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\optimizar-imagenes.ps1
# Para agregar una imagen nueva, suma una linea a $tareas: origen, destino, ancho maximo, alto maximo, formato.
Add-Type -AssemblyName System.Drawing
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$src = Join-Path $root 'images'
$out = Join-Path $src 'opt'
New-Item -ItemType Directory -Force $out | Out-Null

$tareas = @(
  # Noticias (fotos grandes -> JPG 960 px)
  @('Alianza vs cali.png',                     'news-alianza-cali.jpg', 960, 1600, 'jpg'),
  @('Cristian-Neira-vuelve-Alianza-Lima.png',  'news-neira.jpg',        960, 1600, 'jpg'),
  @('HJw7QEDX0AAtiXV.png',                     'news-antoni.jpg',       960, 1600, 'jpg'),
  @('Renzo garces.jpg',                        'news-garces.jpg',       960, 1600, 'jpg'),
  # Jugadores (fondo blanco -> JPG 480 px)
  @('ADVINCULA.png',  'player-luis-advincula.jpg',      480, 480, 'jpg'),
  @('E. CASTILLO.png','player-eryc-castillo.jpg',       480, 480, 'jpg'),
  @('GARCES.png',     'player-renzo-garces.jpg',        480, 480, 'jpg'),
  @('VELEZ.png',      'player-jairo-velez.jpg',         480, 480, 'jpg'),
  @('VISCARRA.png',   'player-guillermo-viscarra.jpg',  480, 480, 'jpg'),
  # Escudos (transparentes -> PNG 96 px)
  @('Alianza Lima.png',  'crest-alianza-lima.png',  96, 96, 'png'),
  @('2 de mayo.png',     'crest-2-de-mayo.png',     96, 96, 'png'),
  @('Chankas-CYC.png',   'crest-los-chankas.png',   96, 96, 'png'),
  @('Cienciano.png',     'crest-cienciano.png',     96, 96, 'png'),
  @('Universitario.png', 'crest-universitario.png', 96, 96, 'png')
)

$jpgCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 80L

foreach ($t in $tareas) {
  $origen = Join-Path $src $t[0]
  if (-not (Test-Path $origen)) { Write-Host "Falta: $($t[0])"; continue }
  try {
    $img = [System.Drawing.Image]::FromFile($origen)
  } catch { Write-Host "No se pudo leer: $($t[0])"; continue }
  $escala = [Math]::Min([double]1, [Math]::Min([double]$t[2] / $img.Width, [double]$t[3] / $img.Height))
  $w = [int][Math]::Round($img.Width * $escala); $h = [int][Math]::Round($img.Height * $escala)
  $fmt = if ($t[4] -eq 'png') { [System.Drawing.Imaging.PixelFormat]::Format32bppArgb } else { [System.Drawing.Imaging.PixelFormat]::Format24bppRgb }
  $bmp = New-Object System.Drawing.Bitmap $w, $h, $fmt
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  if ($t[4] -eq 'jpg') { $g.Clear([System.Drawing.Color]::White) } else { $g.Clear([System.Drawing.Color]::Transparent) }
  $g.DrawImage($img, 0, 0, $w, $h)
  $destino = Join-Path $out $t[1]
  if ($t[4] -eq 'jpg') { $bmp.Save($destino, $jpgCodec, $params) } else { $bmp.Save($destino, [System.Drawing.Imaging.ImageFormat]::Png) }
  $g.Dispose(); $bmp.Dispose(); $img.Dispose()
  $kb = [Math]::Round((Get-Item $destino).Length / 1KB)
  Write-Host ("{0} -> {1} ({2}x{3}, {4} KB)" -f $t[0], $t[1], $w, $h, $kb)
}
