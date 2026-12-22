# 장면 그림 원본(art/scenes-raw/<id>/*.png)을 앱용으로 줄여 public/scenes/<id>/*.jpg에 넣는다.
#   powershell -ExecutionPolicy Bypass -File scripts/pack-scenes.ps1 [-Only boss,mom] [-Raw art\scenes-3d]
# 말하는 입(-talk)·눈 감은(-blink) 그림은 AI가 그림 전체를 다시 그려서 1~2px씩 어긋난다.
# 그대로 갈아 끼우면 화면이 떨리므로, 바뀐 부분(입·눈)만 찾아 기본 표정 그림 위에 부드럽게 붙인다.
param([string]$Only = "", [string]$Raw = "art\scenes-raw", [int]$Width = 960, [int]$Quality = 82)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$raw = Join-Path $root $Raw
$dst = Join-Path $root "public\scenes"

Add-Type -ReferencedAssemblies System.Drawing -Path (Join-Path $PSScriptRoot "ScenePack.cs")

$ids = Get-ChildItem $raw -Directory | ForEach-Object Name
if ($Only) { $ids = $ids | Where-Object { ($Only -split ",") -contains $_ } }
foreach ($id in $ids) {
  $in = Join-Path $raw $id
  $out = Join-Path $dst $id
  New-Item -ItemType Directory -Force $out | Out-Null
  Write-Output "== $id"
  foreach ($png in Get-ChildItem $in -Filter *.png) {
    $name = $png.BaseName
    if ($name -match '^(.+)-(talk|blink)$') {
      $basePng = Join-Path $in "$($Matches[1]).png"
      $info = ""
      $bmp = [ScenePack]::Patch($basePng, $png.FullName, [ref]$info)
      Write-Output "  $name : $info"
    } else {
      $bmp = New-Object System.Drawing.Bitmap $png.FullName
    }
    [ScenePack]::SaveJpeg($bmp, (Join-Path $out "$name.jpg"), $Width, $Quality)
    $bmp.Dispose()
  }
}
