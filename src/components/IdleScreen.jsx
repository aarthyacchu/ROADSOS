import React, { useEffect, useRef } from 'react'
import { useApp } from '../AppContext'

// Mic icon as inline SVG
function MicIcon({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <line x1="12" y1="17" x2="12" y2="22" />
      <line x1="9"  y1="22" x2="15" y2="22" />
    </svg>
  )
}

// Alita logo wordmark
function AlitaLogo() {
  return (
    <div className="flex flex-col items-center gap-2 mb-12">
      <span
        style={{ fontFamily: "'Orbitron', sans-serif", letterSpacing: '0.25em' }}
        className="text-xs font-semibold uppercase tracking-widest text-red-500"
      >
        Road SOS
      </span>
      <h1
        style={{ fontFamily: "'Orbitron', sans-serif", letterSpacing: '0.1em' }}
        className="text-5xl md:text-7xl font-black text-white"
      >
        ALITA
      </h1>
      <div className="h-px w-32 bg-gradient-to-r from-transparent via-red-500 to-transparent mt-2" />
    </div>
  )
}

export default function IdleScreen() {
  const { activateDriveMode } = useApp()

  // Demo: press Space or click mic to activate (real voice handled elsewhere)
  useEffect(() => {
    function onKey(e) {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault()
        activateDriveMode()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activateDriveMode])

  return (
    <div
      className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden fade-in"
      style={{ background: 'radial-gradient(ellipse at center, #120000 0%, #0a0a0a 70%)' }}
    >
      {/* Ambient grid */}
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(rgba(239,68,68,0.6) 1px, transparent 1px),
            linear-gradient(90deg, rgba(239,68,68,0.6) 1px, transparent 1px)
          `,
          backgroundSize: '60px 60px',
        }}
      />

      {/* Outer glow rings */}
      <div className="absolute pointer-events-none">
        <div
          className="rounded-full border border-red-900/20"
          style={{ width: 480, height: 480, transform: 'translate(-50%,-50%)', position: 'absolute', top: '50%', left: '50%' }}
        />
        <div
          className="rounded-full border border-red-900/10"
          style={{ width: 640, height: 640, transform: 'translate(-50%,-50%)', position: 'absolute', top: '50%', left: '50%' }}
        />
      </div>

      <AlitaLogo />

      {/* Mic button */}
      <button
        id="idle-mic-btn"
        onClick={activateDriveMode}
        title="Click or press Space to activate"
        className="mic-pulse relative z-10 flex items-center justify-center rounded-full cursor-pointer border-0 outline-none"
        style={{
          width: 96,
          height: 96,
          background: 'radial-gradient(circle, #7f1d1d 0%, #450a0a 100%)',
          border: '1px solid rgba(239,68,68,0.3)',
        }}
      >
        <MicIcon className="text-red-400 w-10 h-10" />
      </button>

      {/* Instruction */}
      <p
        className="mt-10 text-center text-sm md:text-base"
        style={{ color: '#6b7280', letterSpacing: '0.05em', fontWeight: 300 }}
      >
        Say{' '}
        <span
          className="font-semibold"
          style={{ color: 'rgba(239,68,68,0.9)' }}
        >
          "Drive mode on"
        </span>{' '}
        to activate Alita
      </p>
      <p className="mt-3 text-xs" style={{ color: '#374151' }}>
        or press <kbd className="px-1.5 py-0.5 rounded text-xs" style={{ background: '#1f2937', color: '#9ca3af', border: '1px solid #374151' }}>Space</kbd>
      </p>

      {/* Bottom status bar */}
      <div className="absolute bottom-6 left-0 right-0 flex items-center justify-center gap-3">
        <span className="live-dot w-2 h-2 rounded-full" style={{ background: '#374151' }} />
        <span className="text-xs" style={{ color: '#374151', letterSpacing: '0.15em' }}>SYSTEM STANDBY</span>
      </div>
    </div>
  )
}
