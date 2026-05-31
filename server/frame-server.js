import express from 'express'
import http from 'http'
import https from 'https'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = Number(process.env.FRAME_PORT || 8789)
const HTTPS_PORT = Number(process.env.FRAME_HTTPS_PORT || 8790)

let latestFrame = null // Buffer holding the most recent JPEG

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})

// Phone POSTs a JPEG frame here
app.post('/frame', (req, res) => {
  const chunks = []
  req.on('data', chunk => chunks.push(chunk))
  req.on('end', () => {
    latestFrame = Buffer.concat(chunks)
    res.sendStatus(200)
  })
})

// Desktop polls this to get the latest frame
app.get('/frame', (req, res) => {
  if (!latestFrame) return res.sendStatus(204)
  res.setHeader('Content-Type', 'image/jpeg')
  res.setHeader('Cache-Control', 'no-cache, no-store')
  res.send(latestFrame)
})

app.get('/health', (_req, res) => {
  res.json({ ok: true, hasFrame: !!latestFrame, time: new Date().toISOString() })
})

app.use('/phone', express.static(path.join(__dirname, 'public')))

app.get('/phone', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'phone.html'))
})

// HTTP server (for desktop polling)
http.createServer(app).listen(PORT, '0.0.0.0', () => {
  console.log(`[frame-server] HTTP listening on http://0.0.0.0:${PORT}`)
})

// HTTPS server (for phone camera access)
try {
  // Generate self-signed cert if it doesn't exist
  const certPath = path.join(__dirname, 'cert.pem')
  const keyPath = path.join(__dirname, 'key.pem')
  
  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    console.log('[frame-server] Generating self-signed certificate...')
    const { execSync } = await import('child_process')
    execSync(`openssl req -x509 -newkey rsa:2048 -nodes -sha256 -subj "/CN=localhost" -keyout "${keyPath}" -out "${certPath}" -days 365`, { stdio: 'ignore' })
    console.log('[frame-server] Certificate generated')
  }
  
  const tlsOpts = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  }
  
  https.createServer(tlsOpts, app).listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`[frame-server] HTTPS listening on https://0.0.0.0:${HTTPS_PORT}`)
    console.log(`[frame-server] Phone page: https://<YOUR_IP>:${HTTPS_PORT}/phone`)
  })
} catch (e) {
  console.warn('[frame-server] HTTPS disabled (OpenSSL not found or cert generation failed)')
  console.warn('[frame-server] Phone camera may not work without HTTPS')
  console.warn('[frame-server] Install OpenSSL or use Chrome flags workaround')
}
