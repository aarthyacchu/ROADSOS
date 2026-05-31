import { useCallback, useEffect, useRef, useState } from 'react'

const LS_FRAME_URL = 'alita_frame_url'
// Default to network IP instead of hostname for better phone connectivity
const getDefaultFrameUrl = () => {
  const hostname = window.location.hostname
  // If localhost, try to use the network IP from Vite's network URL
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    // Check if there's a stored value first
    const stored = localStorage.getItem(LS_FRAME_URL)
    if (stored) return stored
    // Otherwise return localhost (user will need to update in settings)
    return 'http://192.168.0.101:8789'
  }
  return `http://${hostname}:8789`
}
const DEFAULT_FRAME_URL = getDefaultFrameUrl()
const POLL_INTERVAL_MS = 100
const FRAME_INTERVAL_MS = 90

export const BACK_CAM_TYPE = {
  PHONE_WEBRTC: 'phone_webrtc', // kept for SettingsPanel compat, value unused
}

export default function useDualCamera() {
  const [frontStream, setFrontStream] = useState(null)
  const [error, setError] = useState(null)
  const [backError, setBackError] = useState(null)
  const [canvasReady, setCanvasReady] = useState(false)
  const [backConnected, setBackConnected] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState('idle')
  const [frameUrl, _setFrameUrl] = useState(() => localStorage.getItem(LS_FRAME_URL) || DEFAULT_FRAME_URL)

  const frontVideoRef = useRef(null)
  const backImgRef = useRef(null)      // hidden <img> that receives polled frames
  const backCanvasRef = useRef(null)   // hidden <canvas> TensorFlow reads from
  const drawTimerRef = useRef(null)
  const pollTimerRef = useRef(null)
  const canvasReadyRef = useRef(false)
  const stoppedRef = useRef(false)
  const missFramesRef = useRef(0)

  const setBackStreamUrl = useCallback((url) => {
    const v = (url || '').trim()
    if (!v) return
    localStorage.setItem(LS_FRAME_URL, v)
    _setFrameUrl(v)
    setBackError(null)
  }, [])

  // No-op stubs kept so nothing breaks in DriveMode/SettingsPanel
  const setAppType = useCallback(() => {}, [])
  const setRoomId = useCallback(() => {}, [])

  const retryIvcam = useCallback(() => {
    stoppedRef.current = false
    setBackError(null)
    startPolling()
  }, [])

  const testConnection = useCallback(async () => {
    setConnectionStatus('testing')
    try {
      const r = await fetch(`${frameUrl}/health`)
      setConnectionStatus(r.ok ? 'ok' : 'fail')
    } catch {
      setConnectionStatus('fail')
    }
  }, [frameUrl])

  // Pairing link: phone opens this URL to know which server to POST to
  // Use the actual network IP instead of localhost/hostname
  const getNetworkIP = () => {
    const hostname = window.location.hostname
    // If accessing via localhost, we need to show the actual IP in the pairing link
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      // Extract IP from frameUrl if it contains one, otherwise use a placeholder
      const ipMatch = frameUrl.match(/(\d+\.\d+\.\d+\.\d+)/)
      return ipMatch ? ipMatch[1] : '<YOUR_IP>'
    }
    return hostname
  }
  const networkIP = getNetworkIP()
  const pairingLink = `http://${networkIP}:8789/phone?server=http://${networkIP}:8789`

  // ── Front camera ────────────────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then(stream => {
        if (!mounted) { stream.getTracks().forEach(t => t.stop()); return }
        setFrontStream(stream)
        setError(null)
      })
      .catch(e => setError(`Front camera error: ${e.message}`))
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    const vid = frontVideoRef.current
    if (!vid || !frontStream) return
    if (vid.srcObject === frontStream) return
    vid.srcObject = frontStream
    vid.play().catch(() => {})
  }, [frontStream])

  // ── Frame draw loop: img → canvas ───────────────────────────────────────────
  const startDrawLoop = useCallback(() => {
    if (drawTimerRef.current) clearInterval(drawTimerRef.current)
    drawTimerRef.current = setInterval(() => {
      const img = backImgRef.current
      const canvas = backCanvasRef.current
      if (!img || !canvas || !img.complete || img.naturalWidth === 0) return

      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return

      if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
      }

      ctx.drawImage(img, 0, 0)

      if (!canvasReadyRef.current) {
        const px = ctx.getImageData((canvas.width / 2) | 0, (canvas.height / 2) | 0, 1, 1).data
        if (px[3] > 0) {
          canvasReadyRef.current = true
          setCanvasReady(true)
          console.log('[useDualCamera] Canvas ready')
        }
      }
    }, FRAME_INTERVAL_MS)
  }, [])

  // ── Frame poll loop: GET /frame → img src ───────────────────────────────────
  function startPolling() {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current)
    missFramesRef.current = 0

    pollTimerRef.current = setInterval(async () => {
      if (stoppedRef.current) return

      try {
        const r = await fetch(`${frameUrl}/frame?t=${Date.now()}`, { cache: 'no-store' })
        
        if (r.status === 204) {
          missFramesRef.current++
          if (missFramesRef.current > 30) {
            setBackConnected(false)
            setConnectionStatus('fail')
            setBackError('No frames from phone. Open the phone page and start camera.')
          }
          return
        }

        if (!r.ok) { missFramesRef.current++; return }

        const blob = await r.blob()
        const url = URL.createObjectURL(blob)
        const img = backImgRef.current
        if (img) {
          const old = img.src
          img.src = url
          img.onload = () => { if (old.startsWith('blob:')) URL.revokeObjectURL(old) }
        }

        missFramesRef.current = 0
        if (!backConnected) {
          setBackConnected(true)
          setConnectionStatus('ok')
          setBackError(null)
          startDrawLoop()
        }
      } catch (e) {
        missFramesRef.current++
        if (missFramesRef.current > 10) {
          setConnectionStatus('fail')
          setBackError('Frame server unreachable. Run: npm run dev:frame')
        }
      }
    }, POLL_INTERVAL_MS)
  }

  useEffect(() => {
    stoppedRef.current = false
    canvasReadyRef.current = false
    setCanvasReady(false)
    setBackConnected(false)
    setConnectionStatus('idle')

    startPolling()
    startDrawLoop()

    return () => {
      stoppedRef.current = true
      clearInterval(pollTimerRef.current)
      clearInterval(drawTimerRef.current)
    }
  }, [frameUrl, startDrawLoop])

  const getBackCanvas = useCallback(() => backCanvasRef.current, [])

  return {
    frontVideoRef,
    frontStream,
    error,
    backVideoRef: null,            // no video element needed
    backImgRef,
    ivcamVideoRef: null,
    backCanvasRef,
    getBackCanvas,
    backStreamUrl: frameUrl,
    setBackStreamUrl,
    appType: BACK_CAM_TYPE.PHONE_WEBRTC,  // kept for SettingsPanel compat
    setAppType,
    backError,
    handleBackImgError: () => {},
    handleBackImgLoad: () => {},
    canvasReady,
    connectionStatus,
    testConnection,
    retryIvcam,
    roomId: '',
    setRoomId,
    pairingLink,
    backConnected,
  }
}
