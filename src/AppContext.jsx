/**
 * AppContext.jsx
 *
 * Centralises all shared app state: context object, constants,
 * and the useApp() hook. Kept separate from App.jsx so that
 * Vite's React Fast Refresh works correctly (each file must only
 * export React components OR non-component values, not both).
 */
import { createContext, useContext } from 'react'

// ─── Context ─────────────────────────────────────────────────────────────────
export const AppContext = createContext(null)

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside <App>')
  return ctx
}

// ─── UI State Constants ───────────────────────────────────────────────────────
export const UI_STATE = {
  IDLE:       'IDLE',
  DRIVE_MODE: 'DRIVE_MODE',
}

export const MONITOR_MODE = {
  MONITORING: 'monitoring',
  MAP:        'map',
}
