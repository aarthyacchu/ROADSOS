import React, { useState, useEffect } from 'react'
import { useApp, MONITOR_MODE } from '../AppContext'
import { BACK_CAM_TYPE } from '../hooks/useDualCamera'
import useDualCamera from '../hooks/useDualCamera'
import TopBar from './TopBar'
import CameraFeed from './CameraFeed'

/**
 * DriveMode — root of the active monitoring UI.
 *
 * This is the single place useDualCamera() is called.
 * All refs and state flow down to TopBar (settings) and CameraFeed (display).
 *
 * Hidden canvas (backCanvasRef) is also rendered here as a real DOM element
 * so it can receive drawImage() calls from the hook's 200ms interval.
 */
export default function DriveMode() {
  const { monitorMode, mapQuery } = useApp()
  const isMap = monitorMode === MONITOR_MODE.MAP

  const cam = useDualCamera()

  const isIvcam = cam.appType === BACK_CAM_TYPE.IVCAM

  // Props shared to both monitoring and map compact feeds
  const frontProps = {
    videoRef:  cam.frontVideoRef,
    stream:    cam.frontStream,
    error:     cam.error,
  }
  const backProps = {
    imgRef:       cam.backImgRef,
    streamUrl:    cam.backStreamUrl,
    backError:    cam.backError,
    onImgError:   cam.handleBackImgError,
    onImgLoad:    cam.handleBackImgLoad,
    ivcamVideoRef: cam.ivcamVideoRef,
    isIvcam,
  }

  return (
    <div className="flex flex-col w-full h-full fade-in" style={{ background: '#0a0a0a' }}>
      <TopBar
        backStreamUrl={cam.backStreamUrl}
        setBackStreamUrl={cam.setBackStreamUrl}
        appType={cam.appType}
        setAppType={cam.setAppType}
        connectionStatus={cam.connectionStatus}
        testConnection={cam.testConnection}
        backError={cam.backError}
        retryIvcam={cam.retryIvcam}
      />

      {/*
        Camera strip — ALWAYS MOUNTED so video/img elements are never destroyed.
        In monitoring mode  → fills all remaining height (flex: 1).
        In map mode         → fixed 28% height strip at the top.
        Switching mode only changes CSS; refs stay alive.
      */}
      <div
        className="flex gap-px flex-shrink-0"
        style={{
          background: '#050505',
          flex: isMap ? 'none' : 1,
          height: isMap ? '28%' : undefined,
          minHeight: 0,
        }}
      >
        <CameraFeed id="cam-driver" label="Driver" compact={isMap} {...frontProps} />
        <CameraFeed id="cam-road"   label="Road"   compact={isMap} {...backProps}  />
      </div>

      {/* Divider shown only in map mode */}
      {isMap && (
        <div className="h-px w-full flex-shrink-0" style={{ background: 'rgba(239,68,68,0.25)' }} />
      )}

      {/* Map panel — only rendered in map mode (no cameras here) */}
      {isMap && (
        <div
          id="map-container"
          className="flex-1 relative"
          style={{ background: '#0d1117', minHeight: 0 }}
        >
          <GoogleMapPanel query={mapQuery} />
        </div>
      )}

      {/* Hidden canvas for M5 / COCO-SSD — always mounted */}
      <canvas
        ref={cam.backCanvasRef}
        style={{ display: 'none', position: 'absolute', pointerEvents: 'none' }}
        aria-hidden="true"
      />
    </div>
  )
}

// ─── Google Map Panel ─────────────────────────────────────────────────────────
/**
 * Renders a Google Maps iframe embed when `query` is set.
 * Falls back to the idle grid placeholder when no query is active.
 * An animated Alita "Locating…" overlay fades out once the map loads.
 */
function GoogleMapPanel({ query }) {
  const [loaded, setLoaded]   = useState(false)
  const [prevQuery, setPrevQuery] = useState('')

  // When query changes, reset load state
  useEffect(() => {
    if (!query) return
    setLoaded(false)
    setPrevQuery(query)
  }, [query])

  const activeQuery = query || prevQuery
  const embedSrc = activeQuery
    ? `https://maps.google.com/maps?q=${encodeURIComponent(activeQuery)}&output=embed&hl=en`
    : null

  return (
    <div className="absolute inset-0" style={{ background: '#0d1117', overflow: 'hidden' }}>

      {/* ── Keyframe styles ── */}
      <style>{`
        @keyframes gmp-fadein  { from { opacity: 0; } to { opacity: 1; } }
        @keyframes gmp-fadeout { from { opacity: 1; } to { opacity: 0; } }
        @keyframes gmp-pulse   { 0%,100% { opacity:.4; transform:scale(1); }
                                  50%     { opacity:1;  transform:scale(1.12); } }
        @keyframes gmp-scan    { 0% { top:0; } 100% { top:100%; } }
        @keyframes gmp-ring    {
          0%   { transform:scale(.7); opacity:.8; }
          100% { transform:scale(2.2); opacity:0; }
        }
      `}</style>

      {/* ── Idle placeholder (shown when no query yet) ── */}
      {!activeQuery && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 pointer-events-none select-none"
          style={{ animation: 'gmp-fadein .4s ease' }}
        >
          <div
            className="absolute inset-0 opacity-[0.04]"
            style={{
              backgroundImage: `
                linear-gradient(rgba(59,130,246,0.8) 1px, transparent 1px),
                linear-gradient(90deg, rgba(59,130,246,0.8) 1px, transparent 1px)
              `,
              backgroundSize: '40px 40px',
            }}
          />
          <div className="relative z-10 flex flex-col items-center gap-3 opacity-30">
            <svg width={48} height={48} viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth={1.5}>
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span
              style={{ color: '#3b82f6', fontFamily: "'Orbitron', sans-serif",
                       fontWeight: 500, fontSize: 12, letterSpacing: '0.12em', textTransform: 'uppercase' }}
            >
              Say  "Alita find &lt;place&gt;"
            </span>
          </div>
        </div>
      )}

      {/* ── Google Maps iframe ── */}
      {embedSrc && (
        <iframe
          key={activeQuery}               /* remounts on every new query */
          src={embedSrc}
          title={`Map – ${activeQuery}`}
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          onLoad={() => setLoaded(true)}
          style={{
            position: 'absolute', inset: 0,
            width: '100%', height: '100%',
            border: 'none',
            opacity: loaded ? 1 : 0,
            transition: 'opacity .6s ease',
          }}
        />
      )}

      {/* ── Alita scanning overlay (visible while map loads) ── */}
      {activeQuery && !loaded && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-5 pointer-events-none select-none"
          style={{
            background: 'linear-gradient(160deg,#0d1117 0%,#0a1020 100%)',
            animation: 'gmp-fadein .3s ease',
          }}
        >
          {/* Pulsing rings */}
          {[0, 0.45, 0.9].map((delay, i) => (
            <span key={i} style={{
              position: 'absolute',
              width: 90, height: 90,
              borderRadius: '50%',
              border: '1.5px solid rgba(59,130,246,0.5)',
              animation: `gmp-ring 1.8s ease-out ${delay}s infinite`,
            }} />
          ))}

          {/* Pin icon */}
          <div style={{ position: 'relative', zIndex: 1 }}>
            <svg width={42} height={42} viewBox="0 0 24 24" fill="none"
                 stroke="#3b82f6" strokeWidth={1.6}
                 style={{ animation: 'gmp-pulse 2s ease infinite', filter: 'drop-shadow(0 0 8px #3b82f6aa)' }}>
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          </div>

          {/* "ALITA — LOCATING" label */}
          <div style={{ position: 'relative', zIndex: 1, textAlign: 'center' }}>
            <div style={{
              fontFamily: "'Orbitron', sans-serif",
              fontSize: 10, letterSpacing: '0.18em',
              color: '#3b82f6', textTransform: 'uppercase',
              marginBottom: 6,
            }}>
              Alita — Locating
            </div>
            <div style={{
              fontFamily: "'Inter', sans-serif",
              fontSize: 15, fontWeight: 600,
              color: '#e2e8f0', maxWidth: 260,
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>
              {activeQuery}
            </div>
          </div>

          {/* Horizontal scan line */}
          <div style={{
            position: 'absolute', left: 0, right: 0, height: 1,
            background: 'linear-gradient(90deg,transparent,rgba(59,130,246,0.6),transparent)',
            animation: 'gmp-scan 2.2s linear infinite',
            pointerEvents: 'none',
          }} />
        </div>
      )}
    </div>
  )
}
