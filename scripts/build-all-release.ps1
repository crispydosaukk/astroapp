Write-Host "==========================================" -ForegroundColor Cyan
Write-Host " AstroParihar - Android Release Build" -ForegroundColor Yellow
Write-Host " Building AAB and APK (v1.0.8 / versionCode 9)" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Cyan

$androidDir = "C:\Users\PC\Desktop\astroparihar-app\android"

# Set process priority to BelowNormal so system stays responsive
$process = [System.Diagnostics.Process]::GetCurrentProcess()
$process.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal

# 1. Clean previous build outputs
Write-Host "`n[1/4] Cleaning previous output files..." -ForegroundColor Cyan
$aabSource = "C:\Users\PC\Desktop\astroparihar-app\android\app\build\outputs\bundle\release\app-release.aab"
$apkSource = "C:\Users\PC\Desktop\astroparihar-app\android\app\build\outputs\apk\release\app-release.apk"

if (Test-Path $aabSource) { Remove-Item -Path $aabSource -Force }
if (Test-Path $apkSource) { Remove-Item -Path $apkSource -Force }

Set-Location $androidDir

# 2. Run Gradle bundleRelease and assembleRelease
Write-Host "`n[2/4] Running Gradle bundleRelease and assembleRelease..." -ForegroundColor Cyan
cmd.exe /c "gradlew.bat bundleRelease assembleRelease --no-daemon --max-workers=2 --gradle-user-home C:\Users\PC\.gradle-cli -x lint -x lintVitalRelease -x lintVitalAnalyzeRelease"

# 3. Verify outputs
Write-Host "`n[3/4] Verifying generated artifacts..." -ForegroundColor Cyan
$appVersion = "1.0.8"

$aabDestDesktop = "C:\Users\PC\Desktop\AstroParihar-v$appVersion.aab"
$aabDestDesktopLatest = "C:\Users\PC\Desktop\AstroParihar-Latest.aab"
$aabDestProject = "C:\Users\PC\Desktop\astroparihar-app\app-release.aab"

$apkDestDesktop = "C:\Users\PC\Desktop\AstroParihar-v$appVersion.apk"
$apkDestDesktopLatest = "C:\Users\PC\Desktop\AstroParihar-Latest.apk"
$apkDestProject = "C:\Users\PC\Desktop\astroparihar-app\app-release.apk"

$buildSuccess = $true

if (Test-Path $aabSource) {
    Copy-Item -Path $aabSource -Destination $aabDestDesktop -Force
    Copy-Item -Path $aabSource -Destination $aabDestDesktopLatest -Force
    Copy-Item -Path $aabSource -Destination $aabDestProject -Force
    $aabSize = [math]::Round((Get-Item $aabSource).Length / 1MB, 2)
    Write-Host "[SUCCESS] AAB generated successfully ($aabSize MB):" -ForegroundColor Green
    Write-Host "  -> $aabDestDesktop" -ForegroundColor Yellow
    Write-Host "  -> $aabDestProject" -ForegroundColor Yellow
} else {
    Write-Host "[FAILED] AAB was not generated at $aabSource" -ForegroundColor Red
    $buildSuccess = $false
}

if (Test-Path $apkSource) {
    Copy-Item -Path $apkSource -Destination $apkDestDesktop -Force
    Copy-Item -Path $apkSource -Destination $apkDestDesktopLatest -Force
    Copy-Item -Path $apkSource -Destination $apkDestProject -Force
    $apkSize = [math]::Round((Get-Item $apkSource).Length / 1MB, 2)
    Write-Host "[SUCCESS] APK generated successfully ($apkSize MB):" -ForegroundColor Green
    Write-Host "  -> $apkDestDesktop" -ForegroundColor Yellow
    Write-Host "  -> $apkDestProject" -ForegroundColor Yellow
} else {
    Write-Host "[FAILED] APK was not generated at $apkSource" -ForegroundColor Red
    $buildSuccess = $false
}

if ($buildSuccess) {
    Write-Host "`n[4/4] All Android artifacts built successfully!" -ForegroundColor Green
} else {
    Write-Host "`n[4/4] Build completed with errors. Check Gradle logs." -ForegroundColor Red
    exit 1
}
