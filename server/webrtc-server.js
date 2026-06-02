import express from 'express'
import http from 'http'
import https from 'https'
import fs from 'fs'
import path from 'path'
import { WebSocketServer } from 'ws'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const server = http.createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

const PORT = Number(process.env.SIGNAL_PORT || 8787)
const HTTPS_PORT = Number(process.env.SIGNAL_HTTPS_PORT || 8788)

// ── HTTPS server (self-signed cert for phone secure-context) ──
let httpsServer = null
let wssSecure = null
try {
  const tlsOpts = {
    key: fs.readFileSync(path.join(__dirname, 'key.pem')),
    cert: fs.readFileSync(path.join(__dirname, 'cert.pem')),
  }
  httpsServer = https.createServer(tlsOpts, app)
  wssSecure = new WebSocketServer({ server: httpsServer, path: '/ws' })
  console.log('[signal] TLS certs loaded → HTTPS will start on port', HTTPS_PORT)
} catch (e) {
  console.warn('[signal] No TLS certs found (cert.pem / key.pem) — HTTPS disabled.', e.message)
}

const rooms = new Map()

function getRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, { publisher: null, viewer: null })
  }
  return rooms.get(roomId)
}

function send(ws, payload) {
  if (!ws || ws.readyState !== ws.OPEN) return
  ws.send(JSON.stringify(payload))
}

function removeClient(ws) {
  if (!ws.roomId || !ws.role) return
  const room = rooms.get(ws.roomId)
  if (!room) return

  if (room[ws.role] === ws) room[ws.role] = null

  const otherRole = ws.role === 'publisher' ? 'viewer' : 'publisher'
  const otherClient = room[otherRole]
  send(otherClient, { type: 'peer-left', role: ws.role })

  if (!room.publisher && !room.viewer) rooms.delete(ws.roomId)
}

function handleWsConnection(ws) {
  ws.on('message', (raw) => {
    let message
    try {
      message = JSON.parse(raw.toString())
    } catch {
      return
    }

    if (message.type === 'join') {
      const role = message.role === 'publisher' ? 'publisher' : 'viewer'
      const roomId = String(message.room || 'alita-road')
      const room = getRoom(roomId)

      if (room[role] && room[role] !== ws) {
        send(room[role], { type: 'peer-replaced', role })
        try { room[role].close() } catch {}
      }

      ws.role = role
      ws.roomId = roomId
      room[role] = ws

      send(ws, { type: 'joined', role, room: roomId })

      const otherRole = role === 'publisher' ? 'viewer' : 'publisher'
      const otherClient = room[otherRole]
      if (otherClient) {
        send(ws, { type: 'peer-ready', role: otherRole })
        send(otherClient, { type: 'peer-ready', role })
      }

      console.log(`[signal] ${role} joined room=${roomId}`)
      return
    }

    if (!ws.roomId || !ws.role) return
    const room = rooms.get(ws.roomId)
    if (!room) return

    const targetRole = ws.role === 'publisher' ? 'viewer' : 'publisher'
    const target = room[targetRole]

    if (message.type === 'offer' || message.type === 'answer' || message.type === 'candidate') {
      send(target, { ...message, from: ws.role })
    }
  })

  ws.on('close', () => removeClient(ws))
  ws.on('error', () => removeClient(ws))
}

// Attach signaling handler to both HTTP and HTTPS WebSocket servers
wss.on('connection', handleWsConnection)
if (wssSecure) wssSecure.on('connection', handleWsConnection)

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, rooms: rooms.size, time: new Date().toISOString() })
})

app.get('/phone', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'phone.html'))
})

app.use('/phone-assets', express.static(path.join(__dirname, 'public')))

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[signal] HTTP  listening on http://0.0.0.0:${PORT}`)
})

if (httpsServer) {
  httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`[signal] HTTPS listening on https://0.0.0.0:${HTTPS_PORT}`)
  })
}