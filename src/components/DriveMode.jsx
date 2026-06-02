import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MONITOR_MODE, useApp } from '../AppContext'
import useDualCamera, { BACK_CAM_TYPE } from '../hooks/useDualCamera'
import TopBar from './TopBar'
import CameraFeed from './CameraFeed'
import DriverMonitor from '../modules/DriverMonitor'
import RoadMonitor from '../modules/RoadMonitor'

const ALERT_COLORS = {
  drowsy: '#f59e0b',
  distracted: '#ef4444',
  headDown: '#ef4444',
  missing: '#a855f7',
  pedestrian: '#f59e0b',
  vehicle: '#ef4444',
  collision: '#dc2626',
}

function speakAlert(message) {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const utter = new SpeechSynthesisUtterance(message)
  utter.rate = 1
  utter.pitch = 1
  utter.volume = 1
  window.speechSynthesis.speak(utter)
}

export default function DriveMode() {
  const { monitorMode } = useApp()
  const cam = useDualCamera()
  const overlayCanvasRef = useRef(null)
  const roadStartedRef = useRef(false)
  const alertTimerRef = useRef(null)

  const [activeAlert, setActiveAlert] = useState(null)

  const handleAlert = useCallback((type, message) => {
    console.warn('[DriveMode] Alert:', type, message)
    setActiveAlert({ type, message })
    speakAlert(message)

    if (alertTimerRef.current) clearTimeout(alertTimerRef.current)
    alertTimerRef.current = setTimeout(() => setActiveAlert(null), type === 'collision' ? 7000 : 4500)
  }, [])

  useEffect(() => {
    const el = cam.frontVideoRef.current
    if (!el || !cam.frontStream) return

    DriverMonitor.start(el, handleAlert)
    return () => DriverMonitor.stop()
  }, [cam.frontStream, cam.frontVideoRef, handleAlert])

  useEffect(() => {
    if (!cam.canvasReady || !overlayCanvasRef.current) return
    if (roadStartedRef.current) return

    roadStartedRef.current = true
    console.info('[DriveMode] Starting RoadMonitor')
    RoadMonitor.start(cam.getBackCanvas, overlayCanvasRef.current, handleAlert)

    return () => {
      RoadMonitor.stop()
      roadStartedRef.current = false
    }
  }, [cam.canvasReady, cam.getBackCanvas, handleAlert])

  useEffect(() => {
    RoadMonitor.stop()
    roadStartedRef.current = false
  }, [cam.appType, cam.backStreamUrl, cam.roomId])

  useEffect(() => {
    return () => {
      DriverMonitor.stop()
      RoadMonitor.stop()
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current)
      window.speechSynthesis?.cancel()
    }
  }, [])

  const isMap = monitorMode === MONITOR_MODE.MAP

  return (
    <div className="flex flex-col w-full h-full" style={{ background: '#09090b', position: 'relative' }}>
      <TopBar
        backStreamUrl={cam.backStreamUrl}
        setBackStreamUrl={cam.setBackStreamUrl}
        appType={cam.appType}
        setAppType={cam.setAppType}
        connectionStatus={cam.connectionStatus}
        testConnection={cam.testConnection}
        backError={cam.backError}
        retryIvcam={cam.retryIvcam}
        roomId={cam.roomId}
        setRoomId={cam.setRoomId}
        pairingLink={cam.pairingLink}
      />

      <div className="flex gap-px flex-1" style={{ minHeight: 0 }}>
        <CameraFeed id="cam-driver" label="Driver" videoRef={cam.frontVideoRef} stream={cam.frontStream} error={cam.error} />

        <div style={{ flex: 1, position: 'relative', minWidth: 0, display: 'flex' }}>
          <CameraFeed
            id="cam-road"
            label="Road"
            backVideoRef={cam.backVideoRef}
            imgRef={cam.backImgRef}
            streamUrl={cam.backStreamUrl}
            backError={cam.backError}
            onImgError={cam.handleBackImgError}
            onImgLoad={cam.handleBackImgLoad}
            ivcamVideoRef={cam.ivcamVideoRef}
            isIvcam={false}
          />

          <canvas
            ref={overlayCanvasRef}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              zIndex: 20,
            }}
          />
        </div>
      </div>

      {isMap && (
        <div className="h-28 flex items-center justify-center text-sm" style={{ color: '#94a3b8', borderTop: '1px solid #1f2937' }}>
          Map mode placeholder active
        </div>
      )}

      <canvas ref={cam.backCanvasRef} style={{ display: 'none' }} aria-hidden="true" />

      {cam.appType === BACK_CAM_TYPE.PHONE_WEBRTC && !cam.backConnected && (
        <div style={{ position: 'absolute', top: 60, right: 10, zIndex: 900, padding: '8px 10px', borderRadius: 8, background: 'rgba(30,41,59,0.9)', border: '1px solid rgba(59,130,246,0.3)', color: '#93c5fd', fontSize: 12 }}>
          Open this on phone: {cam.pairingLink}
        </div>
      )}

      {activeAlert && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            top: 70,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 999,
            background: 'rgba(2,6,23,0.88)',
            border: `1px solid ${ALERT_COLORS[activeAlert.type] || '#ef4444'}`,
            borderRadius: 10,
            color: '#e2e8f0',
            padding: '10px 14px',
            fontWeight: 600,
            fontSize: 14,
            maxWidth: '92vw',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {activeAlert.message}
        </div>
      )}
    </div>
  )
}