/**
 * useGPS.js — shared geolocation hook
 *
 * Centralises GPS access for the entire app.
 *  - Calls getCurrentPosition on mount
 *  - Watches position via watchPosition
 *  - Caches coords in a ref (coordsRef) for sync reads in closures
 *  - Refreshes every 30 seconds
 *  - Exposes { coords, coordsRef, granted, refresh, error }
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const REFRESH_INTERVAL_MS = 60_000 // 60 seconds

// GPS options — use cached/network GPS for instant results
const GPS_OPTS = {
  enableHighAccuracy: false,   // false = uses network/cached GPS, returns in <1s
  timeout: 5000,               // was 15000 — stops the timeout spam
  maximumAge: 120000,          // accept 2-minute-old cached position instantly
}

export default function useGPS() {
  const [coords, setCoords]   = useState(null)  // { lat, lon, accuracy }
  const [granted, setGranted] = useState(null)   // null = pending, true/false
  const [error, setError]     = useState(null)   // 'denied' | 'unavailable' | 'timeout' | null
  const coordsRef  = useRef(null)
  const watchIdRef = useRef(null)
  const hasSuccessRef = useRef(false) // Track if we ever got a successful position

  const updatePosition = useCallback((pos) => {
    const loc = {
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
    }
    coordsRef.current = loc
    setCoords(loc)
    setGranted(true)
    setError(null) // Clear any previous errors
    hasSuccessRef.current = true
    console.info('[useGPS] Position updated:', loc.lat, loc.lon, 'accuracy:', loc.accuracy)
  }, [])

  const handleError = useCallback((err) => {
    // Error code 3 = TIMEOUT — suppress if we already have coords
    if (err.code === 3 && coordsRef.current) {
      console.debug('[useGPS] Ignoring timeout — using cached position')
      return   // ← do NOT call setGranted(false), keep using cached coords
    }
    
    console.warn('[useGPS] GPS error:', err.code, err.message)
    
    // If we already have a position, don't show errors for subsequent failures
    if (hasSuccessRef.current && coordsRef.current) {
      console.info('[useGPS] Ignoring error, using cached position')
      return
    }
    
    // Map error codes to user-friendly error types
    switch (err.code) {
      case 1: // PERMISSION_DENIED
        setGranted(false)
        setError('denied')
        break
      case 2: // POSITION_UNAVAILABLE
        setError('unavailable')
        // Don't set granted=false, permission might still be granted
        break
      case 3: // TIMEOUT
        setError('timeout')
        // Don't set granted=false, permission might still be granted
        break
      default:
        setError('unavailable')
    }
  }, [])

  const refresh = useCallback(() => {
    if (!navigator.geolocation) return
    
    navigator.geolocation.getCurrentPosition(updatePosition, handleError, GPS_OPTS)
  }, [updatePosition, handleError])

  useEffect(() => {
    if (!navigator.geolocation) {
      setGranted(false)
      setError('denied')
      return
    }

    // Initial position request with cached GPS
    navigator.geolocation.getCurrentPosition(updatePosition, handleError, GPS_OPTS)

    // Watch position with cached GPS
    watchIdRef.current = navigator.geolocation.watchPosition(updatePosition, handleError, GPS_OPTS)

    // Periodic refresh
    const interval = setInterval(refresh, REFRESH_INTERVAL_MS)

    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current)
      }
      clearInterval(interval)
    }
  }, [updatePosition, handleError, refresh])

  return { coords, coordsRef, granted, error, refresh }
}
