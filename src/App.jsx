import React, { useState, useCallback } from 'react'
import { AppContext, UI_STATE, MONITOR_MODE } from './AppContext'
import IdleScreen from './components/IdleScreen'
import DriveMode from './components/DriveMode'
import useVoiceCommands from './hooks/useVoiceCommands.jsx'

// ─── App Root ─────────────────────────────────────────────────────────────────
export default function App() {
  const [uiState,     setUiState]     = useState(UI_STATE.IDLE)
  const [monitorMode, setMonitorMode] = useState(MONITOR_MODE.MONITORING)
  const [isMuted,     setIsMuted]     = useState(false)
  const [mapQuery,    setMapQuery]    = useState('')   // ← Alita's last "find" query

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
      // Auto-activate drive mode (if not already) and switch to map
      setMapQuery(query)
      setUiState(UI_STATE.DRIVE_MODE)
      setMonitorMode(MONITOR_MODE.MAP)
      console.info('[Alita] Map search:', query)
    },
    onEmergency:      () => {
      console.warn('[Alita] EMERGENCY triggered via voice')
      // TODO: integrate with emergency module
    },
    onGenericCommand: (phrase) => {
      console.info('[Alita] Generic command:', phrase)
      // TODO: forward to NLU / assistant module
    },
  })

  const contextValue = {
    uiState,
    monitorMode,
    isMuted,
    mapQuery,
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
      </div>
    </AppContext.Provider>
  )
}
