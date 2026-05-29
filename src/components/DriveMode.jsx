import React, { useState, useEffect, useRef, useCallback } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useApp, MONITOR_MODE } from '../AppContext'
import { BACK_CAM_TYPE } from '../hooks/useDualCamera'
import useDualCamera from '../hooks/useDualCamera'
import TopBar from './TopBar'
import CameraFeed from './CameraFeed'
import DriverMonitor from '../modules/DriverMonitor'
import RoadMonitor from '../modules/RoadMonitor'

// ─── Fix Leaflet default marker icons broken by bundlers ──────────────────────
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

// ─── Haversine distance ───────────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function fmtDist(m) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`
}

// ─── POI tag map (Nominatim structured search + Overpass fallback) ─────────────
// Each entry maps a natural-language phrase → OSM tags.
// Nominatim supports ?amenity=X&bounded=1 directly — much faster than Overpass.
// Longest match wins (sorted at runtime).
const POI_TYPES = {
  // ── Food & Drink ──────────────────────────────────────────────────────────
  'coffee shop':    [['amenity','cafe'],['shop','coffee']],
  'coffee':         [['amenity','cafe'],['shop','coffee']],
  'cafe':           [['amenity','cafe']],
  'café':           [['amenity','cafe']],
  'restaurant':     [['amenity','restaurant']],
  'fast food':      [['amenity','fast_food']],
  'food court':     [['amenity','food_court']],
  'bakery':         [['shop','bakery']],
  'pizza':          [['amenity','fast_food'],['amenity','restaurant']],
  'bar':            [['amenity','bar'],['amenity','pub']],
  'pub':            [['amenity','pub']],
  'tea':            [['amenity','cafe']],
  'juice':          [['amenity','juice_bar'],['shop','beverages']],
  'ice cream':      [['amenity','ice_cream']],

  // ── Fuel & Transport ──────────────────────────────────────────────────────
  'petrol station': [['amenity','fuel']],
  'petrol pump':    [['amenity','fuel']],
  'gas station':    [['amenity','fuel']],
  'fuel station':   [['amenity','fuel']],
  'fuel':           [['amenity','fuel']],
  'ev charging':    [['amenity','charging_station']],
  'charging station':[['amenity','charging_station']],
  'parking':        [['amenity','parking']],
  'bus stop':       [['highway','bus_stop']],
  'taxi':           [['amenity','taxi']],

  // ── Health ────────────────────────────────────────────────────────────────
  'hospital':       [['amenity','hospital']],
  'clinic':         [['amenity','clinic'],['amenity','doctors']],
  'doctor':         [['amenity','doctors'],['amenity','clinic']],
  'pharmacy':       [['amenity','pharmacy']],
  'chemist':        [['amenity','pharmacy'],['shop','chemist']],
  'dentist':        [['amenity','dentist']],
  'veterinary':     [['amenity','veterinary']],

  // ── Finance ───────────────────────────────────────────────────────────────
  'atm':            [['amenity','atm']],
  'bank':           [['amenity','bank']],

  // ── Shopping ──────────────────────────────────────────────────────────────
  'supermarket':    [['shop','supermarket']],
  'grocery':        [['shop','supermarket'],['shop','grocery'],['shop','convenience']],
  'convenience store':[['shop','convenience']],
  'mall':           [['shop','mall']],
  'market':         [['amenity','marketplace']],

  // ── Accommodation ─────────────────────────────────────────────────────────
  'hotel':          [['tourism','hotel']],
  'motel':          [['tourism','motel']],
  'hostel':         [['tourism','hostel']],

  // ── Public Services ───────────────────────────────────────────────────────
  'post office':    [['amenity','post_office']],
  'police station': [['amenity','police']],
  'police':         [['amenity','police']],
  'fire station':   [['amenity','fire_station']],
  'toilet':         [['amenity','toilets']],
  'restroom':       [['amenity','toilets']],

  // ── Recreation ────────────────────────────────────────────────────────────
  'park':           [['leisure','park']],
  'gym':            [['leisure','fitness_centre']],
  'fitness center': [['leisure','fitness_centre']],
  'cinema':         [['amenity','cinema']],
  'movie theater':  [['amenity','cinema']],
  'library':        [['amenity','library']],
  'playground':     [['leisure','playground']],
  'swimming pool':  [['leisure','swimming_pool']],

  // ── Education ─────────────────────────────────────────────────────────────
  'school':         [['amenity','school']],
  'college':        [['amenity','college']],
  'university':     [['amenity','university']],

  // ── Religion ─────────────────────────────────────────────────────────────
  'mosque':         [['amenity','place_of_worship'],['religion','muslim']],
  'temple':         [['amenity','place_of_worship']],
  'church':         [['amenity','place_of_worship'],['religion','christian']],

  // ── Puncture / Tyre ──────────────────────────────────────────────────────
  'puncture shop':  [['shop','tyres'],['amenity','bicycle_repair_station']],
  'tyre shop':      [['shop','tyres']],
  'tire shop':      [['shop','tyres']],
  'puncture':       [['shop','tyres'],['amenity','bicycle_repair_station']],
}

// Extract POI type + OSM tags from a natural language query.
// Returns { label, tags } or null if no known POI type found.
function extractPOI(rawQuery) {
  const q = rawQuery.toLowerCase()
  // Sort longest-key-first so "coffee shop" beats "coffee"
  const entries = Object.entries(POI_TYPES).sort((a, b) => b[0].length - a[0].length)
  for (const [label, tags] of entries) {
    if (q.includes(label)) return { label, tags }
  }
  return null
}

// Build an Overpass QL query that searches within `radiusM` metres of lat/lon.
function buildOverpassQuery(tags, lat, lon, radiusM) {
  const filters = tags.map(([k, v]) =>
    `  node["${k}"="${v}"](around:${radiusM},${lat},${lon});\n` +
    `  way["${k}"="${v}"](around:${radiusM},${lat},${lon});`
  ).join('\n')
  return `[out:json][timeout:25];\n(\n${filters}\n);\nout center;`
}

// ─── Alert type → visual config ──────────────────────────────────────────────
const ALERT_CONFIG = {
  drowsy:     { icon: '😴', color: '#f59e0b', border: 'rgba(245,158,11,0.45)', bg: 'rgba(245,158,11,0.1)',  label: 'DROWSY'      },
  distracted: { icon: '👀', color: '#ef4444', border: 'rgba(239,68,68,0.45)',  bg: 'rgba(239,68,68,0.1)',  label: 'DISTRACTED'  },
  headDown:   { icon: '⬇️', color: '#ef4444', border: 'rgba(239,68,68,0.45)',  bg: 'rgba(239,68,68,0.1)',  label: 'HEAD DOWN'   },
  missing:    { icon: '🚨', color: '#a855f7', border: 'rgba(168,85,247,0.45)', bg: 'rgba(168,85,247,0.1)', label: 'NO FACE'     },
  pedestrian: { icon: '🚶', color: '#f59e0b', border: 'rgba(245,158,11,0.45)', bg: 'rgba(245,158,11,0.1)', label: 'PEDESTRIAN'  },
  vehicle:    { icon: '🚗', color: '#ef4444', border: 'rgba(239,68,68,0.45)',  bg: 'rgba(239,68,68,0.1)',  label: 'VEHICLE'     },
  collision:  { icon: '💥', color: '#dc2626', border: 'rgba(220,38,38,0.65)',  bg: 'rgba(220,38,38,0.18)', label: 'COLLISION!'  },
}

// ─── DriveMode ────────────────────────────────────────────────────────────────
export default function DriveMode() {
  const { monitorMode, mapQuery, gps } = useApp()
  const isMap = monitorMode === MONITOR_MODE.MAP

  const cam     = useDualCamera()
  const isIvcam = cam.appType === BACK_CAM_TYPE.IVCAM

  const frontProps = { videoRef: cam.frontVideoRef, stream: cam.frontStream, error: cam.error }
  const backProps  = {
    imgRef: cam.backImgRef, streamUrl: cam.backStreamUrl,
    backError: cam.backError, onImgError: cam.handleBackImgError,
    onImgLoad: cam.handleBackImgLoad, ivcamVideoRef: cam.ivcamVideoRef, isIvcam,
  }

  // ── Unified alert state (DriverMonitor + RoadMonitor) ────────────────────
  const [activeAlert, setActiveAlert] = useState(null)   // { type, message }
  const alertTimerRef = useRef(null)

  // Overlay canvas ref for RoadMonitor bounding boxes
  const overlayCanvasRef = useRef(null)
  const roadMonitorStartedRef = useRef(false)

  const handleAlert = useCallback((type, message) => {
    setActiveAlert({ type, message })
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current)
    // Critical alerts (collision) stay longer
    const duration = type === 'collision' ? 8000 : 5000
    alertTimerRef.current = setTimeout(() => setActiveAlert(null), duration)
  }, [])

  const dismissAlert = useCallback(() => {
    setActiveAlert(null)
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current)
  }, [])

  // ── Start DriverMonitor when front stream is ready ───────────────────────
  useEffect(() => {
    const videoEl = document.getElementById('front-video')
    if (!cam.frontStream || !videoEl) return

    DriverMonitor.start(videoEl, handleAlert)

    return () => {
      DriverMonitor.stop()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.frontStream])

  // ── Start RoadMonitor when the overlay canvas + back canvas are ready ────
  // We use a ref callback on the overlay canvas to know when it mounts,
  // then start RoadMonitor once both canvases are available.
  const overlayRefCallback = useCallback((node) => {
    overlayCanvasRef.current = node
    if (node && cam.getBackCanvas && !roadMonitorStartedRef.current) {
      roadMonitorStartedRef.current = true
      RoadMonitor.start(cam.getBackCanvas, node, handleAlert)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.getBackCanvas, handleAlert])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      RoadMonitor.stop()
      roadMonitorStartedRef.current = false
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current)
    }
  }, [])

  return (
    <div className="flex flex-col w-full h-full fade-in" style={{ background: '#0a0a0a' }}>
      <TopBar
        backStreamUrl={cam.backStreamUrl} setBackStreamUrl={cam.setBackStreamUrl}
        appType={cam.appType} setAppType={cam.setAppType}
        connectionStatus={cam.connectionStatus} testConnection={cam.testConnection}
        backError={cam.backError} retryIvcam={cam.retryIvcam}
      />

      {/* ── Camera row ────────────────────────────────────────────────────── */}
      <div
        className="flex gap-px flex-shrink-0"
        style={{ background: '#050505', flex: isMap ? 'none' : 1, height: isMap ? '28%' : undefined, minHeight: 0 }}
      >
        <CameraFeed id="cam-driver" label="Driver" compact={isMap} {...frontProps} />

        {/* Back cam wrapper — needs position:relative for overlay canvas
             AND display:flex so CameraFeed's flex:1 stretches it to fill */}
        <div style={{ flex: 1, position: 'relative', minWidth: 0, overflow: 'hidden', display: 'flex' }}>
          <CameraFeed id="cam-road" label="Road" compact={isMap} {...backProps} />

          {/* ── Overlay canvas for RoadMonitor bounding boxes ─────────────── */}
          <canvas
            ref={overlayRefCallback}
            style={{
              position: 'absolute',
              top: 0, left: 0,
              width: '100%', height: '100%',
              pointerEvents: 'none',
              zIndex: 10,
            }}
            aria-hidden="true"
          />
        </div>
      </div>

      {isMap && <div className="h-px w-full flex-shrink-0" style={{ background: 'rgba(239,68,68,0.25)' }} />}

      {isMap && (
        <div id="map-container" className="flex-1 relative" style={{ background: '#0d1117', minHeight: 0 }}>
          <LeafletMapPanel query={mapQuery} gps={gps} />
        </div>
      )}

      {/* Hidden canvas for frame snapshots (managed by useDualCamera) */}
      <canvas ref={cam.backCanvasRef} style={{ display: 'none', position: 'absolute', pointerEvents: 'none' }} aria-hidden="true" />

      {/* ── Alert banner — covers both DriverMonitor + RoadMonitor ────────── */}
      {activeAlert && (() => {
        const cfg = ALERT_CONFIG[activeAlert.type] ?? ALERT_CONFIG.distracted
        return (
          <div
            id="driver-alert-banner"
            role="alert"
            aria-live="assertive"
            style={{
              position: 'absolute',
              top: 64,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 18px',
              borderRadius: 12,
              background: cfg.bg,
              border: `1px solid ${cfg.border}`,
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              boxShadow: `0 4px 32px ${cfg.border}`,
              animation: 'driver-alert-in 0.3s cubic-bezier(.22,1,.36,1)',
              maxWidth: '90vw',
              whiteSpace: 'nowrap',
            }}
          >
            <style>{`
              @keyframes driver-alert-in {
                from { opacity: 0; transform: translateX(-50%) translateY(-10px); }
                to   { opacity: 1; transform: translateX(-50%) translateY(0);    }
              }
            `}</style>

            <span style={{ fontSize: 20, lineHeight: 1, flexShrink: 0 }}>{cfg.icon}</span>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span style={{
                fontFamily: "'Orbitron', sans-serif",
                fontSize: 8,
                letterSpacing: '0.18em',
                color: cfg.color,
                textTransform: 'uppercase',
                fontWeight: 700,
              }}>{cfg.label}</span>
              <span style={{
                fontFamily: "'Inter', sans-serif",
                fontSize: 13,
                fontWeight: 600,
                color: '#f1f5f9',
              }}>{activeAlert.message}</span>
            </div>

            <button
              onClick={dismissAlert}
              aria-label="Dismiss alert"
              style={{
                marginLeft: 8,
                width: 22, height: 22,
                borderRadius: '50%',
                border: `1px solid ${cfg.border}`,
                background: 'transparent',
                color: cfg.color,
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, fontSize: 14, lineHeight: 1,
              }}
            >×</button>
          </div>
        )
      })()}
    </div>
  )
}

// ─── LeafletMapPanel ──────────────────────────────────────────────────────────
function LeafletMapPanel({ query, gps }) {
  const mapDivRef        = useRef(null)
  const mapRef           = useRef(null)
  const resultMarkersRef = useRef([])
  const userDotRef       = useRef(null)
  const userRingRef      = useRef(null)
  const pendingQueryRef  = useRef(null)
  const userLocRef       = useRef(null)

  // GPS from shared hook (via context → prop) — replaces internal geolocation
  const userLocation = gps?.coords ?? null
  const locGranted   = gps?.granted ?? null

  // Sync GPS coords to local ref (stable reference for closures in geocode callbacks)
  useEffect(() => {
    if (gps?.coords) userLocRef.current = gps.coords
  }, [gps?.coords])

  const [mapReady,     setMapReady]     = useState(false)
  const [phase,        setPhase]        = useState('idle')
  const [activeQuery,  setActiveQuery]  = useState('')
  const [errorMsg,     setErrorMsg]     = useState('')
  const [manualInput,  setManualInput]  = useState('')

  // ── "You are here" dot ────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || !userLocation) return
    const { lat, lon, accuracy } = userLocation
    const latlng = [lat, lon]
    if (userDotRef.current)  { userDotRef.current.remove();  userDotRef.current  = null }
    if (userRingRef.current) { userRingRef.current.remove(); userRingRef.current = null }
    if (accuracy < 8000) {
      userRingRef.current = L.circle(latlng, {
        radius: accuracy, color: '#3b82f6', fillColor: '#3b82f6',
        fillOpacity: 0.06, weight: 1, opacity: 0.35,
      }).addTo(map)
    }
    const dotIcon = L.divIcon({
      className: '',
      html: `<div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;width:22px;height:22px;border-radius:50%;background:rgba(59,130,246,0.22);animation:you-pulse 2.2s ease-out infinite;"></div>
        <div style="width:13px;height:13px;border-radius:50%;background:#3b82f6;border:2.5px solid #fff;box-shadow:0 0 10px rgba(59,130,246,0.9);position:relative;z-index:1;"></div>
      </div>`,
      iconSize: [22, 22], iconAnchor: [11, 11],
    })
    userDotRef.current = L.marker(latlng, { icon: dotIcon, zIndexOffset: 1000 })
      .addTo(map)
      .bindTooltip('📍 You are here', { permanent: false, className: 'alita-tooltip', offset: [0, -14] })
  }, [userLocation, mapReady])

  // ── Smart geocode: fast Nominatim structured search for POI, text search for places ──
  const geocode = useCallback((searchQuery, signal) => {
    const map = mapRef.current
    if (!searchQuery || !map) return

    setActiveQuery(searchQuery)
    setPhase('locating')
    setErrorMsg('')

    resultMarkersRef.current.forEach(m => m.remove())
    resultMarkersRef.current = []

    const loc      = userLocRef.current
    const isNearby = /\b(nearest|nearby|near|closest|around|close to me|near me)\b/i.test(searchQuery)
    const poi      = isNearby ? extractPOI(searchQuery) : null

    if (poi && loc) {
      // Fast path: Nominatim structured search (300–800ms)
      searchWithNominatimPOI(poi, loc, searchQuery, signal, map)
    } else {
      // Named place / address geocoding
      searchWithNominatim(searchQuery, loc, isNearby, signal, map)
    }
  }, [])

  /**
   * Fast POI search using Nominatim's structured parameters.
   * Nominatim supports ?amenity=cafe&bounded=1 directly — no Overpass needed.
   * Runs all tag variants in parallel; escalates radius 5km→15km→50km.
   * Falls back to Overpass only if Nominatim returns nothing at 50km.
   */
  async function searchWithNominatimPOI(poi, loc, rawQuery, signal, map) {
    const degRadii = [0.045, 0.14, 0.45]   // ~5km, ~15km, ~50km

    for (const deg of degRadii) {
      if (signal.aborted) return

      const vb = `${loc.lon - deg},${loc.lat + deg},${loc.lon + deg},${loc.lat - deg}`
      const base = `format=json&limit=10&lat=${loc.lat}&lon=${loc.lon}&viewbox=${vb}&bounded=1&addressdetails=1&namedetails=1`

      // Run all tag variants in parallel
      const fetches = poi.tags.map(([key, val]) => {
        const url = `https://nominatim.openstreetmap.org/search?${key}=${encodeURIComponent(val)}&${base}`
        // Per-request 4-second timeout so a slow response doesn't block everything
        const timeoutSignal = AbortSignal.timeout ? AbortSignal.timeout(4000) : signal
        const combined = signal.aborted ? signal : timeoutSignal
        return fetch(url, { signal: combined, headers: { 'Accept-Language': 'en' } })
          .then(r => r.json())
          .catch(() => [])   // swallow individual failures; others may succeed
      })

      const arrays = await Promise.all(fetches)
      if (signal.aborted) return

      // Deduplicate by lat+lon, compute real distance, sort nearest-first
      const seen = new Set()
      const results = arrays.flat()
        .filter(p => p && p.lat && p.lon)   // guard against malformed entries
        .map(p => {
          const plat = parseFloat(p.lat), plon = parseFloat(p.lon)
          if (isNaN(plat) || isNaN(plon)) return null
          const key  = `${plat.toFixed(5)},${plon.toFixed(5)}`
          if (seen.has(key)) return null
          seen.add(key)
          const dn = p.display_name || ''
          return {
            name:     p.namedetails?.name || (dn ? dn.split(',')[0] : poi.label),
            fullName: dn,
            lat: plat, lon: plon,
            dist: haversine(loc.lat, loc.lon, plat, plon),
          }
        })
        .filter(Boolean)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 5)


      if (results.length > 0) {
        placeResultMarkers(results, loc, map, true)
        setPhase('found')
        return
      }
    }

    // Nothing from Nominatim → try Overpass as absolute last resort
    if (!signal.aborted) searchWithOverpass(poi, loc, rawQuery, signal, map)
  }

  // ── Overpass (last-resort fallback only) ─────────────────────────────────
  function searchWithOverpass(poi, loc, rawQuery, signal, map) {
    const radii = [5000, 20000]   // just 2 tries since we already tried Nominatim

    const tryRadius = (idx) => {
      if (signal.aborted || idx >= radii.length) {
        setPhase('error')
        setErrorMsg(`No ${poi.label} found nearby — try a larger area`)
        return
      }

      const radius = radii[idx]
      const overpassQuery = buildOverpassQuery(poi.tags, loc.lat, loc.lon, radius)

      fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: overpassQuery,
        signal,
        headers: { 'Content-Type': 'text/plain' },
      })
        .then(r => r.json())
        .then(data => {
          if (signal.aborted) return
          const elements = data?.elements ?? []

          if (elements.length === 0) {
            // Nothing in this radius → try the next one
            tryRadius(idx + 1)
            return
          }

          // Compute distance from user for each element
          const results = elements
            .map(el => {
              const elat = el.type === 'node' ? el.lat : el.center?.lat
              const elon = el.type === 'node' ? el.lon : el.center?.lon
              if (!elat || !elon) return null
              const dist = haversine(loc.lat, loc.lon, elat, elon)
              return { name: el.tags?.name || poi.label, lat: elat, lon: elon, dist, tags: el.tags }
            })
            .filter(Boolean)
            .sort((a, b) => a.dist - b.dist)   // nearest first
            .slice(0, 5)

          if (results.length === 0) { tryRadius(idx + 1); return }

          placeResultMarkers(results, loc, map, true)
          setPhase('found')
        })
        .catch(err => {
          if (err.name === 'AbortError') return
          // Overpass failed → fall back to Nominatim
          searchWithNominatim(rawQuery, loc, true, signal, map)
        })
    }

    tryRadius(0)
  }

  // ── Nominatim search (named places / addresses) ───────────────────────────
  function searchWithNominatim(searchQuery, loc, isNearby, signal, map) {
    const limit = isNearby ? 5 : 3
    let url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&format=json&limit=${limit}&addressdetails=1`

    // ALWAYS anchor searches to user GPS with viewbox + bounded
    if (loc) {
      const d = 0.5
      url += `&lat=${loc.lat}&lon=${loc.lon}&viewbox=${loc.lon - d},${loc.lat + d},${loc.lon + d},${loc.lat - d}&bounded=1`
    }

    fetch(url, { signal, headers: { 'Accept-Language': 'en' } })
      .then(r => r.json())
      .then(data => {
        if (signal.aborted) return

        // If bounded search empty, retry without viewbox
        if ((!data || data.length === 0) && isNearby && loc) {
          const fallback = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&format=json&limit=${limit}&addressdetails=1&lat=${loc.lat}&lon=${loc.lon}`
          return fetch(fallback, { signal, headers: { 'Accept-Language': 'en' } }).then(r => r.json())
        }
        return data
      })
      .then(data => {
        if (!data || signal.aborted) return
        if (data.length === 0) {
          setPhase('error')
          setErrorMsg(`Could not find "${searchQuery}"`)
          return
        }

        const results = data.map(p => ({
          name: p.display_name.split(',')[0],
          fullName: p.display_name,
          lat: parseFloat(p.lat),
          lon: parseFloat(p.lon),
          dist: loc ? haversine(loc.lat, loc.lon, parseFloat(p.lat), parseFloat(p.lon)) : null,
        }))
        .sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity))

        placeResultMarkers(results, loc, mapRef.current, data.length > 1)
        setPhase('found')
      })
      .catch(err => {
        if (err.name === 'AbortError') return
        setPhase('error')
        setErrorMsg('Network error — check your connection')
      })
  }

  // ── Place markers on the map ──────────────────────────────────────────────
  function placeResultMarkers(results, loc, map, numbered) {
    if (!map) return
    const bounds = []

    results.forEach((place, idx) => {
      const latlng  = [place.lat, place.lon]
      bounds.push(latlng)
      const isFirst = idx === 0

      const pinIcon = L.divIcon({
        className: '',
        html: numbered && results.length > 1
          ? `<div style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
              <div style="position:absolute;width:30px;height:30px;border-radius:50%;
                background:rgba(59,130,246,0.12);border:1.5px solid rgba(59,130,246,${isFirst ? 0.7 : 0.35});
                ${isFirst ? 'animation:alita-ring 1.8s ease-out infinite;' : ''}"></div>
              <div style="width:22px;height:22px;border-radius:50%;
                background:${isFirst ? '#3b82f6' : 'rgba(30,58,138,0.85)'};
                border:2px solid ${isFirst ? '#fff' : 'rgba(255,255,255,0.5)'};
                display:flex;align-items:center;justify-content:center;
                box-shadow:0 0 ${isFirst ? 12 : 4}px rgba(59,130,246,${isFirst ? 0.9 : 0.4});
                font-size:11px;font-weight:700;color:#fff;font-family:'Inter',sans-serif;
                position:relative;z-index:1;">${idx + 1}</div>
            </div>`
          : `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
              <div style="position:absolute;width:28px;height:28px;border-radius:50%;
                background:rgba(59,130,246,0.18);border:1.5px solid rgba(59,130,246,0.5);
                animation:alita-ring 1.8s ease-out infinite;"></div>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="#3b82f6"
                   style="filter:drop-shadow(0 0 6px #3b82f6bb);position:relative;z-index:1">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
                <circle cx="12" cy="9" r="2.5" fill="#fff"/>
              </svg>
            </div>`,
        iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -32],
      })

      const distText = place.dist != null ? `<div style="color:#34d399;font-size:11px;margin-bottom:4px;">📍 ${fmtDist(place.dist)} away</div>` : ''
      const marker = L.marker(latlng, { icon: pinIcon })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:'Inter',sans-serif;font-size:12px;color:#e2e8f0;
            background:#1e293b;border:1px solid #334155;border-radius:8px;
            padding:10px 12px;max-width:240px;line-height:1.5;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
              ${numbered && results.length > 1 ? `<span style="background:#3b82f6;color:#fff;border-radius:50%;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex-shrink:0;">${idx + 1}</span>` : ''}
              <strong style="color:#60a5fa;">${place.name}</strong>
            </div>
            ${distText}
            ${place.fullName ? `<div style="color:#94a3b8;font-size:10px;line-height:1.4;">${place.fullName}</div>` : ''}
          </div>`,
          { className: 'alita-popup' }
        )

      resultMarkersRef.current.push(marker)
      if (isFirst) marker.openPopup()
    })

    // Fit bounds to show all results + user location
    if (loc) bounds.push([loc.lat, loc.lon])
    if (bounds.length === 1) {
      map.flyTo(bounds[0], 16, { duration: 1.4 })
    } else {
      map.flyToBounds(L.latLngBounds(bounds).pad(0.3), { duration: 1.4, maxZoom: 16 })
    }
  }

  // ── Initialize Leaflet once ───────────────────────────────────────────────
  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return
    const loc = userLocRef.current
    const initCenter = loc ? [loc.lat, loc.lon] : [20, 0]
    const initZoom   = loc ? 14 : 2
    const map = L.map(mapDivRef.current, { center: initCenter, zoom: initZoom, zoomControl: true, attributionControl: true })
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      subdomains: 'abcd', maxZoom: 19,
    }).addTo(map)
    map.attributionControl.getContainer().style.cssText += 'background:rgba(10,10,10,0.75);color:#444;font-size:9px;border-radius:4px;'
    mapRef.current = map
    window.__alitaMapRef = map   // expose for smoke test
    setMapReady(true)
    return () => { map.remove(); mapRef.current = null; window.__alitaMapRef = null; setMapReady(false) }
  }, [])

  // ── Replay pending query once map is ready ────────────────────────────────
  useEffect(() => {
    if (!mapReady) return
    const pending = pendingQueryRef.current
    if (!pending) return
    pendingQueryRef.current = null
    const ctrl = new AbortController()
    geocode(pending, ctrl.signal)
    return () => ctrl.abort()
  }, [mapReady, geocode])

  // ── Handle incoming voice query ───────────────────────────────────────────
  useEffect(() => {
    if (!query) return

    // ── Handle show_location intent ────────────────────────────────────────
    if (typeof query === 'object' && query.type === 'show_location') {
      const loc = userLocRef.current
      if (loc && mapRef.current) {
        mapRef.current.flyTo([loc.lat, loc.lon], 16, { duration: 1.2 })
        setPhase('found')
        setActiveQuery('Your location')
      }
      return
    }

    if (!mapRef.current) {
      pendingQueryRef.current = query; setActiveQuery(String(query)); setPhase('locating'); return
    }
    const ctrl = new AbortController()
    geocode(query, ctrl.signal)
    return () => ctrl.abort()
  }, [query, geocode])

  // ── Fix tile sizing ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!mapRef.current) return
    setTimeout(() => mapRef.current?.invalidateSize(), 150)
  }, [query])

  // ── Manual search ─────────────────────────────────────────────────────────
  const handleManualSearch = (e) => {
    e.preventDefault()
    const q = manualInput.trim()
    if (!q) return
    if (!mapRef.current) { pendingQueryRef.current = q; setActiveQuery(q); setPhase('locating') }
    else { const ctrl = new AbortController(); geocode(q, ctrl.signal) }
    setManualInput('')
  }

  // ── Center on user ────────────────────────────────────────────────────────
  const centerOnUser = () => {
    const map = mapRef.current, loc = userLocRef.current
    if (!map || !loc) return
    map.flyTo([loc.lat, loc.lon], 16, { duration: 1.2 })
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="absolute inset-0" style={{ overflow: 'hidden' }}>
      <style>{`
        @keyframes you-pulse  { 0%{transform:scale(0.8);opacity:.9;} 70%{transform:scale(2);opacity:0;} 100%{transform:scale(2);opacity:0;} }
        @keyframes alita-ring { 0%{transform:scale(.7);opacity:.9;} 100%{transform:scale(2.4);opacity:0;} }
        @keyframes gmp-fadein { from{opacity:0;} to{opacity:1;} }
        @keyframes gmp-pulse  { 0%,100%{opacity:.4;transform:scale(1);} 50%{opacity:1;transform:scale(1.12);} }
        @keyframes gmp-scan   { 0%{top:0;} 100%{top:100%;} }
        @keyframes gmp-ring   { 0%{transform:scale(.7);opacity:.8;} 100%{transform:scale(2.2);opacity:0;} }

        .alita-popup .leaflet-popup-content-wrapper,
        .alita-popup .leaflet-popup-tip { background:transparent!important; box-shadow:none!important; padding:0!important; }
        .alita-popup .leaflet-popup-content { margin:0!important; }
        .alita-tooltip { background:rgba(15,23,42,0.9)!important; border:1px solid #334155!important; color:#94a3b8!important; font-family:'Inter',sans-serif!important; font-size:11px!important; border-radius:6px!important; padding:3px 8px!important; box-shadow:none!important; }
        .alita-tooltip::before { display:none!important; }
        .leaflet-control-zoom a { background:rgba(15,23,42,0.92)!important; color:#94a3b8!important; border-color:#334155!important; }
        .leaflet-control-zoom a:hover { background:rgba(30,41,59,0.98)!important; color:#e2e8f0!important; }
        #map-search-input::placeholder { color:rgba(148,163,184,0.45); }
        #map-search-input:focus { outline:none; border-color:rgba(59,130,246,0.65)!important; box-shadow:0 0 0 2px rgba(59,130,246,0.12)!important; }
        .map-locate-btn:hover { background:rgba(30,41,59,0.98)!important; color:#60a5fa!important; }
      `}</style>

      {/* Leaflet map */}
      <div ref={mapDivRef} style={{ width: '100%', height: '100%' }} />

      {/* Search bar */}
      <form id="map-search-form" onSubmit={handleManualSearch} style={{
        position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)',
        zIndex: 1000, display: 'flex', gap: 6, width: '92%', maxWidth: 420,
      }}>
        <input id="map-search-input" value={manualInput} onChange={e => setManualInput(e.target.value)}
          placeholder={locGranted ? 'Try: "nearest coffee shop" or any place…' : 'Search a place…'}
          autoComplete="off"
          style={{
            flex: 1, padding: '9px 14px', borderRadius: 9,
            background: 'rgba(10,12,22,0.9)', border: '1px solid rgba(59,130,246,0.28)',
            backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
            color: '#e2e8f0', fontFamily: "'Inter', sans-serif", fontSize: 13,
            boxShadow: '0 4px 24px rgba(0,0,0,0.55)', transition: 'border-color 0.2s, box-shadow 0.2s',
          }} />
        <button type="submit"
          onMouseEnter={e => { e.currentTarget.style.background='rgba(59,130,246,0.35)'; e.currentTarget.style.color='#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background='rgba(59,130,246,0.18)'; e.currentTarget.style.color='#93c5fd' }}
          style={{
            padding: '9px 14px', borderRadius: 9,
            background: 'rgba(59,130,246,0.18)', border: '1px solid rgba(59,130,246,0.38)',
            backdropFilter: 'blur(16px)', color: '#93c5fd',
            fontFamily: "'Orbitron', sans-serif", fontSize: 10, letterSpacing: '0.1em',
            cursor: 'pointer', whiteSpace: 'nowrap', transition: 'background 0.2s, color 0.2s',
          }}>FIND</button>
      </form>

      {/* Center-on-me button */}
      {locGranted && (
        <button id="map-locate-btn" className="map-locate-btn" onClick={centerOnUser} title="Center on my location"
          style={{
            position: 'absolute', bottom: 80, right: 10, zIndex: 1000,
            width: 36, height: 36, borderRadius: 8, cursor: 'pointer',
            background: 'rgba(15,23,42,0.92)', border: '1px solid #334155',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#3b82f6', transition: 'background 0.2s, color 0.2s',
            boxShadow: '0 2px 10px rgba(0,0,0,0.5)',
          }}>
          <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            <circle cx="12" cy="12" r="8" strokeDasharray="2 2" strokeOpacity="0.5" />
          </svg>
        </button>
      )}

      {/* Location denied notice */}
      {locGranted === false && (
        <div style={{
          position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)',
          zIndex: 1000, pointerEvents: 'none', display: 'flex', alignItems: 'center', gap: 6,
          padding: '5px 12px', borderRadius: 8,
          background: 'rgba(234,179,8,0.1)', border: '1px solid rgba(234,179,8,0.3)',
          color: '#fbbf24', fontSize: 11, fontFamily: "'Inter', sans-serif",
        }}>
          <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          Location access denied — "nearest" searches need your location
        </div>
      )}

      {/* Idle placeholder */}
      {phase === 'idle' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 pointer-events-none select-none"
          style={{ animation: 'gmp-fadein .4s ease' }}>
          <div className="absolute inset-0 opacity-[0.04]" style={{
            backgroundImage: `linear-gradient(rgba(59,130,246,0.8) 1px,transparent 1px),linear-gradient(90deg,rgba(59,130,246,0.8) 1px,transparent 1px)`,
            backgroundSize: '40px 40px',
          }} />
          <div className="relative z-10 flex flex-col items-center gap-4 opacity-50" style={{ marginTop: 60 }}>
            <svg width={52} height={52} viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth={1.4}>
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
            </svg>
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: '#3b82f6', fontFamily: "'Orbitron', sans-serif", fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 8 }}>
                Alita Navigation
              </div>
              <div style={{ color: '#64748b', fontFamily: "'Inter', sans-serif", fontSize: 12, lineHeight: 1.8 }}>
                <em style={{ color: '#60a5fa' }}>"Alita find nearest coffee shop"</em><br/>
                <em style={{ color: '#60a5fa' }}>"Alita find nearest hospital"</em><br/>
                <em style={{ color: '#60a5fa' }}>"Alita find Eiffel Tower"</em>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Locating overlay */}
      {phase === 'locating' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 pointer-events-none select-none"
          style={{ background: 'rgba(10,12,22,0.85)', backdropFilter: 'blur(6px)', animation: 'gmp-fadein .3s ease' }}>
          {[0, 0.5, 1.0].map((delay, i) => (
            <span key={i} style={{
              position: 'absolute', width: 96, height: 96, borderRadius: '50%',
              border: '1.5px solid rgba(59,130,246,0.5)',
              animation: `gmp-ring 1.8s ease-out ${delay}s infinite`,
            }} />
          ))}
          <div style={{ position: 'relative', zIndex: 1 }}>
            <svg width={44} height={44} viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth={1.6}
                 style={{ animation: 'gmp-pulse 2s ease infinite', filter: 'drop-shadow(0 0 10px #3b82f6cc)' }}>
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
            </svg>
          </div>
          <div style={{ position: 'relative', zIndex: 1, textAlign: 'center' }}>
            <div style={{ fontFamily: "'Orbitron', sans-serif", fontSize: 9, letterSpacing: '0.2em', color: '#3b82f6', textTransform: 'uppercase', marginBottom: 8 }}>
              Alita — Locating
            </div>
            <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 15, fontWeight: 600, color: '#e2e8f0', maxWidth: 280, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {activeQuery}
            </div>
            {locGranted && (
              <div style={{ marginTop: 6, color: '#34d399', fontSize: 10, fontFamily: "'Inter', sans-serif", letterSpacing: '0.04em' }}>
                Searching near your location
              </div>
            )}
          </div>
          <div style={{
            position: 'absolute', left: 0, right: 0, height: 1,
            background: 'linear-gradient(90deg,transparent,rgba(59,130,246,0.65),transparent)',
            animation: 'gmp-scan 2.4s linear infinite', pointerEvents: 'none',
          }} />
        </div>
      )}

      {/* Error toast */}
      {phase === 'error' && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 flex items-center gap-2 pointer-events-none"
          style={{
            padding: '9px 18px', borderRadius: 10,
            background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)',
            backdropFilter: 'blur(14px)', color: '#fca5a5', fontSize: 12,
            fontFamily: "'Inter', sans-serif", animation: 'gmp-fadein .3s ease', whiteSpace: 'nowrap',
          }}>
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          {errorMsg}
        </div>
      )}
    </div>
  )
}
