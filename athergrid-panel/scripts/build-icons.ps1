# Raster exports of public/icons/athergrid.svg for installed PWA and iOS icons.
Add-Type -AssemblyName System.Drawing
$iconDirectory = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../public/icons'))
foreach ($iconSize in @(180, 192, 512)) {
  $bitmap = New-Object System.Drawing.Bitmap($iconSize, $iconSize)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#0c1012'))
  $graphics.ScaleTransform(($iconSize / 512.0), ($iconSize / 512.0))
  $faces = @(
    @{ Color = '#b5f3d2'; Points = @(256,126,372,193,256,260,140,193) },
    @{ Color = '#63b58c'; Points = @(140,207,248,270,248,386,140,323) },
    @{ Color = '#97e8bf'; Points = @(264,270,372,207,372,323,264,386) }
  )
  foreach ($face in $faces) {
    $points = New-Object 'System.Drawing.PointF[]' 4
    for ($i = 0; $i -lt 4; $i++) { $points[$i] = New-Object System.Drawing.PointF($face.Points[$i * 2], $face.Points[$i * 2 + 1]) }
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml($face.Color))
    $graphics.FillPolygon($brush, $points)
    $brush.Dispose()
  }
  $bitmap.Save((Join-Path $iconDirectory "athergrid-$iconSize.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bitmap.Dispose()
}
