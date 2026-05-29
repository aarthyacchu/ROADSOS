/**
 * RoadMonitor.js
 *
 * Real-time road & pedestrian detector powered by TensorFlow.js COCO-SSD.
 * Reads frames from the hidden canvas exported by useDualCamera (getBackCanvas).
 *
 * Public API:
 *   RoadMonitor.start(getCanvasFn, overlayCanvas, onAlert)
 *   RoadMonitor.stop()
 *   RoadMonitor.getDetections()  →  [{ label, confidence, proximity }]
 */

// ─── Constants ────────────────────────────────────────────────────────────────
const SAMPLE_INTERVAL_MS  = 200          // 5 FPS
const COOLDOWN_MS         = 4000         // 4 s between same-type alerts
const CLOSE_THRESHOLD     = 0.60         // bbox height > 60 % of frame → close
const MEDIUM_THRESHOLD    = 0.30         // 30–60 % → medium
const COLLISION_FRAMES    = 3            // bbox must grow across 3 consecutive frames
const VEHICLE_CLASSES     = ['car', 'truck', 'bus', 'motorcycle', 'bicycle']
const PERSON_CLASS        = 'person'
const MIN_CONFIDENCE      = 0.45         // ignore weak detections

// ─── Colour map ───────────────────────────────────────────────────────────────
const PROXIMITY_COLOR = {
  close:  '#ef4444',   // red
  medium: '#f59e0b',   // amber
  far:    '#22c55e',   // green
}

// ─── Module state ─────────────────────────────────────────────────────────────
let _model          = null
let _intervalId     = null
let _onAlert        = null
let _active         = false
let _getCanvas      = null   // () => HTMLCanvasElement
let _overlayCanvas  = null
let _overlayCtx     = null

// Last fired timestamp per alert type
const _lastFired = {
  pedestrian: 0,
  vehicle:    0,
  collision:  0,
}

// Bbox size history for collision detection (area per class across last N frames)
const _bboxHistory = {}   // { [class]: [area, area, area] }

// Latest detections snapshot (for getDetections())
let _latestDetections = []

// ─── Proximity from bbox ──────────────────────────────────────────────────────
function getProximity(bbox, frameHeight) {
  const heightRatio = bbox[3] / frameHeight
  if (heightRatio > CLOSE_THRESHOLD)  return 'close'
  if (heightRatio > MEDIUM_THRESHOLD) return 'medium'
  return 'far'
}

// ─── Fire alert with cooldown ─────────────────────────────────────────────────
function fireAlert(type, message) {
  const now = Date.now()
  if (now - (_lastFired[type] ?? 0) < COOLDOWN_MS) return
  _lastFired[type] = now
  if (typeof _onAlert === 'function') _onAlert(type, message)
  console.info(`[RoadMonitor] Alert — ${type}: ${message}`)
}

// ─── Draw overlay on canvas ───────────────────────────────────────────────────
function drawOverlay(detections, frameW, frameH) {
  if (!_overlayCtx || !_overlayCanvas) return

  // Sync canvas size to frame
  if (_overlayCanvas.width !== frameW || _overlayCanvas.height !== frameH) {
    _overlayCanvas.width  = frameW
    _overlayCanvas.height = frameH
  }

  _overlayCtx.clearRect(0, 0, frameW, frameH)

  detections.forEach(({ label, confidence, bbox, proximity }) => {
    const [x, y, w, h] = bbox
    const color = PROXIMITY_COLOR[proximity]

    // Box
    _overlayCtx.strokeStyle = color
    _overlayCtx.lineWidth   = proximity === 'close' ? 3 : 2
    _overlayCtx.strokeRect(x, y, w, h)

    // Semi-transparent fill for close items
    if (proximity === 'close') {
      _overlayCtx.fillStyle = color.replace(')', ', 0.08)').replace('rgb', 'rgba')
      // Use a simple rgba approach
      _overlayCtx.globalAlpha = 0.08
      _overlayCtx.fillStyle   = color
      _overlayCtx.fillRect(x, y, w, h)
      _overlayCtx.globalAlpha = 1
    }

    // Label background
    const labelText = `${label} ${Math.round(confidence * 100)}%`
    _overlayCtx.font         = 'bold 11px monospace'
    const textW = _overlayCtx.measureText(labelText).width + 8
    _overlayCtx.fillStyle    = 'rgba(0,0,0,0.65)'
    _overlayCtx.fillRect(x, y > 14 ? y - 16 : y + h, textW, 16)

    // Label text
    _overlayCtx.fillStyle = color
    _overlayCtx.fillText(labelText, x + 4, y > 14 ? y - 4 : y + h + 12)
  })
}

// ─── Main sample function ─────────────────────────────────────────────────────
let _inFlight = false   // guard against overlapping async calls
let _firstDetectionLogged = false

async function _sample() {
  if (!_active || !_model || !_getCanvas || _inFlight) return
  _inFlight = true

  try {
    const canvas = _getCanvas()
    if (!canvas || canvas.width === 0 || canvas.height === 0) return

    let predictions
    try {
      predictions = await _model.detect(canvas)
    } catch (e) {
      return   // frame not ready — skip
    }

    if (!_active) return   // stopped while awaiting

    // Log first raw detection for debugging
    if (!_firstDetectionLogged && predictions.length > 0) {
      _firstDetectionLogged = true
      console.info('[RoadMonitor] First raw detections:', predictions.map(p => `${p.class} (${(p.score * 100).toFixed(0)}%)`).join(', '))
    }

    const frameW = canvas.width
    const frameH = canvas.height

    // Filter and enrich detections
    const detections = predictions
      .filter(p => p.score >= MIN_CONFIDENCE &&
        (p.class === PERSON_CLASS || VEHICLE_CLASSES.includes(p.class)))
      .map(p => ({
        label:      p.class,
        confidence: p.score,
        bbox:       p.bbox,   // [x, y, width, height]
        proximity:  getProximity(p.bbox, frameH),
        area:       p.bbox[2] * p.bbox[3],
      }))

    _latestDetections = detections.map(({ label, confidence, proximity }) =>
      ({ label, confidence, proximity })
    )

    // Draw overlay
    drawOverlay(detections, frameW, frameH)

    // ── Alert logic ──────────────────────────────────────────────────────────

    // 1. Pedestrian close
    const closePerson = detections.find(d => d.label === PERSON_CLASS && d.proximity === 'close')
    if (closePerson) fireAlert('pedestrian', 'Pedestrian very close — slow down!')

    // 2. Vehicle close
    const closeVehicle = detections.find(d => VEHICLE_CLASSES.includes(d.label) && d.proximity === 'close')
    if (closeVehicle) fireAlert('vehicle', 'Vehicle dangerously close!')

    // 3. Collision risk — bbox growing across last 3 frames
    for (const d of detections) {
      if (d.proximity !== 'close' && d.proximity !== 'medium') continue
      const hist = _bboxHistory[d.label] ?? []
      hist.push(d.area)
      if (hist.length > COLLISION_FRAMES) hist.shift()
      _bboxHistory[d.label] = hist

      if (hist.length === COLLISION_FRAMES) {
        const growing = hist[0] < hist[1] && hist[1] < hist[2]
        if (growing && d.proximity === 'close') {
          fireAlert('collision', 'Danger! Collision risk — brake now!')
        }
      }
    }

    // Clear history for classes not seen this frame
    const seenClasses = new Set(detections.map(d => d.label))
    for (const cls of Object.keys(_bboxHistory)) {
      if (!seenClasses.has(cls)) delete _bboxHistory[cls]
    }
  } finally {
    _inFlight = false
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────
const RoadMonitor = {

  /**
   * Start road monitoring.
   * @param {() => HTMLCanvasElement} getCanvasFn   — from useDualCamera.getBackCanvas()
   * @param {HTMLCanvasElement}       overlayCanvas  — positioned absolutely over back cam
   * @param {function}                onAlert        — callback(type, message)
   */
  async start(getCanvasFn, overlayCanvas, onAlert) {
    if (_active) {
      console.warn('[RoadMonitor] Already active — call stop() first.')
      return
    }
    if (!getCanvasFn) {
      console.error('[RoadMonitor] getCanvasFn is required.')
      return
    }

    _getCanvas     = getCanvasFn
    _overlayCanvas = overlayCanvas
    _overlayCtx    = overlayCanvas ? overlayCanvas.getContext('2d') : null
    _onAlert       = onAlert
    _active        = true

    Object.keys(_lastFired).forEach(k  => { _lastFired[k]    = 0 })
    Object.keys(_bboxHistory).forEach(k => { delete _bboxHistory[k] })
    _latestDetections = []

    // Load COCO-SSD model
    try {
      console.info('[RoadMonitor] Loading COCO-SSD model…')
      // cocoSsd is loaded via CDN script tag — available as window.cocoSsd
      if (!window.cocoSsd) {
        console.error('[RoadMonitor] window.cocoSsd not found — make sure the CDN script is loaded in index.html')
        _active = false
        return
      }
      _model = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' })
      console.info('[RoadMonitor] COCO-SSD ready ✓')
    } catch (err) {
      console.error('[RoadMonitor] Model load failed:', err)
      _active = false
      return
    }

    if (!_active) return   // stop() called during model load

    _intervalId = setInterval(_sample, SAMPLE_INTERVAL_MS)
    console.info('[RoadMonitor] Started.')
  },

  stop() {
    _active = false
    if (_intervalId !== null) { clearInterval(_intervalId); _intervalId = null }
    if (_overlayCtx && _overlayCanvas) {
      _overlayCtx.clearRect(0, 0, _overlayCanvas.width, _overlayCanvas.height)
    }
    _model         = null
    _getCanvas     = null
    _overlayCanvas = null
    _overlayCtx    = null
    _onAlert       = null
    _latestDetections = []
    _inFlight = false
    _firstDetectionLogged = false
    console.info('[RoadMonitor] Stopped.')
  },

  getDetections() {
    return [..._latestDetections]
  },
}

export default RoadMonitor
