@echo off
title CricketLive Stream Setup
color 0A

echo.
echo  ==========================================
echo   CricketLive - Stream Setup
echo   Phone Camera to 10k Users (FREE)
echo  ==========================================
echo.

:: ── Check mediamtx.exe ──
if not exist "mediamtx.exe" (
    echo  [!] mediamtx.exe nahi mila!
    echo.
    echo  Download karo yahan se:
    echo  https://github.com/bluenviron/mediamtx/releases/latest
    echo.
    echo  File: mediamtx_vX.X.X_windows_amd64.zip
    echo  Extract karke mediamtx.exe is folder mein daalo:
    echo  %~dp0
    echo.
    echo  Phir yeh script dobara chalao.
    echo.
    pause
    start https://github.com/bluenviron/mediamtx/releases/latest
    exit /b 1
)

:: ── Phone IP input ──
echo  Apne phone ka IP daalo (IP Webcam app mein dikhta hai)
echo  Example: 192.168.1.5
echo.
set /p PHONE_IP="  Phone IP: "

if "%PHONE_IP%"=="" (
    echo  [!] IP nahi diya. Script band ho rahi hai.
    pause
    exit /b 1
)

:: ── Update mediamtx.yml with entered IP ──
echo.
echo  [*] Config update ho rahi hai...

:: Replace IP in yml using PowerShell
powershell -Command "(Get-Content 'mediamtx.yml') -replace '192\.168\.\d+\.\d+', '%PHONE_IP%' | Set-Content 'mediamtx.yml'"

echo  [OK] mediamtx.yml updated — Phone IP: %PHONE_IP%
echo.

:: ── Start MediaMTX ──
echo  [*] MediaMTX start ho raha hai...
echo.
echo  HLS URLs ready honge:
echo    Camera 1: http://localhost:8888/cam1/index.m3u8
echo    Camera 2: http://localhost:8888/cam2/index.m3u8
echo    Camera 3: http://localhost:8888/cam3/index.m3u8
echo.

:: Start MediaMTX in new window
start "MediaMTX - Stream Server" cmd /k "mediamtx.exe mediamtx.yml"

timeout /t 3 /nobreak >nul

:: ── Cloudflare Tunnel ──
echo  ==========================================
echo   Internet pe expose karna hai? (Cloudflare)
echo  ==========================================
echo.
echo  Isse duniya mein koi bhi stream dekh sakta hai (FREE)
echo.
set /p CF_CHOICE="  Cloudflare tunnel start karo? (y/n): "

if /i "%CF_CHOICE%"=="y" (
    :: Check cloudflared
    where cloudflared >nul 2>&1
    if errorlevel 1 (
        echo.
        echo  [!] cloudflared nahi mila!
        echo  Download karo: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
        echo  cloudflared.exe ko is folder mein daalo ya PATH mein add karo.
        echo.
        echo  Abhi sirf local HLS chal raha hai: http://localhost:8888/cam1/index.m3u8
        echo.
        start https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
    ) else (
        echo.
        echo  [*] Cloudflare tunnel start ho raha hai...
        echo  Ek public URL milega — woh URL admin panel mein daalo!
        echo.
        start "Cloudflare Tunnel" cmd /k "cloudflared tunnel --url http://localhost:8888"
        echo.
        echo  [OK] Dono windows mein URLs dekho.
        echo  Public URL format: https://xxxx-xxxx.trycloudflare.com
        echo  HLS URL banega:    https://xxxx-xxxx.trycloudflare.com/cam1/index.m3u8
    )
) else (
    echo.
    echo  [OK] Sirf local use ke liye:
    echo  HLS URL: http://localhost:8888/cam1/index.m3u8
    echo  Yeh URL admin panel mein daalo.
)

echo.
echo  ==========================================
echo   Setup complete! Stream chal raha hai.
echo  ==========================================
echo.
echo  Admin panel: http://localhost:3000/admin
echo.
pause
