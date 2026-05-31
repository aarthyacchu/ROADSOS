# RoadSOS - Alita 🚗

AI-powered driver safety assistant with real-time monitoring, accident detection, and emergency response.

## Features

- 🎤 **Voice-Activated Assistant** - "Alita drive mode on"
- 👁️ **Driver Monitoring** - Drowsiness, distraction, and head-down detection
- 🚦 **Road Monitoring** - Pedestrian, vehicle, and collision detection
- 🆘 **Automatic Accident Response** - Injury assessment and emergency dispatch
- 🗺️ **Smart Navigation** - POI search, routing, and location services
- 📱 **Dual Camera Support** - Front (driver) + Back (road) via phone WebRTC

## Quick Start (Windows)

### One-Click Startup

Simply double-click `start.bat` in the project root. This will:
1. Start the WebRTC signaling server (port 8788)
2. Start the Vite dev server (port 5173)
3. Open the app in your browser

### Manual Startup

If you prefer to start servers separately:

```bash
# Terminal 1 - Signaling Server
npm run dev:signal

# Terminal 2 - Dev Server
npm run dev
```

## Phone Camera Setup

1. Start the app and activate Drive Mode
2. Copy the pairing link shown in the UI
3. Open the link on your phone (same WiFi network)
4. Accept camera permissions
5. Your phone camera will connect as the back camera

## Voice Commands

- "Alita drive mode on" - Activate monitoring
- "Alita drive mode off" - Deactivate
- "Find [place]" - Search for nearby places
- "Show my location" - Display current location
- "Navigate to [place]" - Get directions
- "Call help" - Emergency SOS

## Tech Stack

- React 19 + Vite
- TensorFlow.js (COCO-SSD) - Object detection
- MediaPipe - Face landmark detection
- Leaflet - Maps and routing
- WebRTC - Phone camera streaming
- Web Speech API - Voice commands

## Requirements

- Node.js 18+
- Modern browser (Chrome/Edge recommended)
- Webcam for driver monitoring
- Microphone for voice commands
- Phone with camera (optional, for road monitoring)

---

## Original Vite Template Info

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
