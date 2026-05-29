import { useState, useEffect, useRef, useCallback } from 'react'

// ─── Constants ─────────────────────────────────────────────────────────────────
const LS_URL_KEY  = 'alita_back_stream_url'
const LS_TYPE_KEY = 'alita_back_app_type'

/** Supported back-camera app types */
export const BACK_CAM_TYPE = {
  IP_WEBCAM: 'ip_webcam',   // Android — http://[ip]:8080/video
  DROIDCAM:  'droidcam',    // Android — http://[ip]:4747/video
  IVCAM:     'ivcam',       // iVCam / USB — appears as 2nd enumerateDevices entry
}

const DEFAULT_URL = 'http://192.168.1.100:8080/video'

/**
 * useDualCamera
 *
 * Manages the front (laptop webcam) and back (phone IP stream or iVCam) cameras.
 *
 * Returns:
 *   frontVideoRef      — ref to attach to <video id="front-video">
 *   frontStream        — raw MediaStream (or null)
 *   backImgRef         — ref to attach to <img> for MJPEG stream
 *   backCanvasRef      — hidden canvas updated at 200ms for M5 / COCO-SSD
 *   getBackCanvas      — () => HTMLCanvasElement  (stable ref for M5)
 *   backStreamUrl      — current MJPEG URL string
 *   setBackStreamUrl   — update URL (also saves to localStorage)
 *   appType            — current BACK_CAM_TYPE value
 *   setAppType         — update app type
 *   connectionStatus   — 'idle' | 'testing' | 'ok' | 'fail'
 *   testConnection     — () => Promise<void>  — pings current URL
 *   error              — string | null  (front cam error)
 *   backError          — string | null  (back cam error)
 */
export default function useDualCamera() {
  // ── State ────────────────────────────────────────────────────────────────────
  const [frontStream, setFrontStream]       = useState(null)
  const [backStreamUrl, _setBackStreamUrl]  = useState(
    () => localStorage.getItem(LS_URL_KEY) || DEFAULT_URL
  )
  const [appType, _setAppType]              = useState(
    () => localStorage.getItem(LS_TYPE_KEY) || BACK_CAM_TYPE.IP_WEBCAM
  )
  const [connectionStatus, setConnStatus]   = useState('idle') // 'idle'|'testing'|'ok'|'fail'
  const [error, setError]                   = useState(null)
  const [backError, setBackError]           = useState(null)
  const [ivcamRetryKey, setIvcamRetryKey]   = useState(0)  // bump to re-run iVCam effect

  // ── Refs ─────────────────────────────────────────────────────────────────────
  const frontVideoRef  = useRef(null)   // <video id="front-video">
  const backImgRef     = useRef(null)   // <img> for MJPEG stream
  const backCanvasRef  = useRef(null)   // hidden <canvas> for M5
  const canvasTimerRef = useRef(null)   // setInterval id

  // iVCam device stream
  const ivcamStreamRef = useRef(null)
  const ivcamVideoRef  = useRef(null)   // hidden <video> for iVCam

  // ── URL normaliser ───────────────────────────────────────────────────────────
  // IP Webcam streams at /video (MJPEG). If the user omits it, append it.
  function normaliseUrl(raw) {
    const url = raw.trim()
    if (!url) return url
    try {
      const u = new URL(url)
      // If pathname is '/' or empty, append /video
      if (u.pathname === '/' || u.pathname === '') {
        u.pathname = '/video'
      }
      return u.toString()
    } catch {
      return url // not a valid URL — return as-is
    }
  }

  // ── Persisted setters ────────────────────────────────────────────────────────
  const setBackStreamUrl = useCallback((url) => {
    const normalised = normaliseUrl(url)
    localStorage.setItem(LS_URL_KEY, normalised)
    _setBackStreamUrl(normalised)
    setConnStatus('idle')
    setBackError(null)
  }, [])

  const setAppType = useCallback((type) => {
    localStorage.setItem(LS_TYPE_KEY, type)
    _setAppType(type)
    setConnStatus('idle')
    setBackError(null)
  }, [])

  // ── Front camera (laptop webcam) ─────────────────────────────────────────────
  // Explicitly prefer the built-in webcam to avoid grabbing virtual cameras
  // (e.g. iVCam) that are meant for the back camera.
  useEffect(() => {
    let stream = null

    async function startFrontCam() {
      try {
        // First, try to find the built-in webcam by filtering out virtual cameras
        const VIRTUAL_KEYWORDS = ['ivcam', 'e2esoft', 'virtual', 'obs', 'snap', 'manycam', 'epoccam', 'ndisptr', 'droidcam']
        let constraints = { video: true, audio: false }

        try {
          const devices = await navigator.mediaDevices.enumerateDevices()
          const videoCams = devices.filter(d => d.kind === 'videoinput')
          const builtIn = videoCams.find(d =>
            !VIRTUAL_KEYWORDS.some(kw => d.label.toLowerCase().includes(kw))
          )
          if (builtIn) {
            constraints = { video: { deviceId: { ideal: builtIn.deviceId } }, audio: false }
            console.log('[useDualCamera] Front cam: preferring built-in device:', builtIn.label)
          }
        } catch (_) {
          // enumerateDevices failed — fall back to generic { video: true }
        }

        stream = await navigator.mediaDevices.getUserMedia(constraints)
        setFrontStream(stream)
        setError(null)
        if (frontVideoRef.current) {
          frontVideoRef.current.srcObject = stream
        }
      } catch (err) {
        console.error('[useDualCamera] Front cam error:', err)
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setError('Camera access denied — please allow in browser settings.')
        } else if (err.name === 'NotFoundError') {
          setError('No webcam found on this device.')
        } else {
          setError(`Webcam error: ${err.message}`)
        }
      }
    }

    startFrontCam()

    return () => {
      if (stream) stream.getTracks().forEach(t => t.stop())
    }
  }, [])

  // When frontVideoRef mounts after stream is already available, wire it up
  useEffect(() => {
    if (frontStream && frontVideoRef.current && !frontVideoRef.current.srcObject) {
      frontVideoRef.current.srcObject = frontStream
    }
  }, [frontStream])

  // ── iVCam / USB back camera via enumerateDevices ─────────────────────────────
  useEffect(() => {
    if (appType !== BACK_CAM_TYPE.IVCAM) {
      // Stop any existing iVCam stream when switching away
      if (ivcamStreamRef.current) {
        ivcamStreamRef.current.getTracks().forEach(t => t.stop())
        ivcamStreamRef.current = null
      }
      return
    }

    let cancelled = false

    async function startIvcam() {
      try {
        // ── Step 1: enumerate with labels unlocked ──────────────────────────
        // After getUserMedia is granted (for the front cam), labels become
        // available. Re-enumerate now so we can identify iVCam by name.
        const devices = await navigator.mediaDevices.enumerateDevices()
        const videoCams = devices.filter(d => d.kind === 'videoinput')

        console.log('[iVCam] Detected video devices:',
          videoCams.map((d, i) => `[${i}] ${d.label || '(no label)'} — ${d.deviceId.slice(0, 8)}`)
        )

        if (videoCams.length === 0) {
          setBackError('No camera devices found. Make sure iVCam is installed and running.')
          return
        }

        // ── Step 2: find iVCam device by label keywords ─────────────────────
        const IVCAM_KEYWORDS = ['ivcam', 'e2esoft', 'virtual', 'phone', 'epoccam', 'ndisptr']
        let ivcamDevice = videoCams.find(d =>
          IVCAM_KEYWORDS.some(kw => d.label.toLowerCase().includes(kw))
        )

        // Fallback: if labels are empty (no permission yet) OR no keyword match,
        // try every device that isn't the first one (usually the built-in webcam)
        if (!ivcamDevice) {
          if (videoCams.length < 2) {
            setBackError(
              `iVCam virtual camera not detected (${videoCams.length} device found).\n` +
              'Make sure iVCam app is open on your phone and connected via USB or Wi-Fi.'
            )
            return
          }
          // Try the second device as best guess
          ivcamDevice = videoCams[1]
          console.warn('[iVCam] Could not identify by label, falling back to device index 1:', ivcamDevice)
        }

        if (cancelled) return

        // ── Step 3: acquire the stream ──────────────────────────────────────
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: ivcamDevice.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })

        if (cancelled) {
          stream.getTracks().forEach(t => t.stop())
          return
        }

        ivcamStreamRef.current = stream
        setBackError(null)

        // ── Listen for track ended (iVCam disconnect / app close) ──────────
        const videoTrack = stream.getVideoTracks()[0]
        if (videoTrack) {
          videoTrack.addEventListener('ended', () => {
            if (cancelled) return
            console.warn('[iVCam] Video track ended — device disconnected')
            setBackError('iVCam disconnected. Reconnecting…')
            ivcamStreamRef.current = null
            // Auto-retry after a short delay
            setTimeout(() => {
              if (!cancelled) setIvcamRetryKey(k => k + 1)
            }, 2000)
          })
        }

        // ── Step 4: wire stream to video ref ────────────────────────────────
        // The <video> element may not be mounted yet (it renders only when
        // appType === IVCAM). Poll with requestAnimationFrame until it appears.
        function attachStream(attemptsLeft) {
          if (cancelled) return
          if (ivcamVideoRef.current) {
            ivcamVideoRef.current.srcObject = stream
            console.log('[iVCam] Stream attached to video element ✓')
          } else if (attemptsLeft > 0) {
            requestAnimationFrame(() => attachStream(attemptsLeft - 1))
          } else {
            console.error('[iVCam] Video ref never mounted after 60 frames')
          }
        }
        attachStream(60)

      } catch (err) {
        if (cancelled) return
        console.error('[useDualCamera] iVCam error:', err)
        if (err.name === 'NotAllowedError') {
          setBackError('Camera permission denied. Please allow camera access in the browser.')
        } else if (err.name === 'NotFoundError') {
          setBackError('iVCam device not found. Make sure the app is running on your phone.')
        } else {
          setBackError(`iVCam error: ${err.message}`)
        }
      }
    }

    startIvcam()

    return () => {
      cancelled = true
      if (ivcamStreamRef.current) {
        ivcamStreamRef.current.getTracks().forEach(t => t.stop())
        ivcamStreamRef.current = null
      }
    }
  }, [appType, ivcamRetryKey])

  // ── Hidden canvas sampler for M5 (COCO-SSD) ─────────────────────────────────
  // Every 200ms, draw either the MJPEG img or the iVCam hidden video onto the canvas.
  // Also performs liveness detection: if drawImage succeeds and the source has
  // valid dimensions, clear any backError (MJPEG onload is unreliable).
  useEffect(() => {
    function sample() {
      const canvas = backCanvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')

      const sourceEl = appType === BACK_CAM_TYPE.IVCAM
        ? ivcamVideoRef.current
        : backImgRef.current

      if (!sourceEl) return

      try {
        // Resize canvas to match source dimensions (only when changed)
        const w = sourceEl.naturalWidth  || sourceEl.videoWidth  || sourceEl.width  || 640
        const h = sourceEl.naturalHeight || sourceEl.videoHeight || sourceEl.height || 480
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width  = w
          canvas.height = h
        }
        ctx.drawImage(sourceEl, 0, 0, w, h)

        // ── Liveness check for MJPEG streams ────────────────────────────────
        // If the source has real dimensions, the stream IS alive.
        // Clear backError even if onload never fired (common with MJPEG).
        const realW = sourceEl.naturalWidth || sourceEl.videoWidth || 0
        if (realW > 0) {
          // Reset retry counter and clear error so the <img> becomes visible
          backRetryRef.current = 0
          clearTimeout(backRetryTimer.current)
          setBackError(null)
        }
      } catch (_) {
        // drawImage can throw if img not yet decoded — silently ignore
      }
    }

    canvasTimerRef.current = setInterval(sample, 200)
    return () => clearInterval(canvasTimerRef.current)
  }, [appType])

  // ── Test Connection ──────────────────────────────────────────────────────────
  const testConnection = useCallback(async () => {
    setConnStatus('testing')

    // MJPEG streams (/video) are infinite — img.onload never fires and onerror
    // fires immediately even when the server IS reachable.
    // Strategy: use fetch() with a short AbortController timeout.
    //   • Any HTTP response (200, 206, etc.) → server is up → 'ok'
    //   • Network error or timeout             → truly unreachable → 'fail'
    const controller = new AbortController()
    const timeoutId  = setTimeout(() => controller.abort(), 4000)

    try {
      await fetch(`${backStreamUrl}?t=${Date.now()}`, {
        signal: controller.signal,
        // 'no-cors' lets us reach the server even without CORS headers.
        // We won't be able to read the body, but a resolved promise means
        // the server responded — that's all we need.
        mode: 'no-cors',
        cache: 'no-store',
      })
      clearTimeout(timeoutId)
      setConnStatus('ok')
    } catch (e) {
      clearTimeout(timeoutId)
      // AbortError = our timeout fired = no response in 4 s
      // TypeError  = network unreachable (DNS / refused / CORS block)
      console.warn('[useDualCamera] testConnection failed:', e.message)
      setConnStatus('fail')
    }
  }, [backStreamUrl])

  // ── Back img error handler (with retry) ────────────────────────────────────
  // MJPEG <img> tags can fire onerror transiently on initial load even when the
  // server IS running. We retry up to 5 times (every 2 s) before giving up.
  const backRetryRef   = useRef(0)
  const backRetryTimer = useRef(null)

  const handleBackImgError = useCallback(() => {
    // MJPEG streams commonly fire onerror during initial connection setup
    // before frames start flowing. Be generous with retries.
    if (backRetryRef.current < 15) {
      backRetryRef.current += 1
      backRetryTimer.current = setTimeout(() => {
        if (backImgRef.current) {
          // Force reload by briefly clearing src then restoring
          const src = backImgRef.current.src
          backImgRef.current.src = ''
          backImgRef.current.src = src
        }
      }, 2000)
    } else {
      setBackError('Back camera not connected. Open IP Webcam on your phone and enter the URL above.')
    }
  }, [backImgRef])

  const handleBackImgLoad = useCallback(() => {
    // Clear retry state on successful load
    backRetryRef.current = 0
    clearTimeout(backRetryTimer.current)
    setBackError(null)
  }, [])

  // ── Retry iVCam (bump key to re-run the effect) ─────────────────────────────
  const retryIvcam = useCallback(() => {
    setBackError(null)
    setIvcamRetryKey(k => k + 1)
  }, [])

  // ── Stable canvas accessor for M5 ───────────────────────────────────────────
  const getBackCanvas = useCallback(() => backCanvasRef.current, [])

  return {
    // Front cam
    frontVideoRef,
    frontStream,
    error,

    // Back cam
    backImgRef,
    ivcamVideoRef,
    backCanvasRef,
    getBackCanvas,
    backStreamUrl,
    setBackStreamUrl,
    appType,
    setAppType,
    backError,
    handleBackImgError,
    handleBackImgLoad,

    // Settings / testing
    connectionStatus,
    testConnection,
    retryIvcam,
  }
}
