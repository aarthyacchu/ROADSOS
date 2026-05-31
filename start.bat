@echo off
echo ========================================
echo   Starting RoadSOS - Alita
echo ========================================
echo.
echo Starting Frame Server...
start "RoadSOS - Frame Server" cmd /k "node server/frame-server.js"

echo Waiting 2 seconds for frame server to initialize...
timeout /t 2 /nobreak >nul

echo.
echo Starting Vite Dev Server...
start "RoadSOS - Dev Server" cmd /k "npm run dev"

echo.
echo ========================================
echo   Both servers are starting!
echo ========================================
echo.
echo Frame Server: http://localhost:8789
echo Dev Server: Will open automatically
echo.
echo Press any key to exit this window...
pause >nul
