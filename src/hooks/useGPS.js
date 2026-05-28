/**
 * useGPS.js — shared geolocation hook
 *
 * Centralises GPS access for the entire app.
 *  - Calls getCurrentPosition on mount
 *  - Watches position via watchPosition
 *  - Caches coords in a ref (coordsRef) for sync reads in closures
 *  - Refreshes every 30 seconds
 *  - Exposes { coords, coordsRef, granted, refresh }
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const REFRESH_INTERVAL_MS = 30_000 // 30 seconds

export default function useGPS() {
  const [coords, setCoords]   = useState(null)  // { lat, lon, accuracy }
  const [granted, setGranted] = useState(null)   // null = pending, true/false
  const coordsRef  = useRef(null)
  const watchIdRef = useRef(null)

  const updatePosition = useCallback((pos) => {
    const loc = {
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
    }
    coordsRef.current = loc
    setCoords(loc)
    setGranted(true)
  }, [])

  const handleError = useCallback(() => {
    setGranted(false)
  }, [])

  const refresh = useCallback(() => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(updatePosition, handleError, {
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 0,
    })
  }, [updatePosition, handleError])

  useEffect(() => {
    if (!navigator.geolocation) {
      setGranted(false)
      return
    }

    const opts = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 20_000 }

    // Initial position
    navigator.geolocation.getCurrentPosition(updatePosition, handleError, opts)

    // Continuous watch
    watchIdRef.current = navigator.geolocation.watchPosition(updatePosition, handleError, opts)

    // Periodic refresh (ensures coords stay fresh even if watchPosition is slow)
    const interval = setInterval(refresh, REFRESH_INTERVAL_MS)

    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current)
      }
      clearInterval(interval)
    }
  }, [updatePosition, handleError, refresh])

  return { coords, coordsRef, granted, refresh }
}
