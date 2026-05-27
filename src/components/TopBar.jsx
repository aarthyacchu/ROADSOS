import React, { useState } from 'react'
import { useApp } from '../AppContext'
import SettingsPanel, { GearButton } from './SettingsPanel'

// ─── Icons ────────────────────────────────────────────────────────────────────
function MuteIcon({ muted }) {
  return muted ? (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="23" y1="9" x2="17" y2="15" />
      <line x1="17" y1="9" x2="23" y2="15" />
    </svg>
  ) : (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    </svg>
  )
}

function MapIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
      <line x1="8" y1="2" x2="8" y2="18" />
      <line x1="16" y1="6" x2="16" y2="22" />
    </svg>
  )
}

function CamIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M23 7l-7 5 7 5V7z" />
      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
    </svg>
  )
}

function PowerIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <line x1="12" y1="2" x2="12" y2="12" />
      <path d="M7.79 6.21a7 7 0 1 0 8.42 0" />
    </svg>
  )
}

// ─── TopBar ───────────────────────────────────────────────────────────────────
/**
 * TopBar — slim drive-mode header.
 *
 * Props (camera settings passthrough from DriveMode → useDualCamera):
 *   backStreamUrl, setBackStreamUrl, appType, setAppType,
 *   connectionStatus, testConnection
 */
export default function TopBar({
  backStreamUrl,
  setBackStreamUrl,
  appType,
  setAppType,
  connectionStatus,
  testConnection,
  backError,
  retryIvcam,
}) {
  const { isMuted, toggleMute, deactivate, monitorMode, setUIMode } = useApp()
  const isMonitoring = monitorMode === 'monitoring'
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <>
      <div
        className="slide-down flex items-center justify-between px-4 h-12 flex-shrink-0 z-50"
        style={{
          background: 'rgba(10,10,10,0.92)',
          backdropFilter: 'blur(16px)',
          borderBottom: '1px solid rgba(255,255,255,0.07)',
        }}
      >
        {/* Left — branding */}
        <div className="flex items-center gap-3">
          <div
            className="flex items-center justify-center w-7 h-7 rounded"
            style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)' }}
          >
            <span style={{ color: '#ef4444', fontSize: 14, fontFamily: "'Orbitron', sans-serif", fontWeight: 900 }}>A</span>
          </div>
          <span
            style={{
              fontFamily: "'Orbitron', sans-serif",
              fontSize: 13,
              letterSpacing: '0.12em',
              color: 'rgba(255,255,255,0.9)',
              fontWeight: 600,
            }}
          >
            ALITA — DRIVE MODE
          </span>
          <div className="flex items-center gap-1.5 ml-2">
            <span className="live-dot w-1.5 h-1.5 rounded-full" style={{ background: '#22c55e', boxShadow: '0 0 4px #22c55e' }} />
            <span className="text-xs" style={{ color: '#22c55e', letterSpacing: '0.1em', fontWeight: 500 }}>ACTIVE</span>
          </div>
        </div>

        {/* Right — controls */}
        <div className="flex items-center gap-2">

          {/* Mode toggle */}
          <button
            id="topbar-mode-toggle"
            onClick={() => setUIMode(isMonitoring ? 'map' : 'monitoring')}
            title={isMonitoring ? 'Switch to Map Mode' : 'Switch to Monitor Mode'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-all duration-200 cursor-pointer border-0"
            style={{
              background: isMonitoring ? 'rgba(59,130,246,0.12)' : 'rgba(6,182,212,0.12)',
              border: `1px solid ${isMonitoring ? 'rgba(59,130,246,0.3)' : 'rgba(6,182,212,0.3)'}`,
              color: isMonitoring ? '#93c5fd' : '#67e8f9',
            }}
          >
            {isMonitoring ? <MapIcon /> : <CamIcon />}
            <span>{isMonitoring ? 'Map' : 'Monitor'}</span>
          </button>

          {/* Gear — camera settings */}
          <GearButton
            onClick={() => setSettingsOpen(o => !o)}
            active={settingsOpen}
          />

          {/* Mute */}
          <button
            id="topbar-mute-btn"
            onClick={toggleMute}
            title={isMuted ? 'Unmute' : 'Mute'}
            className="flex items-center justify-center w-9 h-9 rounded transition-all duration-200 cursor-pointer border-0"
            style={{
              background: isMuted ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)',
              border: `1px solid ${isMuted ? 'rgba(239,68,68,0.3)' : 'rgba(255,255,255,0.1)'}`,
              color: isMuted ? '#f87171' : 'rgba(255,255,255,0.6)',
            }}
          >
            <MuteIcon muted={isMuted} />
          </button>

          {/* Exit drive mode */}
          <button
            id="topbar-exit-btn"
            onClick={deactivate}
            title="Exit Drive Mode"
            className="flex items-center justify-center w-9 h-9 rounded transition-all duration-200 cursor-pointer border-0"
            style={{
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.2)',
              color: 'rgba(239,68,68,0.7)',
            }}
          >
            <PowerIcon />
          </button>
        </div>
      </div>

      {/* Settings panel (portal-like, rendered after the bar) */}
      <SettingsPanel
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        backStreamUrl={backStreamUrl}
        setBackStreamUrl={setBackStreamUrl}
        appType={appType}
        setAppType={setAppType}
        connectionStatus={connectionStatus}
        testConnection={testConnection}
        backError={backError}
        retryIvcam={retryIvcam}
      />
    </>
  )
}
