import React from 'react'

export default function CameraFeed({
  label,
  id,
  compact = false,
  videoRef,
  stream,
  error,
  imgRef,
  streamUrl,
  backError,
  onImgError,
  onImgLoad,
  ivcamVideoRef,
  isIvcam = false,
  backVideoRef,
  backConnected = false,
}) {
  const isFront = !!videoRef
  const isWebRtcBack = !isFront && !!backVideoRef

  const hasLiveFront = !!stream && !error
  const hasLiveBack = isWebRtcBack ? !backError : (isIvcam ? true : (backConnected && !backError))
  const hasLive = isFront ? hasLiveFront : hasLiveBack
  const displayError = isFront ? error : backError

  return (
    <div
      id={id}
      className={`relative flex flex-col overflow-hidden ${compact ? 'rounded-lg' : ''}`}
      style={{
        background: '#09090b',
        border: '1px solid rgba(139,92,246,0.15)',
        flex: 1,
        position: 'relative',
      }}
    >
      {/* Scanline overlay with purple tint */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(139,92,246,0.03) 3px, rgba(139,92,246,0.03) 4px)',
        pointerEvents: 'none',
        zIndex: 2,
      }} />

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
            transform: 'scaleX(-1)',
            display: hasLiveFront ? 'block' : 'none',
            zIndex: 1,
          }}
        />
      )}

      {isWebRtcBack && (
        <video
          ref={backVideoRef}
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

      {!isFront && !isWebRtcBack && !isIvcam && (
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

      {!isFront && !isWebRtcBack && isIvcam && (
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

      {!hasLive && !displayError && (
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          background: 'rgba(9,9,11,0.8)',
          zIndex: 10,
        }}>
          {/* Animated purple spinner */}
          <div style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            border: '2px solid rgba(139,92,246,0.2)',
            borderTop: '2px solid #7c3aed',
            animation: 'spin 1s linear infinite',
          }} />
          <span style={{
            fontSize: 10,
            color: '#475569',
            fontFamily: "'Orbitron',sans-serif",
            letterSpacing: '0.15em',
          }}>
            {label === 'Road' ? 'WAITING FOR CONNECTION' : 'NO SIGNAL'}
          </span>
        </div>
      )}

      <CornerDecorators />

      {displayError && (
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          background: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(4px)',
          zIndex: 10,
          padding: '0 16px',
          textAlign: 'center',
        }}>
          <svg width={32} height={32} viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth={1.5}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p style={{
            fontSize: 12,
            lineHeight: 1.6,
            color: '#fca5a5',
            maxWidth: 220,
          }}>{displayError}</p>
        </div>
      )}

      {/* Bottom label bar */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '6px 10px',
        background: 'linear-gradient(to top, rgba(9,9,11,0.9) 0%, transparent 100%)',
        zIndex: 20,
      }}>
        <span style={{
          fontFamily: "'Orbitron',sans-serif",
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: '0.2em',
          textTransform: 'uppercase',
          color: 'rgba(167,139,250,0.8)',
        }}>{label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: hasLive ? '#ef4444' : '#374151',
            boxShadow: hasLive ? '0 0 8px #ef4444' : 'none',
            animation: hasLive ? 'pulse-dot 1.4s ease infinite' : 'none',
          }} />
          <span style={{
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: '0.15em',
            color: hasLive ? '#ef4444' : '#374151',
            fontFamily: "'Orbitron',sans-serif",
          }}>
            {hasLive ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </div>
    </div>
  )
}

function CornerDecorators() {
  const base = {
    width: 16,
    height: 16,
    borderColor: 'rgba(139,92,246,0.6)',
    position: 'absolute',
    zIndex: 20,
  }
  return (
    <>
      <span style={{ ...base, top: 8, left: 8, borderTop: '2px solid', borderLeft: '2px solid' }} />
      <span style={{ ...base, top: 8, right: 8, borderTop: '2px solid', borderRight: '2px solid' }} />
      <span style={{ ...base, bottom: 28, left: 8, borderBottom: '2px solid', borderLeft: '2px solid' }} />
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