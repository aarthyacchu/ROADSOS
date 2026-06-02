import React, { useEffect, useRef, useState } from 'react'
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
      className="flex items-center justify-center w-9 h-9 rounded transition-all duration-200 cursor-pointer border-0"
      style={{
        background: active ? 'rgba(251,191,36,0.15)' : 'rgba(255,255,255,0.05)',
        border: `1px solid ${active ? 'rgba(251,191,36,0.4)' : 'rgba(255,255,255,0.1)'}`,
        color: active ? '#fbbf24' : 'rgba(255,255,255,0.6)',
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
      <div className="fixed inset-0 z-40" style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }} onClick={onClose} />

      <div className="fixed z-50 fade-in" style={{ top: 56, right: 12, width: 420, background: '#111111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, boxShadow: '0 24px 48px rgba(0,0,0,0.6)', overflow: 'hidden' }}>
        <div className="px-4 py-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)', color: '#e5e7eb', fontWeight: 600 }}>
          Phone Camera Transport
        </div>

        <div className="p-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label style={{ fontSize: 11, fontWeight: 600, color: '#9ca3af', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              Back Camera Mode
            </label>
            <select
              value={appType}
              onChange={(e) => setAppType(e.target.value)}
              className="w-full rounded px-3 py-2 text-sm cursor-pointer"
              style={{ background: '#1a1a1a', border: '1px solid rgba(255,255,255,0.12)', color: '#e5e7eb', outline: 'none' }}
            >
              <option value={BACK_CAM_TYPE.PHONE_WEBRTC}>Phone Camera via WebRTC (recommended)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label style={{ fontSize: 11, fontWeight: 600, color: '#9ca3af', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              Signaling WebSocket URL
            </label>
            <input
              ref={inputRef}
              type="text"
              value={draftSignalUrl}
              onChange={(e) => setDraftSignalUrl(e.target.value)}
              className="w-full rounded px-3 py-2 text-sm font-mono"
              style={{ background: '#1a1a1a', border: '1px solid rgba(255,255,255,0.12)', color: '#e5e7eb', outline: 'none' }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label style={{ fontSize: 11, fontWeight: 600, color: '#9ca3af', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              Room ID
            </label>
            <input
              type="text"
              value={draftRoom}
              onChange={(e) => setDraftRoom(e.target.value)}
              className="w-full rounded px-3 py-2 text-sm font-mono"
              style={{ background: '#1a1a1a', border: '1px solid rgba(255,255,255,0.12)', color: '#e5e7eb', outline: 'none' }}
            />
          </div>

          <div style={{ fontSize: 12, color: '#93c5fd', lineHeight: 1.6, border: '1px solid rgba(59,130,246,0.25)', borderRadius: 8, padding: 10, background: 'rgba(30,58,138,0.12)' }}>
            Open this exact URL on phone browser:<br />{pairingLink}
          </div>

          {backError && (
            <div style={{ fontSize: 12, color: '#fca5a5', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: 10, background: 'rgba(127,29,29,0.2)' }}>
              {backError}
            </div>
          )}

          <div className="flex items-center justify-between text-xs" style={{ color: '#cbd5e1' }}>
            <span>Connection: {connectionStatus}</span>
            <button
              onClick={testConnection}
              className="px-3 py-1 rounded"
              style={{ background: 'rgba(59,130,246,0.16)', border: '1px solid rgba(59,130,246,0.35)', color: '#93c5fd' }}
            >
              Test
            </button>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => {
                setBackStreamUrl(draftSignalUrl)
                setRoomId?.(draftRoom)
              }}
              className="flex-1 py-2 rounded text-sm font-semibold"
              style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171' }}
            >
              Save + Restart
            </button>
            <button
              onClick={retryIvcam}
              className="px-3 py-2 rounded text-sm"
              style={{ background: 'rgba(59,130,246,0.15)', border: '1px solid rgba(59,130,246,0.3)', color: '#93c5fd' }}
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    </>
  )
}