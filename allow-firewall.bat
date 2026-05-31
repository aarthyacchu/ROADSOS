@echo off
echo ========================================
echo   RoadSOS - Firewall Configuration
echo ========================================
echo.
echo This will allow port 8788 through Windows Firewall
echo so your phone can connect to the WebRTC server.
echo.
echo You need to run this as Administrator!
echo.
pause

echo.
echo Adding firewall rule for port 8788...
netsh advfirewall firewall add rule name="RoadSOS WebRTC Server" dir=in action=allow protocol=TCP localport=8788

echo.
echo ========================================
echo   Firewall rule added successfully!
echo ========================================
echo.
echo Now try connecting from your phone again.
echo.
pause
