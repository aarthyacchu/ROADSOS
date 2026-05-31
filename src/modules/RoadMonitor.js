const SAMPLE_INTERVAL_MS = 500  // 2 FPS - reduced from 5 FPS to save CPU for Alita
const COOLDOWN_MS = 3500
const MIN_CONF = 0.42
const VEHICLES = new Set(['car', 'bus', 'truck', 'motorcycle', 'bicycle'])

let model = null
let modelPromise = null
let running = false
let inFlight = false
let timer = null
let getCanvasRef = null
let overlayCanvasRef = null
let overlayCtx = null
let onAlertRef = null

const lastAlertAt = {
  pedestrian: 0,
  vehicle: 0,
  collision: 0,
}

let lastDetections = []

function fire(type, message) {
  const now = Date.now()
  if (now - (lastAlertAt[type] || 0) < COOLDOWN_MS) return
  lastAlertAt[type] = now
  onAlertRef?.(type, message)
  console.info(`[RoadMonitor] alert: ${type} -> ${message}`)
}

async function ensureModel() {
  if (model) return model
  if (modelPromise) return modelPromise

  modelPromise = (async () => {
    if (!window.cocoSsd) throw new Error('window.cocoSsd missing. Ensure coco-ssd script is loaded.')
    console.info('[RoadMonitor] Loading COCO-SSD...')
    model = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' })
    console.info('[RoadMonitor] COCO-SSD ready')
    return model
  })()

  return modelPromise
}

function proximityByHeightRatio(h, frameH) {
  const r = h / frameH
  if (r >= 0.58) return 'close'
  if (r >= 0.28) return 'medium'
  return 'far'
}

function draw(detections, frameW, frameH) {
  if (!overlayCtx || !overlayCanvasRef) return
  if (overlayCanvasRef.width !== frameW || overlayCanvasRef.height !== frameH) {
    overlayCanvasRef.width = frameW
    overlayCanvasRef.height = frameH
  }

  overlayCtx.clearRect(0, 0, frameW, frameH)

  for (const d of detections) {
    const [x, y, w, h] = d.bbox
    const color = d.proximity === 'close' ? '#ef4444' : d.proximity === 'medium' ? '#f59e0b' : '#22c55e'

    overlayCtx.strokeStyle = color
    overlayCtx.lineWidth = d.proximity === 'close' ? 3 : 2
    overlayCtx.strokeRect(x, y, w, h)

    const text = `${d.label} ${(d.score * 100).toFixed(0)}%`
    overlayCtx.font = '600 12px monospace'
    const tw = overlayCtx.measureText(text).width + 10
    const ty = y > 20 ? y - 18 : y + h + 2

    overlayCtx.fillStyle = 'rgba(0,0,0,0.72)'
    overlayCtx.fillRect(x, ty, tw, 16)
    overlayCtx.fillStyle = color
    overlayCtx.fillText(text, x + 5, ty + 12)
  }
}

async function sample() {
  if (!running || inFlight || !getCanvasRef) return
  inFlight = true

  try {
    const canvas = getCanvasRef()
    if (!canvas) return

    const frameW = canvas.width
    const frameH = canvas.height
    if (!frameW || !frameH) return

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    let px
    try {
      px = ctx.getImageData((frameW / 2) | 0, (frameH / 2) | 0, 1, 1).data
    } catch (e) {
      console.error('[RoadMonitor] Canvas tainted or unreadable:', e)
      fire('collision', 'Back camera frame is unreadable. Restarting stream.')
      return
    }
    if (px[3] === 0) return

    const m = await ensureModel()
    if (!running) return

    const preds = await m.detect(canvas)
    if (!running) return

    const detections = preds
      .filter((p) => p.score >= MIN_CONF && (p.class === 'person' || VEHICLES.has(p.class)))
      .map((p) => {
        const [x, y, w, h] = p.bbox
        return {
          label: p.class,
          score: p.score,
          bbox: [x, y, w, h],
          proximity: proximityByHeightRatio(h, frameH),
          area: w * h,
        }
      })

    lastDetections = detections
    draw(detections, frameW, frameH)

    const closePed = detections.find((d) => d.label === 'person' && d.proximity === 'close')
    if (closePed) fire('pedestrian', 'Pedestrian very close, slow down')

    const closeVeh = detections.find((d) => VEHICLES.has(d.label) && d.proximity === 'close')
    if (closeVeh) fire('vehicle', 'Vehicle dangerously close')

    if (closeVeh && closePed) fire('collision', 'High collision risk ahead, brake now')
  } catch (e) {
    console.error('[RoadMonitor] Detection loop error:', e)
  } finally {
    inFlight = false
  }
}

const RoadMonitor = {
  async start(getCanvas, overlayCanvas, onAlert) {
    this.stop()

    if (typeof getCanvas !== 'function') {
      console.error('[RoadMonitor] start failed: missing getCanvas')
      return
    }

    getCanvasRef = getCanvas
    overlayCanvasRef = overlayCanvas || null
    overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null
    onAlertRef = onAlert || null

    lastDetections = []
    Object.keys(lastAlertAt).forEach((k) => { lastAlertAt[k] = 0 })

    try {
      await ensureModel()
    } catch (e) {
      console.error('[RoadMonitor] Model load failed:', e)
      return
    }

    running = true
    timer = setInterval(sample, SAMPLE_INTERVAL_MS)
    console.info('[RoadMonitor] Started')
  },

  stop() {
    running = false
    inFlight = false

    if (timer) {
      clearInterval(timer)
      timer = null
    }

    if (overlayCtx && overlayCanvasRef) {
      overlayCtx.clearRect(0, 0, overlayCanvasRef.width, overlayCanvasRef.height)
    }

    getCanvasRef = null
    overlayCtx = null
    overlayCanvasRef = null
    onAlertRef = null
  },

  getDetections() {
    return [...lastDetections]
  },

  clearModel() {
    model = null
    modelPromise = null
    console.warn('[RoadMonitor] Cached model cleared')
  },
}

export default RoadMonitor