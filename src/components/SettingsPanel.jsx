import React, { useState, useEffect, useRef } from 'react'
import { BACK_CAM_TYPE } from '../hooks/useDualCamera'

// ─── Icons ────────────────────────────────────────────────────────────────────
function GearIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33
               1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33
               l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4
               h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06
               A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51
               a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9
               a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6"  y1="6" x2="18" y2="18" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function XCircleIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9"  y1="9" x2="15" y2="15" />
    </svg>
  )
}

function LoaderIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"
      style={{ animation: 'spin 1s linear infinite' }}>
      <line x1="12" y1="2"  x2="12" y2="6" />
      <line x1="12" y1="18" x2="12" y2="22" />
      <line x1="4.93" y1="4.93"  x2="7.76" y2="7.76" />
      <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
      <line x1="2" y1="12" x2="6"  y2="12" />
      <line x1="18" y1="12" x2="22" y2="12" />
      <line x1="4.93" y1="19.07" x2="7.76"  y2="16.24" />
      <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
    </svg>
  )
}

// ─── Gear trigger button (used in TopBar) ────────────────────────────────────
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

// ─── URL helpers ──────────────────────────────────────────────────────────────
const TYPE_LABELS = {
  [BACK_CAM_TYPE.IP_WEBCAM]: 'IP Webcam (Android)',
  [BACK_CAM_TYPE.DROIDCAM]:  'DroidCam (Android)',
  [BACK_CAM_TYPE.IVCAM]:     'iVCam / USB (Virtual device)',
}

const TYPE_HINTS = {
  [BACK_CAM_TYPE.IP_WEBCAM]: 'http://[phone-ip]:8080/video',
  [BACK_CAM_TYPE.DROIDCAM]:  'http://[phone-ip]:4747/video',
  [BACK_CAM_TYPE.IVCAM]:     'Detected automatically via browser device list',
}

// ─── Settings Panel ───────────────────────────────────────────────────────────
/**
 * SettingsPanel
 *
 * Props:
 *   isOpen           — boolean
 *   onClose          — () => void
 *   backStreamUrl    — current URL
 *   setBackStreamUrl — (url: string) => void
 *   appType          — BACK_CAM_TYPE value
 *   setAppType       — (type: string) => void
 *   connectionStatus — 'idle'|'testing'|'ok'|'fail'
 *   testConnection   — () => Promise<void>
 */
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
}) {
  const [draftUrl, setDraftUrl] = useState(backStreamUrl)
  const inputRef = useRef(null)

  // Sync draft when panel opens OR when the saved URL changes (e.g. auto-normalised)
  useEffect(() => {
    if (isOpen) {
      setDraftUrl(backStreamUrl)
      setTimeout(() => inputRef.current?.focus(), 80)
    }
  }, [isOpen, backStreamUrl])

  // Update draft when appType changes to a known default
  function handleTypeChange(e) {
    const t = e.target.value
    setAppType(t)
    if (t === BACK_CAM_TYPE.IP_WEBCAM) setDraftUrl('http://192.168.1.100:8080/video')
    if (t === BACK_CAM_TYPE.DROIDCAM)  setDraftUrl('http://192.168.1.100:4747/video')
    // iVCam — no URL needed
  }

  function handleSave() {
    setBackStreamUrl(draftUrl.trim())
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') handleSave()
    if (e.key === 'Escape') onClose()
  }

  const statusConfig = {
    idle:    { color: '#6b7280', label: 'Not tested', icon: null },
    testing: { color: '#f59e0b', label: 'Testing…',   icon: <LoaderIcon /> },
    ok:      { color: '#22c55e', label: 'Connected',  icon: <CheckIcon /> },
    fail:    { color: '#ef4444', label: 'Unreachable', icon: <XCircleIcon /> },
  }
  const status = statusConfig[connectionStatus] || statusConfig.idle
  const isIvcam = appType === BACK_CAM_TYPE.IVCAM

  if (!isOpen) return null

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40"
        style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className="fixed z-50 fade-in"
        style={{
          top: 56,
          right: 12,
          width: 380,
          background: '#111111',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 12,
          boxShadow: '0 24px 48px rgba(0,0,0,0.6)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}
        >
          <div className="flex items-center gap-2">
            <GearIcon size={15} />
            <span style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.9)', letterSpacing: '0.05em' }}>
              Camera Settings
            </span>
          </div>
          <button
            onClick={onClose}
            className="flex items-center justify-center w-6 h-6 rounded cursor-pointer border-0"
            style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.5)' }}
          >
            <CloseIcon />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 flex flex-col gap-4">

          {/* App type */}
          <div className="flex flex-col gap-1.5">
            <label style={{ fontSize: 11, fontWeight: 600, color: '#9ca3af', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              Back Camera App
            </label>
            <select
              id="settings-app-type"
              value={appType}
              onChange={handleTypeChange}
              className="w-full rounded px-3 py-2 text-sm cursor-pointer"
              style={{
                background: '#1a1a1a',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#e5e7eb',
                outline: 'none',
              }}
            >
              {Object.entries(TYPE_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>{lbl}</option>
              ))}
            </select>
          </div>

          {/* URL input — hide for iVCam */}
          {!isIvcam && (
            <div className="flex flex-col gap-1.5">
              <label style={{ fontSize: 11, fontWeight: 600, color: '#9ca3af', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                Back Camera Stream URL
              </label>
              <input
                id="settings-stream-url"
                ref={inputRef}
                type="url"
                value={draftUrl}
                onChange={e => setDraftUrl(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={TYPE_HINTS[appType]}
                spellCheck={false}
                className="w-full rounded px-3 py-2 text-sm font-mono"
                style={{
                  background: '#1a1a1a',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: '#e5e7eb',
                  outline: 'none',
                }}
              />
              <span style={{ fontSize: 11, color: '#4b5563' }}>
                {TYPE_HINTS[appType]}
              </span>
            </div>
          )}

          {/* iVCam info box */}
          {isIvcam && (
            <div className="flex flex-col gap-2">
              <div
                className="rounded-lg px-3 py-2.5 text-xs"
                style={{ background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)', color: '#93c5fd', lineHeight: 1.6 }}
              >
                <strong>iVCam / USB mode:</strong> Alita detects your phone camera
                by scanning video device labels for keywords like &ldquo;ivcam&rdquo;,
                &ldquo;virtual&rdquo;, &ldquo;e2esoft&rdquo;. Connect your phone via
                USB or Wi-Fi, open the iVCam app, then click Retry.
              </div>
              {backError && (
                <div
                  className="rounded-lg px-3 py-2 text-xs"
                  style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5', lineHeight: 1.6 }}
                >
                  {backError}
                </div>
              )}
              <button
                id="settings-ivcam-retry-btn"
                onClick={retryIvcam}
                className="w-full py-2 rounded text-sm font-semibold cursor-pointer border-0 transition-all duration-150"
                style={{
                  background: 'rgba(59,130,246,0.15)',
                  border: '1px solid rgba(59,130,246,0.3)',
                  color: '#93c5fd',
                }}
              >
                ↻ Retry iVCam Detection
              </button>
            </div>
          )}

          {/* Connection status row */}
          {!isIvcam && (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span style={{ color: status.color, display: 'flex', alignItems: 'center' }}>
                  {status.icon}
                </span>
                <span style={{ fontSize: 12, color: status.color, fontWeight: 500 }}>
                  {status.label}
                </span>
              </div>
              <button
                id="settings-test-btn"
                onClick={testConnection}
                disabled={connectionStatus === 'testing'}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold cursor-pointer border-0 transition-all duration-150"
                style={{
                  background: connectionStatus === 'testing' ? 'rgba(255,255,255,0.05)' : 'rgba(59,130,246,0.15)',
                  border: '1px solid rgba(59,130,246,0.3)',
                  color: connectionStatus === 'testing' ? '#6b7280' : '#93c5fd',
                  opacity: connectionStatus === 'testing' ? 0.7 : 1,
                }}
              >
                {connectionStatus === 'testing' ? <LoaderIcon /> : null}
                Test Connection
              </button>
            </div>
          )}

          {/* Save + close */}
          {!isIvcam && (
            <div className="flex gap-2 pt-1">
              <button
                id="settings-save-btn"
                onClick={handleSave}
                className="flex-1 py-2 rounded text-sm font-semibold cursor-pointer border-0 transition-all duration-150"
                style={{
                  background: 'rgba(239,68,68,0.15)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: '#f87171',
                }}
              >
                Save URL
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2 rounded text-sm cursor-pointer border-0"
                style={{
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: '#6b7280',
                }}
              >
                Close
              </button>
            </div>
          )}

          {/* Instructions */}
          <div style={{ fontSize: 11, color: '#374151', lineHeight: 1.7, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12 }}>
            <strong style={{ color: '#4b5563' }}>Setup Guide:</strong>
            <ol style={{ paddingLeft: 16, marginTop: 4 }}>
              <li>Install <em>IP Webcam</em> (Android) or <em>DroidCam</em> on your phone.</li>
              <li>Connect phone and laptop to the same Wi-Fi.</li>
              <li>Start the app — note the IP shown on screen.</li>
              <li>Enter the URL above and press <strong>Save URL</strong>.</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Spin keyframe (inline so no CSS file dependency) */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </>
  )
}
