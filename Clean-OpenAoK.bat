@echo off
setlocal DisableDelayedExpansion
set "CLEAN_SELF=%~f0"
set "CLEAN_PREVIEW=0"
set "CLEAN_EXTENDED=0"
:options
if "%~1"=="" goto run
if /i "%~1"=="/preview" (
    set "CLEAN_PREVIEW=1"
) else if /i "%~1"=="/extended" (
    set "CLEAN_EXTENDED=1"
) else (
    echo Usage: Clean-OpenAoK.bat [/extended] [/preview]
    exit /b 2
)
shift
goto options
:run
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command "$s=[IO.File]::ReadAllText($env:CLEAN_SELF); & ([scriptblock]::Create($s.Substring($s.IndexOf('# POWER'+'SHELL_BODY'))))"
set "result=%errorlevel%"
if "%CLEAN_PREVIEW%"=="0" pause
exit /b %result%
# POWERSHELL_BODY
$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $env:CLEAN_SELF
function Test-OpenAoKRepository($dir) {
    $cmake = Join-Path $dir 'CMakeLists.txt'
    if (!(Test-Path -LiteralPath $cmake -PathType Leaf)) { return $false }
    if (((Get-Item -LiteralPath $dir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ((Get-Item -LiteralPath $cmake -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }
    return [bool](Select-String -LiteralPath $cmake -Pattern '^\s*project\s*\(\s*OpenAoK\b' -Quiet)
}

if (Test-OpenAoKRepository $scriptDir) {
    $repo = $scriptDir
    $root = Split-Path -Parent $repo
} else {
    $root = $scriptDir
    $repo = Join-Path $root 'OpenAoK-source'
    if (!(Test-OpenAoKRepository $repo)) { throw 'Не найден корень проекта OpenAoK.' }
}
if (!$root -or $root -eq [IO.Path]::GetPathRoot($root) -or
    ((Get-Item -LiteralPath $root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Небезопасный рабочий каталог.'
}
Write-Host "OpenAoK  $repo"
$preview = $env:CLEAN_PREVIEW -eq '1'
$items = New-Object 'System.Collections.Generic.List[object]'
$links = [IO.FileAttributes]::ReparsePoint

function Test-LocalPath($path) {
    $full = [IO.Path]::GetFullPath($path)
    if (!$full.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { return $false }
    while ($full -ne $root) {
        if (![IO.File]::Exists($full) -and ![IO.Directory]::Exists($full)) { return $false }
        if ([IO.File]::GetAttributes($full) -band $links) { return $false }
        $full = [IO.Path]::GetDirectoryName($full)
    }
    return $true
}

function Add-TemporaryFile($file, $group, $proof) {
    if ($file.Attributes -band $links) { return }
    $items.Add([pscustomobject]@{ Path=$file.FullName; Size=$file.Length
        Time=$file.LastWriteTimeUtc; Group=$group; Proof=$proof })
}

function Get-CleanupHash($path) {
    $stream = [IO.File]::OpenRead($path)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
    finally { $sha.Dispose(); $stream.Dispose() }
}

function Find-PayloadFiles($folder, $base, $map, $proof) {
    foreach ($file in Get-ChildItem -LiteralPath $folder -Force) {
        if ($file.Attributes -band $links) { continue }
        if ($file.PSIsContainer) {
            Find-PayloadFiles $file.FullName $base $map $proof
            continue
        }
        $key = $file.FullName.Substring($base.Length+1).Replace('\','/')
        $entry = $map.PSObject.Properties[$key]
        if ($entry -and $entry.Value.bytes -eq $file.Length -and
            $entry.Value.sha256 -eq (Get-CleanupHash $file.FullName)) {
            Add-TemporaryFile $file $base $proof
        }
    }
}

if (!(Test-LocalPath "$repo\CMakeLists.txt")) { throw 'Не найден корень проекта OpenAoK.' }
Write-Host 'Проверка временных файлов OpenAoK. Закройте сборщик и запись тестов.'
$installer = "$root\OpenAoK-build-support\installer"
if (Test-LocalPath $installer) {
    foreach ($work in Get-ChildItem -LiteralPath $installer -Directory) {
        if ($work.Name -notmatch '^work-\d{8}-\d{6}$' -or ($work.Attributes -band $links)) { continue }
        $manifest = Join-Path $work.FullName 'payload-manifest.json'
        if (!(Test-LocalPath $manifest)) { continue }
        $map = Get-Content -LiteralPath $manifest -Encoding UTF8 -Raw | ConvertFrom-Json
        if (!$map.PSObject.Properties['.openaok-worldcraft']) { continue }
        foreach ($name in 'payload','Archive verification','Archive test') {
            $folder = Join-Path $work.FullName $name
            if (Test-LocalPath $folder) { Find-PayloadFiles $folder $folder $map $manifest }
        }
    }
}
foreach ($check in Get-ChildItem -LiteralPath $repo -Directory -Filter 'verify-*') {
    if ($check.Attributes -band $links) { continue }
    $tour = Join-Path $check.FullName 'pov-catalog\tour'
    if (!(Test-LocalPath $tour)) { continue }
    foreach ($file in Get-ChildItem -LiteralPath $tour -File -Filter '*.bmp') {
        if ($file.Length -ne 1440122 -or $file.Name -notmatch '^\d+(-\d+)?\.bmp$') { continue }
        $log = Join-Path $tour 'times.csv'
        if ($file.Name -match '^10\d{3}\.bmp$' -and (Test-LocalPath "$tour\input.csv")) { $log = "$tour\input.csv" }
        if (Test-LocalPath $log) { Add-TemporaryFile $file $tour $log }
    }
}
# Галереи используют свои каталоги frames. Здесь только готовые видеозаписи.
foreach ($video in 'drive\POV-controls.mp4','installed-052\POV-052.mp4','rotor\Mills.mp4') {
    $movie = "$root\outputs\pov-check\$video"
    $frames = Join-Path (Split-Path $movie) 'frames'
    if (!(Test-LocalPath $movie) -or !(Test-LocalPath $frames)) { continue }
    $mp4 = Get-Item -LiteralPath $movie
    if ($mp4.Length -lt 1MB) { continue }
    foreach ($file in Get-ChildItem -LiteralPath $frames -File -Filter '*.png') {
        if ($file.Name -match '^\d+\.png$' -and $file.LastWriteTimeUtc -le $mp4.LastWriteTimeUtc) {
            Add-TemporaryFile $file $frames $movie
        }
    }
}
function Find-BuildFiles($folder) {
    foreach ($file in Get-ChildItem -LiteralPath $folder -Force) {
        if ($file.Attributes -band $links) { continue }
        if ($file.PSIsContainer) {
            # Входим только в известные каталоги сборки, исключая зависимости.
            if ($folder -eq $build -and $file.Name -notmatch '^(CMakeFiles|data-tools|Testing|air-(focused|tmp|verified)|pov-(360|catalog|compare|detail|drive|final\d+|lab|rotor)|pr\d+|pr-pov-check|random-map-check|shadow-video|unit-camera|Debug|Release|RelWithDebInfo|MinSizeRel)$') { continue }
            if ($file.Name -match '^(_deps|deps|dependencies|third.party|external|extern|genieutils|vendor|vcpkg_installed|node_modules|assets|mods|.*\.dir)$' -and
                $file.Name -notin 'OpenAoK.dir','dump_dat.dir','boo.dir','foo.dir') { continue }
            Find-BuildFiles $file.FullName
        } elseif ($file.Extension -in '.obj','.o','.log' -or $file.Name -eq 'CMakeCache.txt') {
            Add-TemporaryFile $file $folder "$repo\CMakeLists.txt"
        }
    }
}

function Invoke-CleanupGroup($title, $confirmation) {
    Write-Host $title
    if (!$items.Count) { Write-Host 'Временных файлов для удаления нет.'; return }
    foreach ($g in $items | Group-Object Group) {
        Write-Host ('{0}   {1} файлов   {2:N2} МБ' -f $g.Name,$g.Count,(($g.Group | Measure-Object Size -Sum).Sum / 1MB))
    }
    Write-Host ('Итого {0} файлов, {1:N2} МБ' -f $items.Count,(($items | Measure-Object Size -Sum).Sum / 1MB))
    if ($preview) { return }
    if ((Read-Host "Для удаления введите $confirmation, для отмены нажмите Enter") -cne $confirmation) { Write-Host 'Отменено.'; return }
    $bytes = 0L
    $count = 0
    foreach ($item in $items) {
        try {
            if (!(Test-LocalPath $item.Path) -or !(Test-LocalPath $item.Proof)) { continue }
            $file = Get-Item -LiteralPath $item.Path -Force
            if ($file.PSIsContainer -or $file.Length -ne $item.Size -or $file.LastWriteTimeUtc -ne $item.Time) { continue }
            Remove-Item -LiteralPath $file.FullName -Force
            $bytes += $item.Size
            $count++
        } catch { Write-Warning $_.Exception.Message }
    }
    Write-Host ('Удалено {0} файлов ({1:N2} МБ). Пропущено {2}.' -f $count,($bytes / 1MB),($items.Count-$count))
}

Invoke-CleanupGroup 'Безопасная очистка' 'YES'
if ($env:CLEAN_EXTENDED -eq '1') {
    $items.Clear()
    $build = Join-Path $repo 'build'
    if (Test-LocalPath $build) { Find-BuildFiles $build }
    Invoke-CleanupGroup 'Расширенная очистка. После удаления кэша заново настройте CMake и пересоберите проект.' 'DELETE BUILD'
}
