$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore,WindowsBase
$root = Split-Path -Parent $PSScriptRoot
$stream = [System.IO.File]::OpenRead((Join-Path $root 'public/mayak-logo.webp'))
try {
  $decoder = [System.Windows.Media.Imaging.BitmapDecoder]::Create($stream, [System.Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat, [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
  $source = $decoder.Frames[0]
} finally { $stream.Dispose() }
foreach ($size in @(192, 512)) {
  $visual = New-Object System.Windows.Media.DrawingVisual
  $context = $visual.RenderOpen()
  $context.DrawImage($source, (New-Object System.Windows.Rect 0,0,$size,$size))
  $context.Close()
  $bitmap = New-Object System.Windows.Media.Imaging.RenderTargetBitmap $size,$size,96,96,([System.Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($visual)
  $encoder = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $output = [System.IO.File]::Create((Join-Path $root "public/icon-$size.png"))
  try { $encoder.Save($output) } finally { $output.Dispose() }
}
