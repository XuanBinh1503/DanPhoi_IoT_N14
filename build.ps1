$defaultIdeCli = Join-Path $env:LOCALAPPDATA "Programs\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"
$pathCli = (Get-Command arduino-cli -ErrorAction SilentlyContinue).Source
$cliPath = if (Test-Path $defaultIdeCli) { $defaultIdeCli } elseif ($pathCli) { $pathCli } else { $defaultIdeCli }

if (-not (Test-Path $cliPath)) {
    Write-Host "[ERROR] arduino-cli.exe not found at: $cliPath" -ForegroundColor Red
    exit 1
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Building ESP32 Firmware for Wokwi Simulation...        " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$sketchDir = Join-Path $PSScriptRoot "firmware\sketch"
$outputDir = Join-Path $PSScriptRoot "firmware\build"
$libDir = Join-Path $PSScriptRoot "firmware\lib"

if (-not (Test-Path $outputDir)) {
    New-Item -ItemType Directory -Force -Path $outputDir | Out-Null
}

& $cliPath compile --fqbn esp32:esp32:esp32 --libraries $libDir --output-dir $outputDir $sketchDir

if ($LASTEXITCODE -eq 0) {
    Copy-Item (Join-Path $outputDir "sketch.ino.bin") (Join-Path $outputDir "sketch.bin") -Force -ErrorAction SilentlyContinue
    Copy-Item (Join-Path $outputDir "sketch.ino.elf") (Join-Path $outputDir "sketch.elf") -Force -ErrorAction SilentlyContinue
    Write-Host "`n[SUCCESS] Compilation completed!" -ForegroundColor Green
    Write-Host "  - Binary: firmware/build/sketch.bin" -ForegroundColor Green
    Write-Host "  - ELF:    firmware/build/sketch.elf" -ForegroundColor Green
    Write-Host "You can now run Wokwi simulation in VS Code or web!" -ForegroundColor Yellow
} else {
    Write-Host "`n[FAILED] Compilation failed. Please inspect errors above." -ForegroundColor Red
}
