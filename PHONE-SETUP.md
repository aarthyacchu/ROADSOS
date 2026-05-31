# 📱 Phone Camera Setup Guide

## Problem: Phone Can't Connect

If you see "This site can't be reached" or "ERR_CONNECTION_TIMED_OUT", follow these steps:

---


## Step 1: Allow Firewall Access

**Right-click `allow-firewall.bat` → Run as Administrator**

This will allow port 8788 through Windows Firewall.

---

## Step 2: Verify Server is Running

Check that you see this in the terminal:
```
[signal] HTTPS listening on https://0.0.0.0:8788
```

If not, run:
```bash
node server/webrtc-server.js
```

---

## Step 3: Find Your Computer's IP Address

### Option A: Quick Method
1. Press `Windows Key + R`
2. Type: `cmd`
3. Type: `ipconfig`
4. Look for "IPv4 Address" under your WiFi adapter
5. Example: `10.168.1.139`

### Option B: Settings Method
1. Open Settings → Network & Internet → WiFi
2. Click on your connected network
3. Scroll down to find "IPv4 address"

---

## Step 4: Test Connection from Computer First

On your **computer browser**, go to:
```
https://localhost:8788/health
```

You should see:
```json
{"ok":true,"rooms":0,"time":"..."}
```

If you see a certificate warning, click "Advanced" → "Proceed anyway"

---

## Step 5: Test from Phone

On your **phone browser**, go to:
```
https://YOUR_IP:8788/health
```

Replace `YOUR_IP` with your computer's IP (e.g., `10.168.1.139`)

Example:
```
https://10.168.1.139:8788/health
```

**Important:** You'll see a certificate warning. Click:
- Chrome: "Advanced" → "Proceed to 10.168.1.139 (unsafe)"
- Safari: "Show Details" → "visit this website"

If you see the JSON response, the connection works!

---

## Step 6: Get Pairing Link from App

1. On your computer, open the RoadSOS app
2. Click "Drive Mode"
3. Look for the pairing link (should be displayed in the UI)
4. Copy the link
5. Open it on your phone

---

## Common Issues

### "This site can't be reached"
- ✅ Check firewall (run `allow-firewall.bat` as admin)
- ✅ Check both devices on same WiFi
- ✅ Check server is running

### "Your connection is not private"
- ✅ This is normal (self-signed certificate)
- ✅ Click "Advanced" → "Proceed anyway"

### "ERR_CONNECTION_TIMED_OUT"
- ✅ Firewall is blocking - run `allow-firewall.bat` as admin
- ✅ Check antivirus isn't blocking port 8788

### Phone shows black screen after connecting
- ✅ Grant camera permissions when prompted
- ✅ Refresh the page
- ✅ Check camera isn't being used by another app

---

## Quick Checklist

- [ ] Firewall rule added (run `allow-firewall.bat` as admin)
- [ ] Server running (see "HTTPS listening" message)
- [ ] Both devices on same WiFi network
- [ ] Computer IP address confirmed (use `ipconfig`)
- [ ] `/health` endpoint works from phone
- [ ] Certificate warning accepted on phone
- [ ] Camera permissions granted on phone

---

## Still Not Working?

### Check Windows Firewall Manually

1. Open Windows Security
2. Go to Firewall & network protection
3. Click "Allow an app through firewall"
4. Look for "RoadSOS WebRTC Server"
5. Make sure both "Private" and "Public" are checked

### Disable Firewall Temporarily (Testing Only)

1. Open Windows Security
2. Go to Firewall & network protection
3. Click your active network
4. Turn off Windows Defender Firewall
5. Try connecting from phone
6. **Remember to turn it back on!**

If it works with firewall off, the issue is definitely firewall rules.

---

## Alternative: Use USB Debugging (Advanced)

If WiFi connection doesn't work, you can use USB debugging:

1. Enable Developer Options on phone
2. Enable USB Debugging
3. Connect phone via USB
4. Use `adb reverse tcp:8788 tcp:8788`
5. Access `https://localhost:8788/phone` on phone

---

Need more help? Check the main README.md file!
