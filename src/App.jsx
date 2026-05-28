import React, { useState, useCallback, useEffect } from 'react'
import { AppContext, UI_STATE, MONITOR_MODE } from './AppContext'
import IdleScreen from './components/IdleScreen'
import DriveMode from './components/DriveMode'
import useVoiceCommands from './hooks/useVoiceCommands.jsx'
import useGPS from './hooks/useGPS.js'
import SmokeTestPanel from './components/SmokeTestPanel.jsx'

// ─── App Root ─────────────────────────────────────────────────────────────────
export default function App() {
  const [uiState,     setUiState]     = useState(UI_STATE.IDLE)
  const [monitorMode, setMonitorMode] = useState(MONITOR_MODE.MONITORING)
  const [isMuted,     setIsMuted]     = useState(false)
  const [mapQuery,    setMapQuery]    = useState('')   // ← Alita's last "find" query
  const [smokeTestOpen, setSmokeTestOpen] = useState(false)
  const gps = useGPS()

  /** Called by voice module or any child to enter drive mode */
  const activateDriveMode = useCallback(() => {
    setUiState(UI_STATE.DRIVE_MODE)
    setMonitorMode(MONITOR_MODE.MONITORING)
  }, [])

  /** Called by any module to deactivate and return to idle */
  const deactivate = useCallback(() => {
    setUiState(UI_STATE.IDLE)
    setMonitorMode(MONITOR_MODE.MONITORING)
    setMapQuery('')
  }, [])

  /**
   * Switch monitor sub-mode.
   * @param {'monitoring'|'map'} mode
   */
  const setUIMode = useCallback((mode) => {
    if (Object.values(MONITOR_MODE).includes(mode)) {
      setMonitorMode(mode)
    }
  }, [])

  const toggleMute = useCallback(() => setIsMuted(m => !m), [])

  // ── Voice commands ──────────────────────────────────────────────────────────
  const { VoiceWidget } = useVoiceCommands({
    onActivate:   activateDriveMode,
    onDeactivate: deactivate,
    onMapSearch:  (query) => {
      setMapQuery(query)
      setUiState(UI_STATE.DRIVE_MODE)
      setMonitorMode(MONITOR_MODE.MAP)
      console.info('[Alita] Map search:', query)
    },
    onShowLocation: () => {
      setMapQuery({ type: 'show_location' })
      setUiState(UI_STATE.DRIVE_MODE)
      setMonitorMode(MONITOR_MODE.MAP)
      console.info('[Alita] Show location')
    },
    onNavigateTo: (query) => {
      setMapQuery(query)
      setUiState(UI_STATE.DRIVE_MODE)
      setMonitorMode(MONITOR_MODE.MAP)
      console.info('[Alita] Navigate to:', query)
    },
    onEmergency: () => {
      console.warn('[Alita] EMERGENCY triggered via voice')
    },
    onGenericCommand: (phrase) => {
      console.info('[Alita] Generic command:', phrase)
    },
  })

  // ── Shift+T smoke test toggle ──────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e) => {
      if (e.shiftKey && e.key === 'T') setSmokeTestOpen(prev => !prev)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const contextValue = {
    uiState,
    monitorMode,
    isMuted,
    mapQuery,
    gps,
    activateDriveMode,
    deactivate,
    setUIMode,
    toggleMute,
  }

  return (
    <AppContext.Provider value={contextValue}>
      <div className="relative w-full h-full overflow-hidden" style={{ background: '#0a0a0a' }}>
        {uiState === UI_STATE.IDLE       && <IdleScreen />}
        {uiState === UI_STATE.DRIVE_MODE && <DriveMode />}

        {/* Floating voice status widget — always on top of all screens */}
        {VoiceWidget}

        {/* Smoke test panel — toggle with Shift+T */}
        {smokeTestOpen && (
          <SmokeTestPanel onClose={() => setSmokeTestOpen(false)} />
        )}
      </div>
    </AppContext.Provider>
  )
}
