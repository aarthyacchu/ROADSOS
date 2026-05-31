import React, { useState } from 'react'
import { useApp } from '../AppContext'
import SettingsPanel, { GearButton } from './SettingsPanel'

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

export default function TopBar({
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
  const { isMuted, toggleMute, deactivate, monitorMode, setUIMode } = useApp()
  const isMonitoring = monitorMode === 'monitoring'
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        height: 52,
        flexShrink: 0,
        background: 'rgba(9,9,11,0.95)',
        borderBottom: '1px solid rgba(139,92,246,0.2)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        position: 'relative',
        zIndex: 50,
      }}>
        {/* Left section - branding */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Logo badge */}
          <div style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: 'linear-gradient(135deg, #7c3aed, #a855f7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 16px rgba(139,92,246,0.5)',
            border: '1px solid rgba(168,85,247,0.4)',
            flexShrink: 0,
          }}>
            <span style={{
              color: 'white',
              fontSize: 14,
              fontFamily: "'Orbitron',sans-serif",
              fontWeight: 900,
            }}>A</span>
          </div>

          {/* Title */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span style={{
              fontFamily: "'Orbitron',sans-serif",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.15em',
              color: '#f1f5f9',
            }}>ALITA</span>
            <span style={{
              fontSize: 9,
              letterSpacing: '0.2em',
              color: '#7c3aed',
              textTransform: 'uppercase',
              fontFamily: "'Inter',sans-serif",
            }}>Drive Mode</span>
          </div>

          {/* Active pill */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '3px 10px',
            borderRadius: 20,
            background: 'rgba(34,197,94,0.1)',
            border: '1px solid rgba(34,197,94,0.3)',
            marginLeft: 4,
          }}>
            <div style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: '#22c55e',
              boxShadow: '0 0 6px #22c55e',
              animation: 'pulse-dot 1.4s ease infinite',
            }} />
            <span style={{
              fontSize: 9,
              fontWeight: 600,
              color: '#22c55e',
              letterSpacing: '0.12em',
              fontFamily: "'Orbitron',sans-serif",
            }}>ACTIVE</span>
          </div>
        </div>

        {/* Right section - icon buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {/* Map/Monitor toggle */}
          <button
            id="topbar-mode-toggle"
            onClick={() => setUIMode(isMonitoring ? 'map' : 'monitoring')}
            title={isMonitoring ? 'Switch to Map Mode' : 'Switch to Monitor Mode'}
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              border: 'none',
              background: isMonitoring ? 'rgba(139,92,246,0.2)' : 'rgba(139,92,246,0.08)',
              border: isMonitoring ? '1px solid rgba(139,92,246,0.5)' : '1px solid rgba(139,92,246,0.2)',
              color: isMonitoring ? '#a78bfa' : '#94a3b8',
              boxShadow: isMonitoring ? '0 0 12px rgba(139,92,246,0.3)' : 'none',
              transition: 'all 0.2s ease',
            }}
          >
            {isMonitoring ? <MapIcon /> : <CamIcon />}
          </button>

          {/* Settings gear */}
          <GearButton onClick={() => setSettingsOpen((o) => !o)} active={settingsOpen} />

          {/* Mute button */}
          <button
            id="topbar-mute-btn"
            onClick={toggleMute}
            title={isMuted ? 'Unmute' : 'Mute'}
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              border: 'none',
              background: 'rgba(139,92,246,0.08)',
              border: '1px solid rgba(139,92,246,0.2)',
              color: isMuted ? '#f87171' : '#94a3b8',
              transition: 'all 0.2s ease',
            }}
          >
            <MuteIcon muted={isMuted} />
          </button>

          {/* Power/exit button */}
          <button
            id="topbar-exit-btn"
            onClick={deactivate}
            title="Exit Drive Mode"
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              border: 'none',
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.2)',
              color: '#f87171',
              transition: 'all 0.2s ease',
            }}
          >
            <PowerIcon />
          </button>
        </div>
      </div>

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
        roomId={roomId}
        setRoomId={setRoomId}
        pairingLink={pairingLink}
      />
    </>
  )
}