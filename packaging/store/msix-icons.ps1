param(
    [Parameter(Mandatory = $true)][string]$InputFile,
    [Parameter(Mandatory = $true)][string]$Directory
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$source = [System.Drawing.Image]::FromFile($InputFile)
try {
    foreach ($size in 44, 50, 150) {
        $icon = [System.Drawing.Bitmap]::new($size, $size)
        try {
            $draw = [System.Drawing.Graphics]::FromImage($icon)
            try {
                $draw.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $draw.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
                $draw.DrawImage($source, 0, 0, $size, $size)
            } finally { $draw.Dispose() }
            $icon.Save((Join-Path $Directory "Logo$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        } finally { $icon.Dispose() }
    }
} finally { $source.Dispose() }
