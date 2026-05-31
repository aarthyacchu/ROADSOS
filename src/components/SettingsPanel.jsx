import React, { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { BACK_CAM_TYPE } from '../hooks/useDualCamera'

function GearIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

export function GearButton({ onClick, active }) {
  return (
    <button
      id="topbar-settings-btn"
      onClick={onClick}
      title="Camera Settings"
      style={{
        width: 36,
        height: 36,
        borderRadius: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        border: 'none',
        background: active ? 'rgba(139,92,246,0.2)' : 'rgba(139,92,246,0.08)',
        border: active ? '1px solid rgba(139,92,246,0.5)' : '1px solid rgba(139,92,246,0.2)',
        color: active ? '#a78bfa' : '#94a3b8',
        boxShadow: active ? '0 0 12px rgba(139,92,246,0.3)' : 'none',
        transition: 'all 0.2s ease',
      }}
    >
      <GearIcon size={16} />
    </button>
  )
}

export default function SettingsPanel({
  isOpen,
  onClose,
  backStreamUrl,
  setBackStreamUrl,
  appType,
  setAppType,
  connectionStatus,
  testConnection,
  backError,
  retryIvcam,
  roomId,
  setRoomId,
  pairingLink,
}) {
  const [draftSignalUrl, setDraftSignalUrl] = useState(backStreamUrl)
  const [draftRoom, setDraftRoom] = useState(roomId || 'alita-road')
  const inputRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return
    setDraftSignalUrl(backStreamUrl)
    setDraftRoom(roomId || 'alita-road')
    setTimeout(() => inputRef.current?.focus(), 80)
  }, [isOpen, backStreamUrl, roomId])

  if (!isOpen) return null

  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 40,
          background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
        }}
        onClick={onClose}
      />

      <div
        style={{
          position: 'fixed',
          zIndex: 50,
          top: 64,
          right: 16,
          width: 360,
          background: 'rgba(15,10,30,0.95)',
          border: '1px solid rgba(139,92,246,0.25)',
          borderRadius: 16,
          boxShadow: '0 24px 48px rgba(0,0,0,0.8), 0 0 40px rgba(139,92,246,0.15)',
          overflow: 'hidden',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          animation: 'alert-in 0.3s cubic-bezier(.22,1,.36,1)',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '14px 20px',
          borderBottom: '1px solid rgba(139,92,246,0.2)',
          color: '#f1f5f9',
          fontWeight: 700,
          fontSize: 15,
          fontFamily: "'Orbitron',sans-serif",
          letterSpacing: '0.1em',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span>PHONE CAMERA TRANSPORT</span>
          <button
            onClick={onClose}
            style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              border: '1px solid rgba(139,92,246,0.3)',
              background: 'transparent',
              color: '#94a3b8',
              cursor: 'pointer',
              fontSize: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ×
          </button>
        </div>

        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Signaling WebSocket URL */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#94a3b8',
              letterSpacing: '0.15em',
              textTransform: 'uppercase',
              fontFamily: "'Inter',sans-serif",
            }}>
              SIGNALING WEBSOCKET URL
            </label>
            <input
              ref={inputRef}
              type="text"
              value={draftSignalUrl}
              onChange={(e) => setDraftSignalUrl(e.target.value)}
              style={{
                width: '100%',
                borderRadius: 10,
                padding: '10px 14px',
                fontSize: 13,
                fontFamily: "'Courier New', monospace",
                background: 'rgba(139,92,246,0.08)',
                border: '1px solid rgba(139,92,246,0.25)',
                color: '#f1f5f9',
                outline: 'none',
              }}
            />
          </div>

          {/* Pairing Link Info Box */}
          <div style={{
            fontSize: 12,
            color: '#a78bfa',
            lineHeight: 1.6,
            border: '1px solid rgba(139,92,246,0.3)',
            borderRadius: 10,
            padding: 12,
            background: 'rgba(139,92,246,0.08)',
            fontFamily: "'Inter',sans-serif",
          }}>
            <div style={{ fontWeight: 600, marginBottom: 6, color: '#c4b5fd' }}>
              Open this exact URL on phone browser:
            </div>
            
            {/* QR Code */}
            <div style={{ 
              display: 'flex', 
              justifyContent: 'center', 
              margin: '8px 0',
              padding: 6,
              background: 'white',
              borderRadius: 6,
            }}>
              <QRCodeSVG 
                value={pairingLink} 
                size={120}
                level="M"
                includeMargin={false}
              />
            </div>
            
            <div style={{ fontFamily: "'Courier New', monospace", fontSize: 11, wordBreak: 'break-all' }}>
              {pairingLink}
            </div>
          </div>

          {/* Error Message */}
          {backError && (
            <div style={{
              fontSize: 12,
              color: '#fca5a5',
              border: '1px solid rgba(239,68,68,0.3)',
              borderRadius: 10,
              padding: 12,
              background: 'rgba(239,68,68,0.08)',
              fontFamily: "'Inter',sans-serif",
            }}>
              {backError}
            </div>
          )}

          {/* Connection Status */}
          <div style={{
            fontSize: 12,
            color: '#94a3b8',
            fontFamily: "'Inter',sans-serif",
          }}>
            Connection: <span style={{ color: connectionStatus === 'fail' ? '#f87171' : '#a78bfa', fontWeight: 600 }}>{connectionStatus}</span>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button
              onClick={() => {
                setBackStreamUrl(draftSignalUrl)
              }}
              style={{
                flex: 1,
                padding: '12px 0',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                background: 'rgba(239,68,68,0.12)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: '#f87171',
                cursor: 'pointer',
                fontFamily: "'Inter',sans-serif",
                letterSpacing: '0.05em',
              }}
            >
              Save + Restart
            </button>
          </div>
        </div>
      </div>
    </>
  )
}