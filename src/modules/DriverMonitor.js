/**
 * DriverMonitor.js
 *
 * Real-time driver attention monitor powered by MediaPipe FaceLandmarker
 * (from @mediapipe/tasks-vision, installed via npm).
 *
 * Public API:
 *   DriverMonitor.start(videoEl, onAlert)  — begin monitoring
 *   DriverMonitor.stop()                   — tear everything down
 *   DriverMonitor.getStatus()              — { eyesOpen, headForward, attentionScore, active }
 */

import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'

// ─── Landmark indices ─────────────────────────────────────────────────────────
// Left eye:  [33, 160, 158, 133, 153, 144]  → p1..p6
// Right eye: [362, 385, 387, 263, 373, 380] → p1..p6
const LEFT_EYE = [33, 160, 158, 133, 153, 144]
const RIGHT_EYE = [362, 385, 387, 263, 373, 380]

// Nose tip, left ear landmark, right ear landmark
const NOSE_TIP = 1
const LEFT_EAR = 234
const RIGHT_EAR = 454

// Eye centres for head-down check
const LEFT_EYE_CTR = 33
const RIGHT_EYE_CTR = 263

// ─── Thresholds ───────────────────────────────────────────────────────────────
const EAR_THRESHOLD = 0.2     // below this → eyes closing
const DROWSY_DURATION_MS = 2000    // 2 s of low EAR → drowsy alert
const DISTRACTED_DURATION_MS = 3000    // 3 s of head turn → distracted alert  ← increased
const HEAD_DOWN_DURATION_MS = 2500    // 2.5 s of nose below eyes              ← increased
const NO_FACE_DURATION_MS = 3000    // 3 s of no face → missing alert
const HEAD_OFFSET_RATIO = 0.20    // stricter: nose must displace >20% toward ear ← tightened
const HEAD_DOWN_NORM = 0.06    // normalised y-distance threshold
const COOLDOWN_MS = 8000    // 8 s between same-type alerts           ← increased
const SAMPLE_INTERVAL_MS = 500     // 2 FPS polling - reduced from 5 FPS to save CPU for Alita

// ─── Euclidean distance (2-D) ─────────────────────────────────────────────────
function dist(a, b) {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.sqrt(dx * dx + dy * dy)
}

// ─── Eye Aspect Ratio ─────────────────────────────────────────────────────────
// EAR = (dist(p2,p6) + dist(p3,p5)) / (2 * dist(p1,p4))
function computeEAR(pts) {
  const [p1, p2, p3, p4, p5, p6] = pts
  return (dist(p2, p6) + dist(p3, p5)) / (2 * dist(p1, p4))
}

// ─── Module state ─────────────────────────────────────────────────────────────
let _faceLandmarker = null
let _intervalId = null
let _onAlert = null
let _active = false
let _videoEl = null
let _initPromise = null

// Running timers: maps condition → timestamp when condition first triggered
const _conditionStart = {
  drowsy: null,
  distracted: null,
  headDown: null,
  noFace: null,
}

// Last fired timestamp per alert type (cooldown guard)
// ← FIX 1: headDown now has its own cooldown key, separate from distracted
const _lastFired = {
  drowsy: 0,
  distracted: 0,
  headDown: 0,
  missing: 0,
}

// Status snapshot (updated every sample)
const _status = {
  eyesOpen: true,
  headForward: true,
  attentionScore: 100,
  active: false,
}

// ─── Fire an alert with cooldown ──────────────────────────────────────────────
function fireAlert(type, message) {
  const now = Date.now()
  if (now - (_lastFired[type] ?? 0) < COOLDOWN_MS) return
  _lastFired[type] = now
  if (typeof _onAlert === 'function') {
    _onAlert(type, message)
  }
  console.info(`[DriverMonitor] Alert — ${type}: ${message}`)
}

// ─── Sample: detect face + run condition logic ────────────────────────────────
function _sample() {
  if (!_active || !_faceLandmarker || !_videoEl) return

  // Don't process if video isn't playing yet
  if (_videoEl.readyState < 2) return

  const now = Date.now()

  // ── Run FaceLandmarker on the current video frame ─────────────────────────
  let landmarks = null
  try {
    const result = _faceLandmarker.detectForVideo(_videoEl, performance.now())
    if (result.faceLandmarks && result.faceLandmarks.length > 0) {
      landmarks = result.faceLandmarks[0]
    }
  } catch (e) {
    return
  }

  if (!landmarks || landmarks.length === 0) {
    // ── No face detected ──────────────────────────────────────────────────────
    if (_conditionStart.noFace === null) {
      _conditionStart.noFace = now
    } else if (now - _conditionStart.noFace >= NO_FACE_DURATION_MS) {
      fireAlert('missing', "Alita can't see you. Are you okay?")
      _conditionStart.noFace = now
    }

    // Reset all other condition timers
    _conditionStart.drowsy = null
    _conditionStart.distracted = null
    _conditionStart.headDown = null

    _status.eyesOpen = false
    _status.headForward = false
    _status.attentionScore = 0
    return
  }

  // Face is present — reset no-face timer
  _conditionStart.noFace = null

  // Helper: get a landmark as {x, y}
  const pt = (i) => ({ x: landmarks[i].x, y: landmarks[i].y })

  // ── 1. DROWSINESS — Eye Aspect Ratio ──────────────────────────────────────
  const leftPts = LEFT_EYE.map(i => pt(i))
  const rightPts = RIGHT_EYE.map(i => pt(i))
  const leftEAR = computeEAR(leftPts)
  const rightEAR = computeEAR(rightPts)
  const avgEAR = (leftEAR + rightEAR) / 2
  const eyesOpen = avgEAR >= EAR_THRESHOLD

  _status.eyesOpen = eyesOpen

  if (!eyesOpen) {
    if (_conditionStart.drowsy === null) _conditionStart.drowsy = now
    else if (now - _conditionStart.drowsy >= DROWSY_DURATION_MS) {
      fireAlert('drowsy', "Hey, wake up! You seem drowsy.")
      _conditionStart.drowsy = now
    }
  } else {
    _conditionStart.drowsy = null
  }

  // ── 2. HEAD TURNED / DISTRACTED ───────────────────────────────────────────
  const nosePt = pt(NOSE_TIP)
  const leftEarPt = pt(LEFT_EAR)
  const rightEarPt = pt(RIGHT_EAR)

  const earSpan = Math.abs(rightEarPt.x - leftEarPt.x)
  let headForward = true

  if (earSpan > 0.01) {
    const noseRatio = (nosePt.x - leftEarPt.x) / earSpan
    headForward = noseRatio >= HEAD_OFFSET_RATIO && noseRatio <= (1 - HEAD_OFFSET_RATIO)
  }

  _status.headForward = headForward

  if (!headForward) {
    if (_conditionStart.distracted === null) _conditionStart.distracted = now
    else if (now - _conditionStart.distracted >= DISTRACTED_DURATION_MS) {
      fireAlert('distracted', "Eyes on the road please.")
      _conditionStart.distracted = now
    }
  } else {
    _conditionStart.distracted = null
  }

  // ── 3. HEAD DOWN ──────────────────────────────────────────────────────────
  const leftEyePt = pt(LEFT_EYE_CTR)
  const rightEyePt = pt(RIGHT_EYE_CTR)
  const eyeMidY = (leftEyePt.y + rightEyePt.y) / 2
  const headDown = nosePt.y > eyeMidY + HEAD_DOWN_NORM

  if (headDown) {
    if (_conditionStart.headDown === null) _conditionStart.headDown = now
    else if (now - _conditionStart.headDown >= HEAD_DOWN_DURATION_MS) {
      // ← FIX 2: use 'headDown' type so it has its own independent cooldown
      fireAlert('headDown', "Keep your head up.")
      _conditionStart.headDown = now
    }
  } else {
    _conditionStart.headDown = null
  }

  // ── Attention score ────────────────────────────────────────────────────────
  let score = 100
  if (!eyesOpen) score -= 40
  if (!headForward) score -= 35
  if (headDown) score -= 25
  _status.attentionScore = Math.max(0, score)
}

// ─── Async initialisation of FaceLandmarker ───────────────────────────────────
async function _initFaceLandmarker() {
  console.info('[DriverMonitor] Initialising FaceLandmarker…')

  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
  )

  const landmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false,
  })

  console.info('[DriverMonitor] FaceLandmarker ready ✓')
  return landmarker
}

// ─── Public API ───────────────────────────────────────────────────────────────
const DriverMonitor = {

  async start(videoEl, onAlert) {
    if (_active) {
      console.warn('[DriverMonitor] Already active — call stop() first.')
      return
    }
    if (!videoEl) {
      console.error('[DriverMonitor] No video element provided.')
      return
    }

    _videoEl = videoEl
    _onAlert = onAlert
    _active = true
    _status.active = true

    // Reset all timers
    Object.keys(_conditionStart).forEach(k => { _conditionStart[k] = null })
    Object.keys(_lastFired).forEach(k => { _lastFired[k] = 0 })

    try {
      _initPromise = _initFaceLandmarker()
      _faceLandmarker = await _initPromise
    } catch (err) {
      console.error('[DriverMonitor] FaceLandmarker init failed:', err)
      _active = false
      _status.active = false
      return
    }

    if (!_active) return

    _intervalId = setInterval(_sample, SAMPLE_INTERVAL_MS)
    console.info('[DriverMonitor] Started.')
  },

  stop() {
    _active = false
    _status.active = false

    if (_intervalId !== null) {
      clearInterval(_intervalId)
      _intervalId = null
    }

    if (_faceLandmarker) {
      try { _faceLandmarker.close() } catch (_) { }
      _faceLandmarker = null
    }

    _videoEl = null
    _onAlert = null
    _initPromise = null

    _status.eyesOpen = true
    _status.headForward = true
    _status.attentionScore = 100

    console.info('[DriverMonitor] Stopped.')
  },

  getStatus() {
    return { ..._status }
  },
}

export default DriverMonitor