import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

const LS_BACK_CAM_TYPE = 'alita_back_cam_type'
const LS_SIGNAL_URL = 'alita_signal_url'
const LS_ROOM = 'alita_room_id'

export const BACK_CAM_TYPE = {
  PHONE_WEBRTC: 'phone_webrtc',
}

const DEFAULT_SIGNAL_URL = `wss://${window.location.hostname}:8788/ws`
const DEFAULT_ROOM = 'alita-road'
const FRAME_INTERVAL_MS = 90

export default function useDualCamera() {
  const [frontStream, setFrontStream] = useState(null)
  const [error, setError] = useState(null)

  const [appType, _setAppType] = useState(() => localStorage.getItem(LS_BACK_CAM_TYPE) || BACK_CAM_TYPE.PHONE_WEBRTC)
  const [signalUrl, _setSignalUrl] = useState(() => localStorage.getItem(LS_SIGNAL_URL) || DEFAULT_SIGNAL_URL)
  const [roomId, _setRoomId] = useState(() => localStorage.getItem(LS_ROOM) || DEFAULT_ROOM)

  const [backError, setBackError] = useState(null)
  const [connectionStatus, setConnectionStatus] = useState('idle')
  const [canvasReady, setCanvasReady] = useState(false)
  const [backConnected, setBackConnected] = useState(false)

  const frontVideoRef = useRef(null)
  const backVideoRef = useRef(null)
  const backCanvasRef = useRef(null)

  const wsRef = useRef(null)
  const pcRef = useRef(null)
  const remoteStreamRef = useRef(null)
  const frameTimerRef = useRef(null)
  const drawLockRef = useRef(false)
  const reconnectTimerRef = useRef(null)
  const stoppedRef = useRef(false)

  // Use a ref instead of state inside the frame pump — avoids stale closure
  // and the infinite reconnect loop it causes
  const canvasReadyRef = useRef(false)

  const pairingLink = useMemo(() => {
    const encodedSignal = encodeURIComponent(signalUrl)
    const encodedRoom = encodeURIComponent(roomId)
    
    // Extract hostname from signalUrl if it contains an IP address
    // This ensures phone link uses the same IP as the WebSocket connection
    let hostname = window.location.hostname
    try {
      const signalHostMatch = signalUrl.match(/wss?:\/\/([^:\/]+)/)
      if (signalHostMatch && signalHostMatch[1] !== 'localhost') {
        hostname = signalHostMatch[1]
      }
    } catch (e) {
      console.warn('[useDualCamera] Could not parse signal URL:', e)
    }
    
    return `https://${hostname}:8788/phone?room=${encodedRoom}&signal=${encodedSignal}`
  }, [roomId, signalUrl])

  const stopPeer = useCallback(() => {
    if (frameTimerRef.current) {
      clearInterval(frameTimerRef.current)
      frameTimerRef.current = null
    }
    if (pcRef.current) {
      try { pcRef.current.close() } catch { }
      pcRef.current = null
    }
    if (wsRef.current) {
      try { wsRef.current.close() } catch { }
      wsRef.current = null
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop())
      remoteStreamRef.current = null
    }
    if (backVideoRef.current) backVideoRef.current.srcObject = null
    drawLockRef.current = false
    canvasReadyRef.current = false
    setBackConnected(false)
    setCanvasReady(false)
  }, [])

  const setAppType = useCallback((type) => {
    localStorage.setItem(LS_BACK_CAM_TYPE, type)
    _setAppType(type)
    setBackError(null)
  }, [])

  const setBackStreamUrl = useCallback((url) => {
    const value = (url || '').trim()
    if (!value) return
    
    // Validate WebSocket URL format
    if (!value.startsWith('ws://') && !value.startsWith('wss://')) {
      setBackError('Invalid WebSocket URL: must start with ws:// or wss://')
      return
    }
    
    // Validate URL structure
    try {
      const parsed = new URL(value)
      if (!parsed.hostname) {
        setBackError('Invalid WebSocket URL: missing hostname')
        return
      }
    } catch (e) {
      setBackError(`Invalid WebSocket URL: ${e.message}`)
      return
    }
    
    // Only save if valid
    localStorage.setItem(LS_SIGNAL_URL, value)
    _setSignalUrl(value)
    setBackError(null)
  }, [])

  const setRoomId = useCallback((value) => {
    const room = (value || '').trim() || DEFAULT_ROOM
    localStorage.setItem(LS_ROOM, room)
    _setRoomId(room)
    setBackError(null)
  }, [])

  // FIXED: empty deps [] — startFramePump reference never changes,
  // so connectWebRtcBackCamera never gets recreated, loop is broken
  const startFramePump = useCallback(() => {
    if (frameTimerRef.current) clearInterval(frameTimerRef.current)

    frameTimerRef.current = setInterval(() => {
      if (drawLockRef.current) return
      drawLockRef.current = true
      try {
        const v = backVideoRef.current
        const c = backCanvasRef.current
        if (!v || !c || v.readyState < 2) return
        const ctx = c.getContext('2d', { willReadFrequently: true })
        if (!ctx) return

        const w = v.videoWidth || 640
        const h = v.videoHeight || 480
        if (c.width !== w || c.height !== h) {
          c.width = w
          c.height = h
          console.log('[useDualCamera] Back canvas resized:', w, h)
        }

        ctx.drawImage(v, 0, 0, w, h)

        // Read from ref, not state — no stale closure
        if (!canvasReadyRef.current) {
          const px = ctx.getImageData((w / 2) | 0, (h / 2) | 0, 1, 1).data
          if (px[3] > 0) {
            canvasReadyRef.current = true
            setCanvasReady(true)
            console.log('[useDualCamera] Canvas ready for TensorFlow')
          }
        }
      } catch (e) {
        console.error('[useDualCamera] Frame pump error:', e)
        canvasReadyRef.current = false
        setCanvasReady(false)
      } finally {
        drawLockRef.current = false
      }
    }, FRAME_INTERVAL_MS)
  }, []) // <-- EMPTY: this is the fix

  const connectWebRtcBackCamera = useCallback(() => {
    if (appType !== BACK_CAM_TYPE.PHONE_WEBRTC) return

    stopPeer()
    stoppedRef.current = false
    setConnectionStatus('testing')
    setBackError(null)

    let ws
    try {
      console.log('[DEBUG] Creating WebSocket with URL:', signalUrl)
      ws = new WebSocket(signalUrl)
      console.log('[DEBUG] WebSocket created successfully')
    } catch (e) {
      console.error('[DEBUG] WebSocket creation failed:', e)
      setBackError(`Invalid WebSocket URL: ${e.message}`)
      setConnectionStatus('fail')
      return
    }
    wsRef.current = ws

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      iceCandidatePoolSize: 8,
    })
    pcRef.current = pc

    pc.onicecandidate = (event) => {
      if (!event.candidate || ws.readyState !== WebSocket.OPEN) return
      ws.send(JSON.stringify({ type: 'candidate', role: 'viewer', room: roomId, candidate: event.candidate }))
    }

    pc.ontrack = (event) => {
      console.log('[DEBUG] pc.ontrack fired! Event:', event)
      const stream = event.streams?.[0]
      if (!stream) {
        console.warn('[DEBUG] pc.ontrack: No stream in event')
        return
      }
      console.log('[DEBUG] pc.ontrack: Stream received, tracks:', stream.getTracks().length)
      remoteStreamRef.current = stream
      const vid = backVideoRef.current
      if (vid) {
        vid.srcObject = stream
        vid.play().catch((e) => console.warn('[useDualCamera] back video play():', e))
      }
      setBackConnected(true)
      setBackError(null)
      setConnectionStatus('ok')
      startFramePump()
      console.log('[useDualCamera] Received phone WebRTC track')
    }

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState
      console.log('[useDualCamera] Peer state:', state)
      if (state === 'failed' || state === 'disconnected' || state === 'closed') {
        setBackConnected(false)
        canvasReadyRef.current = false
        setCanvasReady(false)
        if (!stoppedRef.current) {
          setBackError('Phone camera disconnected. Retrying WebRTC...')
          reconnectTimerRef.current = setTimeout(() => {
            if (!stoppedRef.current) connectWebRtcBackCamera()
          }, 1500)
        }
      }
    }

    ws.onopen = () => {
      console.log('[DEBUG] ws.onopen fired! WebSocket connected successfully')
      console.log('[DEBUG] Sending join message with room:', roomId)
      ws.send(JSON.stringify({ type: 'join', role: 'viewer', room: roomId }))
      console.log('[useDualCamera] Signaling connected as viewer')
    }

    ws.onmessage = async (event) => {
      console.log('[DEBUG] ws.onmessage received:', event.data)
      let message
      try { 
        message = JSON.parse(event.data)
        console.log('[DEBUG] Parsed message:', message)
      } catch (e) {
        console.error('[DEBUG] Failed to parse message:', e)
        return
      }

      if (message.type === 'peer-ready' && message.role === 'publisher') {
        console.log('[DEBUG] Publisher is ready, creating offer...')
        try {
          const offer = await pc.createOffer({ offerToReceiveVideo: true, offerToReceiveAudio: false })
          console.log('[DEBUG] Offer created:', offer)
          await pc.setLocalDescription(offer)
          console.log('[DEBUG] Local description set, sending offer to server')
          ws.send(JSON.stringify({ type: 'offer', role: 'viewer', room: roomId, sdp: offer }))
        } catch (e) {
          console.error('[DEBUG] Offer creation failed:', e)
          setBackError(`Offer creation failed: ${e.message}`)
        }
        return
      }

      if (message.type === 'answer' && message.sdp) {
        console.log('[DEBUG] Received answer from publisher')
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(message.sdp))
          console.log('[DEBUG] Remote description set successfully')
        } catch (e) {
          console.error('[DEBUG] Answer failed:', e)
          setBackError(`Answer failed: ${e.message}`)
        }
        return
      }

      if (message.type === 'candidate' && message.candidate) {
        console.log('[DEBUG] Received ICE candidate')
        try {
          await pc.addIceCandidate(new RTCIceCandidate(message.candidate))
          console.log('[DEBUG] ICE candidate added successfully')
        } catch (e) {
          console.warn('[DEBUG] addIceCandidate failed:', e)
        }
      }
    }

    ws.onerror = (event) => {
      console.error('[DEBUG] ws.onerror fired! Event:', event)
      console.error('[DEBUG] WebSocket error details:', {
        type: event.type,
        target: event.target,
        readyState: ws.readyState,
        url: ws.url
      })
      setConnectionStatus('fail')
      setBackError('Signaling server unreachable. Start server and retry.')
    }

    ws.onclose = (event) => {
      console.log('[DEBUG] ws.onclose fired! Event:', {
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
        timeStamp: event.timeStamp
      })
      if (!stoppedRef.current) {
        console.log('[DEBUG] Setting connection status to fail (not stopped)')
        setConnectionStatus('fail')
      } else {
        console.log('[DEBUG] Connection closed but stopped flag is true')
      }
    }
  }, [appType, roomId, signalUrl, startFramePump, stopPeer])

  // Front camera
  useEffect(() => {
    let mounted = true
    async function startFrontCam() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
        if (!mounted) { stream.getTracks().forEach((t) => t.stop()); return }
        setFrontStream(stream)
        setError(null)
      } catch (e) {
        console.error('[useDualCamera] Front camera error:', e)
        setError(`Front camera error: ${e.message}`)
      }
    }
    startFrontCam()
    return () => { mounted = false }
  }, [])

  // Attach frontStream to video element whenever either changes
  useEffect(() => {
    const vid = frontVideoRef.current
    if (!vid || !frontStream) return
    if (vid.srcObject === frontStream) return
    vid.srcObject = frontStream
    vid.play().catch((e) => console.warn('[useDualCamera] front video play():', e))
  }, [frontStream])

  useEffect(() => {
    if (appType !== BACK_CAM_TYPE.PHONE_WEBRTC) return undefined
    connectWebRtcBackCamera()
    return () => {
      stoppedRef.current = true
      clearTimeout(reconnectTimerRef.current)
      stopPeer()
    }
  }, [appType, connectWebRtcBackCamera, signalUrl, roomId, stopPeer])

  const testConnection = useCallback(async () => {
    setConnectionStatus('testing')
    try {
      const response = await fetch(`https://${window.location.hostname}:8788/health`)
      setConnectionStatus(response.ok ? 'ok' : 'fail')
    } catch {
      setConnectionStatus('fail')
    }
  }, [])

  const retryIvcam = useCallback(() => {
    stoppedRef.current = false
    setBackError(null)
    connectWebRtcBackCamera()
  }, [connectWebRtcBackCamera])

  const getBackCanvas = useCallback(() => backCanvasRef.current, [])

  return {
    frontVideoRef,
    frontStream,
    error,
    backVideoRef,
    backImgRef: null,
    ivcamVideoRef: null,
    backCanvasRef,
    getBackCanvas,
    backStreamUrl: signalUrl,
    setBackStreamUrl,
    appType,
    setAppType,
    backError,
    handleBackImgError: () => { },
    handleBackImgLoad: () => { },
    canvasReady,
    connectionStatus,
    testConnection,
    retryIvcam,
    roomId,
    setRoomId,
    pairingLink,
    backConnected,
  }
}