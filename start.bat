@echo off
echo ========================================
echo   Starting RoadSOS - Alita
echo ========================================
echo.
echo Starting WebRTC Signaling Server...
start "RoadSOS - Signaling Server" cmd /k "node server/webrtc-server.js"

echo Waiting 2 seconds for signaling server to initialize...
timeout /t 2 /nobreak >nul

echo.
echo Starting Vite Dev Server...
start "RoadSOS - Dev Server" cmd /k "npm run dev"

echo.
echo ========================================
echo   Both servers are starting!
echo ========================================
echo.
echo Signaling Server: https://localhost:8788
echo Dev Server: Will open automatically
echo.
echo Press any key to exit this window...
pause >nul
