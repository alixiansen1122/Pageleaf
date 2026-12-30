$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
function New-Ink([string]$color) { [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($color)) }
function New-PathInk([string]$color,[float]$size) { [Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml($color),$size) }
function CoverPolygon($graphics,$color,$points) {
    $vertices = [Drawing.PointF[]]@(for($i=0;$i -lt $points.Count;$i+=2) { [Drawing.PointF]::new($points[$i],$points[$i+1]) })
    $graphics.FillPolygon((New-Ink $color),$vertices)
}
$bytes = [IO.MemoryStream]::new()
$icon = [IO.BinaryWriter]::new($bytes)
$icon.Write([UInt16]0); $icon.Write([UInt16]1)
$sizes=@(16,24,32,48,64,128,256)
$icon.Write([UInt16]$sizes.Count)
$content = [IO.MemoryStream]::new()
foreach($size in $sizes){
    $image=[Drawing.Bitmap]::new($size,$size)
    $g=[Drawing.Graphics]::FromImage($image)
    $g.SmoothingMode='AntiAlias'
    $g.ScaleTransform($size/40.0,$size/40.0)
    $brush=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,40,40),[Drawing.ColorTranslator]::FromHtml('#45b397'),[Drawing.ColorTranslator]::FromHtml('#10544b'),65)
    $path=[Drawing.Drawing2D.GraphicsPath]::new()
    $path.AddArc(1,1,21,21,180,90);$path.AddArc(18,1,21,21,270,90);$path.AddArc(18,18,21,21,0,90);$path.AddArc(1,18,21,21,90,90);$path.CloseFigure()
    $g.FillPath($brush,$path)
    $path.Reset();$path.AddBezier(8,12,12,12,16,14,18,16);$path.AddLine(18,16,18,31);$path.AddBezier(18,31,16,28,11,26,8,26);$path.CloseFigure()
    $g.FillPath((New-Ink '#cbf4dc'),$path)
    $path.Reset();$path.AddBezier(21,17,23,12,28,9,32,8);$path.AddLine(32,8,32,20);$path.AddBezier(32,20,32,25,26,29,21,31);$path.CloseFigure()
    $g.FillPath((New-Ink '#f8fff6'),$path)
    $g.DrawBezier((New-PathInk '#208975' 1.5),22,30,22,26,26,18,29,14)
    $offset=$content.Position
    $image.Save($content,[Drawing.Imaging.ImageFormat]::Png)
    $icon.Write([byte]($size%256));$icon.Write([byte]($size%256));$icon.Write([UInt16]0);$icon.Write([UInt16]1);$icon.Write([UInt16]32)
    $icon.Write([uint32]($content.Position-$offset)); $icon.Write([uint32](6+16*$sizes.Count+$offset))
    $g.Dispose();$image.Dispose()
}
$icon.Write($content.ToArray())
[IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'Pageleaf.ico'),$bytes.ToArray())
$icon.Dispose()
$folder=New-Item -Force -ItemType Directory -Path (Join-Path $PSScriptRoot '../Demo/插图')
$sky=[Drawing.Bitmap]::new(1520,420)
$g=[Drawing.Graphics]::FromImage($sky)
$g.SmoothingMode='AntiAlias'
$g.TextRenderingHint='AntiAliasGridFit'
$g.FillRectangle([Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,1520,421),[Drawing.ColorTranslator]::FromHtml('#10283f'),[Drawing.ColorTranslator]::FromHtml('#428e91'),84),0,0,1520,420)
$seed=[Random]::new(9)
for ($i=0;$i -lt 3400;$i++){
    $x=$seed.Next(1520);$y=$seed.Next(420)
    if($i -gt 550){$x=565+0.98*$y+($seed.NextDouble()+$seed.NextDouble()+$seed.NextDouble()-1.5)*174}
    $r=if($i -lt 45){3.4}elseif($i -lt 550){2.1}else{1.4}
    $dot=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb($seed.Next(40,208),244,249,236))
    $g.FillEllipse($dot,$x,$y,$r,$r);$dot.Dispose()
}
CoverPolygon $g '#2c646e' @(0,236,120,306,170,285,234,297,263,292,324,322,380,316,527,364,587,350,730,399,1063,319,1107,332,1206,261,1247,269,1360,232,1415,255,1520,214,1520,420,0,420)
CoverPolygon $g '#1b4553' @(0,248,75,273,175,327,310,315,495,373,530,365,699,403,813,395,856,375,904,385,1037,353,1179,343,1270,308,1351,310,1434,266,1520,290,1520,420,0,420)
CoverPolygon $g '#112f3d' @(0,290,70,327,122,333,205,362,290,352,367,379,410,366,575,408,832,420,1015,370,1132,385,1288,328,1311,334,1342,316,1386,345,1520,288,1520,420,0,420)
$stroke=New-PathInk '#a9d6ce' 2
$stroke.DashPattern=[single[]]@(5,6)
$g.DrawLine($stroke,439,117,967,76);$g.DrawLine($stroke,967,76,728,308);$g.DrawLine($stroke,728,308,439,117)
$star=New-Ink '#ffeabc'
foreach($node in @(@(439,117,'织女星',302,98),@(967,76,'天津四',1004,56),@(728,308,'牛郎星',766,294))){
    $x=$node[0];$y=$node[1]
    foreach($r in @(30,19,11)){$g.FillEllipse([Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(27,255,239,187)),($x-$r),($y-$r),(2*$r),(2*$r))}
    $g.FillEllipse($star,($x-7),($y-7),14,14)
    $g.DrawString($node[2],[Drawing.Font]::new('Microsoft YaHei',22),$star,$node[3],$node[4])
}
$sky.Save((Join-Path $folder.FullName '三角星图.png'),[Drawing.Imaging.ImageFormat]::Png)
$g.Dispose();$sky.Dispose()
