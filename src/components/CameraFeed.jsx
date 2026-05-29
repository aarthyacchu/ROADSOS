import React from 'react'

/**
 * CameraFeed
 *
 * Props:
 *   label        {string}       — "Driver" | "Road"
 *   id           {string}       — wrapper element id
 *   compact      {boolean}      — compact strip mode
 *
 * Front camera (type="front"):
 *   videoRef     {React.Ref}    — ref for <video> element
 *   stream       {MediaStream}  — live stream (truthy = active)
 *   error        {string|null}  — permission / device error
 *
 * Back camera (type="back"):
 *   imgRef       {React.Ref}    — ref for <img> element (MJPEG)
 *   streamUrl    {string}       — MJPEG URL
 *   backError    {string|null}  — connection error
 *   onImgError   {function}
 *   onImgLoad    {function}
 *
 *   ivcamVideoRef {React.Ref}  — ref for hidden iVCam <video>
 *   isIvcam       {boolean}    — when true renders ivcamVideoRef video instead of img
 */
export default function CameraFeed({
  label,
  id,
  compact = false,
  // front
  videoRef,
  stream,
  error,
  // back
  imgRef,
  streamUrl,
  backError,
  onImgError,
  onImgLoad,
  ivcamVideoRef,
  isIvcam = false,
}) {
  const hasLiveFront = !!stream && !error
  const hasLiveBack  = isIvcam ? true : (!!streamUrl && !backError)
  const isFront = !!videoRef
  const hasLive = isFront ? hasLiveFront : hasLiveBack
  const displayError = isFront ? error : backError

  return (
    <div
      id={id}
      className={`relative flex flex-col overflow-hidden cam-scanlines ${compact ? 'rounded-lg' : ''}`}
      style={{
        background: '#0d0d0d',
        border: '1px solid rgba(255,255,255,0.07)',
        flex: 1,
      }}
    >
      {/* ── Front camera: <video> ─────────────────────────────────────────── */}
      {isFront && (
        <video
          id="front-video"
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: 'scaleX(-1)',          // mirror webcam
            display: hasLiveFront ? 'block' : 'none',
            zIndex: 1,
          }}
        />
      )}

      {/* ── Back camera: MJPEG <img> ──────────────────────────────────────── */}
      {/* NOTE: MJPEG streams don't reliably fire onload. Keep the <img> in the
          DOM even during errors (using visibility:hidden) so the canvas sampler
          can detect liveness via naturalWidth and auto-clear the error. */}
      {!isFront && !isIvcam && (
        <img
          ref={imgRef}
          src={streamUrl}
          onError={onImgError}
          onLoad={onImgLoad}
          alt="Back camera feed"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            visibility: backError ? 'hidden' : 'visible',
            zIndex: 1,
          }}
        />
      )}

      {/* ── Back camera: iVCam <video> ────────────────────────────────────── */}
      {!isFront && isIvcam && (
        <video
          ref={ivcamVideoRef}
          autoPlay
          playsInline
          muted
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            visibility: backError ? 'hidden' : 'visible',
            zIndex: 1,
          }}
        />
      )}

      {/* ── Shimmer shown when no live feed ───────────────────────────────── */}
      {!hasLive && !displayError && (
        <div className="cam-placeholder absolute inset-0" style={{ zIndex: 1 }} />
      )}

      {/* ── Corner decorators ─────────────────────────────────────────────── */}
      <CornerDecorators />

      {/* ── No-signal placeholder icon ────────────────────────────────────── */}
      {!hasLive && !displayError && (
        <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
          <div className="flex flex-col items-center gap-3 opacity-20">
            <CamIcon size={compact ? 24 : 48} />
            {!compact && (
              <span className="text-xs uppercase tracking-widest" style={{ color: '#6b7280', fontWeight: 500 }}>
                No Signal
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Error overlay ─────────────────────────────────────────────────── */}
      {displayError && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10 px-4 text-center pointer-events-none"
          style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)' }}
        >
          <svg width={32} height={32} viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth={1.5}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p className="text-xs leading-relaxed" style={{ color: '#fca5a5', maxWidth: 220 }}>
            {displayError}
          </p>
        </div>
      )}

      {/* ── Label + live / status badge ───────────────────────────────────── */}
      <div
        className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-3 py-2 z-20"
        style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)' }}
      >
        <span
          className={`font-semibold uppercase tracking-widest ${compact ? 'text-xs' : 'text-sm'}`}
          style={{ color: 'rgba(255,255,255,0.85)', fontFamily: "'Orbitron', sans-serif" }}
        >
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          <span
            className="live-dot rounded-full"
            style={{
              width: compact ? 6 : 8,
              height: compact ? 6 : 8,
              background: hasLive ? '#ef4444' : '#374151',
              boxShadow: hasLive ? '0 0 6px #ef4444' : 'none',
            }}
          />
          <span
            className="text-xs"
            style={{
              color: hasLive ? '#ef4444' : '#4b5563',
              fontWeight: 600,
              letterSpacing: '0.1em',
            }}
          >
            {hasLive ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </div>
    </div>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function CornerDecorators() {
  const base = {
    width: 16,
    height: 16,
    borderColor: 'rgba(239,68,68,0.5)',
    position: 'absolute',
    zIndex: 20,
  }
  return (
    <>
      <span style={{ ...base, top: 8, left: 8,  borderTop: '2px solid', borderLeft:  '2px solid' }} />
      <span style={{ ...base, top: 8, right: 8, borderTop: '2px solid', borderRight: '2px solid' }} />
      <span style={{ ...base, bottom: 28, left: 8,  borderBottom: '2px solid', borderLeft:  '2px solid' }} />
      <span style={{ ...base, bottom: 28, right: 8, borderBottom: '2px solid', borderRight: '2px solid' }} />
    </>
  )
}

function CamIcon({ size = 48 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={1.2}>
      <path d="M23 7l-7 5 7 5V7z" />
      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
    </svg>
  )
}
