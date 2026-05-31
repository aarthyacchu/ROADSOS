import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MONITOR_MODE, useApp } from '../AppContext'
import useDualCamera, { BACK_CAM_TYPE } from '../hooks/useDualCamera'
import TopBar from './TopBar'
import CameraFeed from './CameraFeed'
import DriverMonitor from '../modules/DriverMonitor'
import RoadMonitor from '../modules/RoadMonitor'
import AccidentResponse from '../modules/AccidentResponse'
import AccidentResponseUI from './AccidentResponseUI'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const ALERT_COLORS = {
  drowsy: '#f59e0b',
  distracted: '#ef4444',
  headDown: '#ef4444',
  missing: '#a855f7',
  pedestrian: '#f59e0b',
  vehicle: '#ef4444',
  collision: '#dc2626',
}

const ALERT_ICONS = {
  drowsy: '😴',
  distracted: '👀',
  headDown: '⬇️',
  missing: '🚨',
  pedestrian: '🚶',
  vehicle: '🚗',
  collision: '💥',
}

const ALERT_LABELS = {
  drowsy: 'DROWSY',
  distracted: 'DISTRACTED',
  headDown: 'HEAD DOWN',
  missing: 'NO FACE',
  pedestrian: 'PEDESTRIAN',
  vehicle: 'VEHICLE',
  collision: 'COLLISION',
}

// Female voice cache for alerts
let femaleVoice = null
let voicesLoaded = false

function loadFemaleVoice() {
  if (voicesLoaded) return
  const voices = window.speechSynthesis?.getVoices() || []
  if (voices.length === 0) return
  
  voicesLoaded = true
  
  // Priority order: Microsoft Zira > Google UK Female > any female voice
  femaleVoice = voices.find(v => v.name.includes('Zira')) ||
                voices.find(v => v.name.includes('Google UK English Female')) ||
                voices.find(v => v.name.includes('Female')) ||
                voices.find(v => v.name.toLowerCase().includes('female')) ||
                voices.find(v => v.name.includes('Samantha')) ||
                voices.find(v => v.name.includes('Victoria')) ||
                voices.find(v => v.name.includes('Karen')) ||
                voices[0]
  
  console.info('[DriveMode] Selected voice:', femaleVoice?.name || 'default')
}

// Load voices on init
if (typeof window !== 'undefined' && window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = loadFemaleVoice
  loadFemaleVoice()
}

function speakAlert(message) {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  
  loadFemaleVoice() // Ensure voice is loaded
  
  const utter = new SpeechSynthesisUtterance(message)
  
  // Use female voice if available
  if (femaleVoice) utter.voice = femaleVoice
  
  // Optimized for natural, fast, mature female voice
  utter.rate = 1.15    // Slightly faster - no lag
  utter.pitch = 1.0    // Natural pitch for mature voice
  utter.volume = 1.0   // Full volume
  utter.lang = femaleVoice?.lang || 'en-US'
  
  window.speechSynthesis.speak(utter)
}

// ─── POI Types Map ────────────────────────────────────────────────────────────
const POI_TYPES = {
  // Food & Drink
  'coffee shop': 'cafe',
  'cafe': 'cafe',
  'restaurant': 'restaurant',
  'fast food': 'fast_food',
  'bakery': 'bakery',
  'bar': 'bar',
  'pub': 'pub',
  'dhaba': 'restaurant',
  'biryani': 'restaurant',
  'south indian': 'restaurant',
  'north indian': 'restaurant',
  'chinese': 'restaurant',
  'sweet shop': 'confectionery',
  'juice shop': 'juice_bar',
  
  // Transport
  'petrol station': 'fuel',
  'petrol pump': 'fuel',
  'fuel': 'fuel',
  'gas station': 'fuel',
  'parking': 'parking',
  'bus stop': 'bus_station',
  'taxi': 'taxi',
  'ev charging': 'charging_station',
  'charging station': 'charging_station',
  
  // Health
  'hospital': 'hospital',
  'clinic': 'clinic',
  'doctor': 'doctors',
  'pharmacy': 'pharmacy',
  'dentist': 'dentist',
  'medical shop': 'pharmacy',
  'medical store': 'pharmacy',
  
  // Finance
  'atm': 'atm',
  'bank': 'bank',
  
  // Shopping
  'supermarket': 'supermarket',
  'grocery': 'supermarket',
  'mall': 'mall',
  'market': 'marketplace',
  'clothing': 'clothes',
  'clothes shop': 'clothes',
  'electronics': 'electronics',
  'mobile shop': 'mobile_phone',
  
  // Accommodation
  'hotel': 'hotel',
  'motel': 'motel',
  'hostel': 'hostel',
  
  // Services
  'post office': 'post_office',
  'police': 'police',
  'fire station': 'fire_station',
  'toilet': 'toilets',
  'laundry': 'laundry',
  'salon': 'hairdresser',
  'spa': 'spa',
  'tailor': 'tailor',
  'printing': 'copyshop',
  'xerox': 'copyshop',
  
  // Recreation
  'park': 'park',
  'gym': 'fitness_centre',
  'cinema': 'cinema',
  'library': 'library',
  'swimming pool': 'swimming_pool',
  
  // Education
  'school': 'school',
  'college': 'college',
  'university': 'university',
  
  // Religion
  'mosque': 'place_of_worship',
  'temple': 'place_of_worship',
  'church': 'place_of_worship',
  
  // Books & Stationery
  'bookshop': 'books',
  'book shop': 'books',
  'bookstore': 'books',
  'books': 'books',
  'stationery': 'stationery',
  
  // Automotive
  'mechanic': 'car_repair',
  'car repair': 'car_repair',
  'garage': 'car_repair',
  'car wash': 'car_wash',
  'puncture shop': 'shop=tyres',
  'tyre shop': 'shop=tyres',
  'tire shop': 'shop=tyres',
}

// ─── Haversine Distance ───────────────────────────────────────────────────────
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3 // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180
  const φ2 = (lat2 * Math.PI) / 180
  const Δφ = ((lat2 - lat1) * Math.PI) / 180
  const Δλ = ((lon2 - lon1) * Math.PI) / 180

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return R * c
}

function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)}m`
  return `${(meters / 1000).toFixed(1)}km`
}

export default function DriveMode() {
  const { monitorMode } = useApp()
  const cam = useDualCamera()
  const overlayCanvasRef = useRef(null)
  const roadStartedRef = useRef(false)
  const alertTimerRef = useRef(null)

  const [activeAlert, setActiveAlert] = useState(null)
  const [bannerDismissed, setBannerDismissed] = useState(false)

  const handleAlert = useCallback((type, message) => {
    console.warn('[DriveMode] Alert:', type, message)
    setActiveAlert({ type, message })
    speakAlert(message)

    if (alertTimerRef.current) clearTimeout(alertTimerRef.current)
    alertTimerRef.current = setTimeout(() => setActiveAlert(null), type === 'collision' ? 7000 : 4500)
  }, [])

  useEffect(() => {
    const el = cam.frontVideoRef.current
    if (!el || !cam.frontStream) return

    DriverMonitor.start(el, handleAlert)
    return () => DriverMonitor.stop()
  }, [cam.frontStream, cam.frontVideoRef, handleAlert])

  useEffect(() => {
    if (!cam.canvasReady || !overlayCanvasRef.current) return
    if (roadStartedRef.current) return

    roadStartedRef.current = true
    console.info('[DriveMode] Starting RoadMonitor')
    RoadMonitor.start(cam.getBackCanvas, overlayCanvasRef.current, handleAlert)

    return () => {
      RoadMonitor.stop()
      roadStartedRef.current = false
    }
  }, [cam.canvasReady, cam.getBackCanvas, handleAlert])

  useEffect(() => {
    RoadMonitor.stop()
    roadStartedRef.current = false
  }, [cam.appType, cam.backStreamUrl, cam.roomId])

  useEffect(() => {
    return () => {
      DriverMonitor.stop()
      RoadMonitor.stop()
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current)
      window.speechSynthesis?.cancel()
    }
  }, [])

  // Preload accident detection model in background
  useEffect(() => {
    AccidentResponse.init().catch(err => {
      console.warn('[DriveMode] Accident model preload failed:', err)
      // Fail silently - model will load on-demand if needed
    })
  }, [])

  const isMap = monitorMode === MONITOR_MODE.MAP
  const { mapQuery, gps } = useApp()

  return (
    <div className="flex flex-col w-full h-full" style={{ background: '#09090b', position: 'relative' }}>
      <TopBar
        backStreamUrl={cam.backStreamUrl}
        setBackStreamUrl={cam.setBackStreamUrl}
        appType={cam.appType}
        setAppType={cam.setAppType}
        connectionStatus={cam.connectionStatus}
        testConnection={cam.testConnection}
        backError={cam.backError}
        retryIvcam={cam.retryIvcam}
        roomId={cam.roomId}
        setRoomId={cam.setRoomId}
        pairingLink={cam.pairingLink}
      />

      <div className="flex gap-px" style={{ minHeight: 0, height: isMap ? '28%' : '100%', transition: 'height 0.3s ease' }}>
        <CameraFeed id="cam-driver" label="Driver" videoRef={cam.frontVideoRef} stream={cam.frontStream} error={cam.error} />

        <div style={{ flex: 1, position: 'relative', minWidth: 0, display: 'flex' }}>
          <CameraFeed
            id="cam-road"
            label="Road"
            backVideoRef={cam.backVideoRef}
            imgRef={cam.backImgRef}
            streamUrl={cam.backStreamUrl}
            backError={cam.backError}
            onImgError={cam.handleBackImgError}
            onImgLoad={cam.handleBackImgLoad}
            ivcamVideoRef={cam.ivcamVideoRef}
            isIvcam={false}
            backConnected={cam.backConnected}
          />

          <canvas
            ref={overlayCanvasRef}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              zIndex: 20,
            }}
          />
        </div>
      </div>

      {isMap && (
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <LeafletMapPanel mapQuery={mapQuery} gps={gps} />
        </div>
      )}

      <canvas ref={cam.backCanvasRef} style={{ display: 'none' }} aria-hidden="true" />

      {cam.appType === BACK_CAM_TYPE.PHONE_WEBRTC && !cam.backConnected && !bannerDismissed && (
        <div style={{
          position: 'absolute',
          top: 60,
          right: 10,
          zIndex: 900,
          padding: '8px 10px',
          borderRadius: 8,
          background: 'rgba(30,41,59,0.9)',
          border: '1px solid rgba(59,130,246,0.3)',
          color: '#93c5fd',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}>
          <span>Open this on phone: {cam.pairingLink}</span>
          <button
            onClick={() => setBannerDismissed(true)}
            style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.15)',
              color: 'white',
              cursor: 'pointer',
              fontSize: 12,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ×
          </button>
        </div>
      )}

      {activeAlert && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            top: 62,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 16px',
            borderRadius: 14,
            background: 'rgba(15,10,30,0.92)',
            border: `1px solid ${ALERT_COLORS[activeAlert.type] || '#ef4444'}55`,
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow: `0 8px 32px rgba(0,0,0,0.5), 0 0 20px ${ALERT_COLORS[activeAlert.type] || '#ef4444'}22`,
            animation: 'alert-in 0.3s cubic-bezier(.22,1,.36,1)',
            maxWidth: '85vw',
            whiteSpace: 'nowrap',
          }}
        >
          {/* Colored left accent bar */}
          <div style={{
            width: 3,
            height: 36,
            borderRadius: 2,
            background: ALERT_COLORS[activeAlert.type] || '#ef4444',
            boxShadow: `0 0 8px ${ALERT_COLORS[activeAlert.type] || '#ef4444'}`,
            flexShrink: 0,
          }} />

          {/* Icon */}
          <span style={{ fontSize: 18, flexShrink: 0 }}>
            {ALERT_ICONS[activeAlert.type] || '⚠️'}
          </span>

          {/* Text */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{
              fontFamily: "'Orbitron',sans-serif",
              fontSize: 8,
              fontWeight: 700,
              letterSpacing: '0.2em',
              color: ALERT_COLORS[activeAlert.type] || '#ef4444',
              textTransform: 'uppercase',
            }}>
              {ALERT_LABELS[activeAlert.type] || 'ALERT'}
            </span>
            <span style={{
              fontSize: 13,
              fontWeight: 600,
              color: '#f1f5f9',
              fontFamily: "'Inter',sans-serif",
            }}>
              {activeAlert.message}
            </span>
          </div>

          {/* Dismiss */}
          <button
            onClick={() => setActiveAlert(null)}
            style={{
              marginLeft: 8,
              width: 24,
              height: 24,
              borderRadius: '50%',
              border: `1px solid ${ALERT_COLORS[activeAlert.type] || '#ef4444'}44`,
              background: 'transparent',
              color: ALERT_COLORS[activeAlert.type] || '#ef4444',
              cursor: 'pointer',
              fontSize: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>
      )}

      <AccidentResponseUI
        frontVideoRef={cam.frontVideoRef}
        getGPS={() => gps?.coords || null}
        onRoute={(lat, lon, name) => {
          // Use your existing drawRoute function via window
          window.__alitaRoute?.(lat, lon, name)
        }}
      />
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// LeafletMapPanel — Full Map Component with POI Search
// ═══════════════════════════════════════════════════════════════════════════════

function LeafletMapPanel({ mapQuery, gps }) {
  const mapRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const userMarkerRef = useRef(null)
  const userLocRef = useRef(null) // Store user location for show_location fallback
  const poiMarkersRef = useRef([])
  const routeLayerRef = useRef(null) // For routing polyline
  const pendingQueryRef = useRef(null)
  const lastSearchedQueryRef = useRef(null)
  const lastShowLocationRef = useRef(false)
  
  const [phase, setPhase] = useState('idle') // idle | locating | found | error
  const [errorMsg, setErrorMsg] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [results, setResults] = useState([])
  const [activeQuery, setActiveQuery] = useState('')
  const [activeRouteInfo, setActiveRouteInfo] = useState(null) // Route summary with steps
  const [showSteps, setShowSteps] = useState(false)
  const [searchRadius, setSearchRadius] = useState('500m')
  const [resultCount, setResultCount] = useState(0)
  const [showApproxToast, setShowApproxToast] = useState(false)
  const [searchExpanded, setSearchExpanded] = useState(false) // Search bar collapsed by default

  // ─── Fix Leaflet Default Marker Icons (Vite bundler issue) ──────────────────
  useEffect(() => {
    delete L.Icon.Default.prototype._getIconUrl
    L.Icon.Default.mergeOptions({
      iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
      iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
      shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
    })
    
    // Pre-warm Nominatim connection (ISSUE 7)
    fetch('https://nominatim.openstreetmap.org/', { method: 'HEAD' }).catch(() => {})
  }, [])

  // ─── Invalidate map size when component becomes visible ──────────────────────
  useEffect(() => {
    // Wait for next frame to ensure DOM is ready
    const timer = setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize()
        console.info('[LeafletMapPanel] Map size invalidated on mount/visibility change')
      }
    }, 150)
    
    return () => clearTimeout(timer)
  }, []) // Run once on mount

  // ─── Initialize Map (ISSUE 1 — NEVER show blank white screen) ───────────────
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return

    // Immediately initialize with Bengaluru center — NO WAITING
    const map = L.map(mapRef.current, {
      center: [12.9716, 77.5946], // Bengaluru default
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
    })

    // Fast CARTO dark tiles with fade animation
    const tileLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: 'abcd',
      maxZoom: 20,
      fadeAnimation: true,
      zoomAnimation: true,
      className: 'map-tiles', // For smooth loading
    }).addTo(map)

    // Invalidate size when tiles load to fix blank screen
    tileLayer.on('load', () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize()
        console.info('[LeafletMapPanel] Tiles loaded, map size invalidated')
      }
    })

    mapInstanceRef.current = map
    window.__alitaMapRef = map // For smoke test panel

    console.info('[LeafletMapPanel] Map initialized instantly at Bengaluru')

    // Force map to recalculate size after a short delay (fixes blank screen issue)
    setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize()
        console.info('[LeafletMapPanel] Map size invalidated - tiles should load now')
      }
    }, 100)

    // Also invalidate on next frame to ensure tiles load
    requestAnimationFrame(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize()
      }
    })

    // Simultaneously get GPS with cached position (maximumAge: 30000)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude
        const lon = pos.coords.longitude
        userLocRef.current = { lat, lon }
        
        // Fly to user location silently
        if (mapInstanceRef.current) {
          mapInstanceRef.current.flyTo([lat, lon], 15, { duration: 0.8 })
          console.info('[LeafletMapPanel] GPS acquired, flew to user location:', lat, lon)
        }
      },
      (err) => {
        console.warn('[LeafletMapPanel] GPS failed:', err.message)
        // Show non-blocking toast
        setShowApproxToast(true)
        setTimeout(() => setShowApproxToast(false), 4000)
      },
      { maximumAge: 30000, timeout: 4000, enableHighAccuracy: false }
    )

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
        window.__alitaMapRef = null
      }
    }
  }, [])

  // ─── Update User Location Marker (ISSUE 7 — Cache GPS aggressively) ─────────
  useEffect(() => {
    if (!mapInstanceRef.current || !gps.coords) return

    const { lat, lon, accuracy } = gps.coords

    // Cache user location aggressively (ISSUE 7)
    userLocRef.current = { lat, lon }

    // Remove old marker
    if (userMarkerRef.current) {
      mapInstanceRef.current.removeLayer(userMarkerRef.current)
    }

    // Create dramatic purple pulsing dot — "You are here"
    const dotIcon = L.divIcon({
      className: '',
      html: `
        <div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;">
          <div style="position:absolute;width:80px;height:80px;border-radius:50%;background:radial-gradient(circle, rgba(139,92,246,0.35) 0%, transparent 70%);top:50%;left:50%;transform:translate(-50%,-50%);animation:you-pulse 2s ease-out infinite;"></div>
          <div style="position:absolute;width:50px;height:50px;border-radius:50%;border:1.5px solid rgba(139,92,246,0.5);top:50%;left:50%;transform:translate(-50%,-50%);animation:you-ring 2s ease-out 0.3s infinite;"></div>
          <div style="width:16px;height:16px;border-radius:50%;background:linear-gradient(135deg,#a78bfa,#7c3aed);border:3px solid white;box-shadow:0 0 20px rgba(139,92,246,0.9), 0 0 40px rgba(139,92,246,0.4);position:relative;z-index:1;"></div>
        </div>
      `,
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    })

    const marker = L.marker([lat, lon], { icon: dotIcon }).addTo(mapInstanceRef.current)
    
    // Accuracy circle with purple tint
    if (accuracy) {
      L.circle([lat, lon], {
        radius: accuracy,
        color: '#a78bfa',
        fillColor: '#7c3aed',
        fillOpacity: 0.08,
        weight: 1,
      }).addTo(mapInstanceRef.current)
    }

    userMarkerRef.current = marker

    console.info('[LeafletMapPanel] User location updated (dot only):', lat, lon)
  }, [gps.coords]) // Only depends on GPS coords — never triggers search

  // ─── Clear POI Markers ───────────────────────────────────────────────────────
  const clearPOIMarkers = useCallback(() => {
    if (!mapInstanceRef.current) return
    poiMarkersRef.current.forEach(m => mapInstanceRef.current.removeLayer(m))
    poiMarkersRef.current = []
  }, [])

  // ─── Draw Route using OSRM API (ISSUE 4 & 5 — Distance labels + Turn-by-turn) ─
  const drawRoute = useCallback(async (destLat, destLon, destName, markerToUpdate) => {
    const map = mapInstanceRef.current
    const loc = userLocRef.current
    if (!map || !loc) {
      alert('Your location is not available yet.')
      return
    }

    // Remove existing route
    if (routeLayerRef.current) {
      map.removeLayer(routeLayerRef.current)
      routeLayerRef.current = null
    }

    try {
      // OSRM public API — driving route
      const url = `https://router.project-osrm.org/route/v1/driving/${loc.lon},${loc.lat};${destLon},${destLat}?overview=full&geometries=geojson&steps=true`
      const res = await fetch(url)
      const data = await res.json()

      if (data.code !== 'Ok' || !data.routes?.length) {
        console.warn('[Route] No route found')
        alert('Could not find a route to this location.')
        return
      }

      const coords = data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng])
      const duration = Math.round(data.routes[0].duration / 60)
      const roadDistKm = (data.routes[0].distance / 1000).toFixed(1)
      
      // Extract turn-by-turn steps (ISSUE 5)
      const steps = data.routes[0].legs[0].steps.map(step => ({
        instruction: step.maneuver.type,
        modifier: step.maneuver.modifier || '',
        name: step.name || 'road',
        distance: Math.round(step.distance),
        duration: Math.round(step.duration / 60),
      }))

      // Draw animated route line
      routeLayerRef.current = L.polyline(coords, {
        color: '#a855f7',
        weight: 4,
        opacity: 0.85,
        dashArray: '10, 6',
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map)

      // Animate the dash
      setTimeout(() => {
        const el = routeLayerRef.current?.getElement?.()
        if (el) el.style.animation = 'route-dash 0.8s linear infinite'
      }, 100)

      // Fit map to show full route
      map.fitBounds(routeLayerRef.current.getBounds(), { padding: [40, 40] })

      // Calculate straight-line distance for comparison (ISSUE 4)
      const straightDistMeters = haversineDistance(loc.lat, loc.lon, destLat, destLon)
      const straightDistKm = (straightDistMeters / 1000).toFixed(1)

      // Update marker popup to show BOTH distances (ISSUE 4)
      if (markerToUpdate) {
        const color = getMarkerColor(straightDistMeters)
        const updatedPopup = `
          <div style="font-family:'Inter',sans-serif;background:rgba(15,10,30,0.95);border:1px solid rgba(139,92,246,0.3);border-radius:12px;padding:14px 16px;min-width:220px;box-shadow:0 8px 32px rgba(0,0,0,0.6);">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
              <div style="width:9px;height:9px;border-radius:50%;background:${color};box-shadow:0 0 8px ${color};flex-shrink:0;"></div>
              <strong style="color:#f1f5f9;font-size:14px;line-height:1.3;">${destName}</strong>
            </div>
            <div style="color:#94a3b8;font-size:12px;margin-bottom:4px;">📍 ${straightDistKm} km (straight line)</div>
            <div style="color:#a78bfa;font-size:12px;font-weight:600;margin-bottom:12px;">🛣️ ${roadDistKm} km by road | ~${duration} min</div>
            <button
              onclick="window.__alitaRoute && window.__alitaRoute(${destLat}, ${destLon}, '${destName.replace(/'/g, "\\'")}', null)"
              style="width:100%;padding:8px 0;background:linear-gradient(135deg,#7c3aed,#a855f7);border:none;border-radius:8px;color:white;font-size:12px;font-weight:600;cursor:pointer;letter-spacing:0.05em;box-shadow:0 4px 12px rgba(139,92,246,0.5);font-family:'Inter',sans-serif;">
              🗺️ Refresh Route
            </button>
          </div>
        `
        markerToUpdate.setPopupContent(updatedPopup)
      }

      // Show route summary with steps (ISSUE 5)
      setActiveRouteInfo({ name: destName, roadDist: roadDistKm, duration, steps })
      setShowSteps(false) // Collapsed by default
    } catch (err) {
      console.error('[Route] Error:', err)
      alert('Failed to calculate route. Please try again.')
    }
  }, [])

  // ─── Enrich Results with Overpass Ratings (ISSUE 3) ─────────────────────────
  const enrichWithRatings = useCallback(async (results, loc) => {
    try {
      const overpassQuery = `[out:json][timeout:10];(node["amenity"](around:3000,${loc.lat},${loc.lon});node["shop"](around:3000,${loc.lat},${loc.lon}););out body;`
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: overpassQuery,
        headers: { 'Content-Type': 'text/plain' }
      })
      const data = await res.json()
      
      const overpassMap = {}
      data.elements.forEach(el => {
        if (el.tags?.name) {
          overpassMap[el.tags.name.toLowerCase()] = {
            stars: el.tags?.stars || el.tags?.rating || null,
            phone: el.tags?.phone || el.tags?.['contact:phone'] || null,
            opening_hours: el.tags?.opening_hours || null,
            website: el.tags?.website || null,
          }
        }
      })
      
      // Merge ratings into results
      return results.map(r => ({
        ...r,
        extra: overpassMap[r.name.toLowerCase()] || null
      }))
    } catch {
      return results  // silently fall back — never block the UI
    }
  }, [])

  // Register route function globally for popup buttons
  useEffect(() => {
    window.__alitaRoute = drawRoute
    return () => { delete window.__alitaRoute }
  }, [drawRoute])

  // ─── Get Marker Color by Distance (3-tier severity) ─────────────────────────
  const getMarkerColor = useCallback((distanceMeters) => {
    if (distanceMeters < 1000) return '#ef4444' // Red - Close
    if (distanceMeters < 3000) return '#f59e0b' // Amber - Medium
    return '#06b6d4' // Cyan - Far
  }, [])

  // ─── Get Marker HTML (Teardrop pin with glow) ───────────────────────────────
  const getMarkerHtml = useCallback((idx, color, isFirst) => `
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;">
      ${isFirst ? `
        <div style="position:absolute;width:50px;height:50px;border-radius:50%;background:${color}22;border:1px solid ${color}66;top:-8px;left:50%;transform:translateX(-50%);animation:marker-ring 1.8s ease-out infinite;"></div>
      ` : ''}
      <div style="width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:linear-gradient(135deg, ${color}, ${color}bb);border:2px solid rgba(255,255,255,0.3);box-shadow:0 4px 20px ${color}88;display:flex;align-items:center;justify-content:center;">
        <span style="transform:rotate(45deg);color:white;font-size:12px;font-weight:700;font-family:'Inter',sans-serif;">${idx + 1}</span>
      </div>
      <div style="width:2px;height:8px;background:${color};opacity:0.6;"></div>
    </div>
  `, [])

  // ─── Search POI (Show 15-20 results, expand to 20km if needed) ──────────────
  const searchPOI = useCallback(async (query) => {
    if (!gps.coords) {
      setErrorMsg('GPS location not available')
      setPhase('error')
      setTimeout(() => setPhase('idle'), 3000)
      return
    }

    setPhase('locating')
    clearPOIMarkers()
    setResults([])
    setActiveQuery(query)

    const { lat, lon } = gps.coords
    const queryLower = query.toLowerCase().trim()
    const amenityTag = POI_TYPES[queryLower] || queryLower

    console.info('[LeafletMapPanel] Searching for:', query, '→', amenityTag)

    let allResults = []

    // ── Tier 1: Nominatim Structured Search — Collect from all radii ────────────
    const radii = [500, 1500, 5000, 10000, 15000, 20000] // Up to 20km
    const radiusLabels = ['500m', '1.5km', '5km', '10km', '15km', '20km']
    
    for (let i = 0; i < radii.length; i++) {
      const radius = radii[i]
      setSearchRadius(radiusLabels[i]) // Update live indicator
      
      const bbox = [
        lon - radius / 111320,
        lat - radius / 110540,
        lon + radius / 111320,
        lat + radius / 110540,
      ].join(',')

      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&amenity=${encodeURIComponent(amenityTag)}&bounded=1&viewbox=${bbox}&limit=30`
        const res = await fetch(url, {
          headers: { 'User-Agent': 'RoadSOS-Alita/1.0' }
        })
        const data = await res.json()

        if (data && data.length > 0) {
          const newResults = data.map(item => ({
            name: item.display_name.split(',')[0],
            lat: parseFloat(item.lat),
            lon: parseFloat(item.lon),
            address: item.display_name,
            distance: haversineDistance(lat, lon, parseFloat(item.lat), parseFloat(item.lon)),
          }))
          
          // Add to allResults
          allResults = [...allResults, ...newResults]
          console.info(`[LeafletMapPanel] Nominatim (${radius}m): +${newResults.length} results, total: ${allResults.length}`)
          
          // Stop if we have enough results
          if (allResults.length >= 20) break
        }
      } catch (err) {
        console.warn('[LeafletMapPanel] Nominatim structured failed:', err)
      }
    }

    // ── Tier 2: Overpass API (Fallback if still not enough) ─────────────────────
    if (allResults.length < 15) {
      setSearchRadius('20km')
      try {
        const overpassQuery = `
          [out:json][timeout:5];
          (
            node["amenity"="${amenityTag}"](around:20000,${lat},${lon});
            way["amenity"="${amenityTag}"](around:20000,${lat},${lon});
          );
          out center 30;
        `
        const res = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          body: overpassQuery,
        })
        const data = await res.json()

        if (data.elements && data.elements.length > 0) {
          const overpassResults = data.elements.map(el => {
            const elLat = el.lat || el.center?.lat
            const elLon = el.lon || el.center?.lon
            return {
              name: el.tags?.name || amenityTag,
              lat: elLat,
              lon: elLon,
              address: el.tags?.['addr:full'] || `${amenityTag} near you`,
              distance: haversineDistance(lat, lon, elLat, elLon),
            }
          })
          allResults = [...allResults, ...overpassResults]
          console.info('[LeafletMapPanel] Overpass API: +', overpassResults.length, 'results')
        }
      } catch (err) {
        console.warn('[LeafletMapPanel] Overpass API failed:', err)
      }
    }

    // ── Tier 3: Nominatim General Text Search (Last resort) ─────────────────────
    if (allResults.length === 0) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=30&bounded=1&viewbox=${lon - 0.5},${lat - 0.5},${lon + 0.5},${lat + 0.5}`
        const res = await fetch(url, {
          headers: { 'User-Agent': 'RoadSOS-Alita/1.0' }
        })
        const data = await res.json()

        if (data && data.length > 0) {
          allResults = data.map(item => ({
            name: item.display_name.split(',')[0],
            lat: parseFloat(item.lat),
            lon: parseFloat(item.lon),
            address: item.display_name,
            distance: haversineDistance(lat, lon, parseFloat(item.lat), parseFloat(item.lon)),
          }))
          console.info('[LeafletMapPanel] Nominatim text search:', allResults.length, 'results')
        }
      } catch (err) {
        console.warn('[LeafletMapPanel] Nominatim text search failed:', err)
      }
    }
    // ── No results found ─────────────────────────────────────────────────────────
    if (allResults.length === 0) {
      setErrorMsg(`No results found for "${query}"`)
      setPhase('error')
      setTimeout(() => setPhase('idle'), 3000)
      return
    }

    // ── Deduplicate by coordinates and sort by distance ─────────────────────────
    const seen = new Set()
    const uniqueResults = allResults.filter(r => {
      const key = `${r.lat.toFixed(5)},${r.lon.toFixed(5)}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    
    // Sort by distance (nearest first) and take 15-20 results
    uniqueResults.sort((a, b) => a.distance - b.distance)
    const finalResults = uniqueResults.slice(0, 20) // Show up to 20 results
    
    console.info(`[LeafletMapPanel] Final: ${finalResults.length} unique results (sorted by distance)`)
    
    // ── Enrich with ratings ──────────────────────────────────────────────────────
    const enriched = await enrichWithRatings(finalResults, { lat, lon })
    
    setResults(enriched)
    setResultCount(enriched.length)
    setPhase('found')
    setSearchExpanded(false) // Auto-collapse search after successful search

    // ── Add markers with ratings ─────────────────────────────────────────────────
    clearPOIMarkers()
    
    enriched.forEach((result, idx) => {
      const isFirst = idx === 0
      const color = getMarkerColor(result.distance)
      
      const markerIcon = L.divIcon({
        className: 'poi-marker',
        html: getMarkerHtml(idx, color, isFirst),
        iconSize: [40, 48],
        iconAnchor: [20, 44],
      })

      // Build popup with ratings (ISSUE 3)
      const starsHtml = result.extra?.stars
        ? `<div style="color:#fbbf24;font-size:11px;margin-bottom:6px;">${'★'.repeat(Math.min(5, parseInt(result.extra.stars)))}${'☆'.repeat(5 - Math.min(5, parseInt(result.extra.stars)))}</div>`
        : ''
      
      const hoursHtml = result.extra?.opening_hours
        ? `<div style="color:#64748b;font-size:10px;margin-bottom:8px;">🕐 ${result.extra.opening_hours}</div>`
        : ''

      // Extract location name (area/locality) from address
      const addressParts = result.address.split(',').map(p => p.trim())
      const locationName = addressParts.length > 1 ? addressParts[1] : addressParts[0]

      const popupContent = `
        <div style="font-family:'Inter',sans-serif;background:rgba(15,10,30,0.95);border:1px solid rgba(139,92,246,0.3);border-radius:12px;padding:14px 16px;min-width:190px;box-shadow:0 8px 32px rgba(0,0,0,0.6);">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
            <div style="width:9px;height:9px;border-radius:50%;background:${color};box-shadow:0 0 8px ${color};flex-shrink:0;"></div>
            <strong style="color:#f1f5f9;font-size:14px;line-height:1.3;">${result.name}</strong>
          </div>
          <div style="color:#94a3b8;font-size:11px;margin-bottom:8px;padding-left:17px;">📍 ${locationName}</div>
          ${starsHtml}
          ${hoursHtml}
          <div style="color:${color};font-size:13px;font-weight:600;margin-bottom:12px;">📍 ${formatDistance(result.distance)} (straight line)</div>
          <button
            onclick="window.__alitaRoute && window.__alitaRoute(${result.lat}, ${result.lon}, '${result.name.replace(/'/g, "\\'")}', this.closest('.leaflet-popup').leafletMarker)"
            style="width:100%;padding:8px 0;background:linear-gradient(135deg,#7c3aed,#a855f7);border:none;border-radius:8px;color:white;font-size:12px;font-weight:600;cursor:pointer;letter-spacing:0.05em;box-shadow:0 4px 12px rgba(139,92,246,0.5);font-family:'Inter',sans-serif;">
            🗺️ Get Route
          </button>
        </div>
      `

      const marker = L.marker([result.lat, result.lon], { icon: markerIcon })
        .addTo(mapInstanceRef.current)
        .bindPopup(popupContent)

      // Store marker reference in popup for route updates (ISSUE 4)
      marker.on('popupopen', (e) => {
        e.popup.leafletMarker = marker
      })

      poiMarkersRef.current.push(marker)

      // Auto-open first result popup
      if (isFirst) {
        setTimeout(() => marker.openPopup(), 300)
      }
    })

    // ── Fit map to show all markers ──────────────────────────────────────────────
    const bounds = L.latLngBounds(
      [[lat, lon], ...enriched.map(r => [r.lat, r.lon])]
    )
    mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 })

  }, [gps.coords, clearPOIMarkers, getMarkerColor, getMarkerHtml, enrichWithRatings])

  // ─── Handle mapQuery Changes (ONLY triggers on NEW query) ───────────────────
  useEffect(() => {
    if (!mapQuery) return

    if (!mapInstanceRef.current) {
      // Map not ready yet — store as pending
      pendingQueryRef.current = mapQuery
      return
    }

    // Handle "show_location" intent — FIX: Force fly to user location at zoom 16
    if (typeof mapQuery === 'object' && mapQuery.type === 'show_location') {
      if (lastShowLocationRef.current) return // Already handled this show_location
      lastShowLocationRef.current = true
      
      const flyToUser = (lat, lon) => {
        mapInstanceRef.current.flyTo([lat, lon], 16, { duration: 1.5 })
        setPhase('found')
        setSearchExpanded(false) // Auto-collapse search
        setActiveQuery('Your location')
        clearPOIMarkers()
        setResults([])
        console.info('[LeafletMapPanel] Show location executed — flew to:', lat, lon)
      }

      const loc = userLocRef.current
      if (loc) {
        flyToUser(loc.lat, loc.lon)
      } else {
        // Fallback: Get fresh GPS position
        navigator.geolocation.getCurrentPosition(
          pos => flyToUser(pos.coords.latitude, pos.coords.longitude),
          () => {
            setErrorMsg('Location unavailable')
            setPhase('error')
            setTimeout(() => setPhase('idle'), 3000)
          }
        )
      }
      return
    }

    // Reset show_location flag on new string query
    lastShowLocationRef.current = false

    // Handle POI search — only if query changed
    if (typeof mapQuery === 'string' && mapQuery.trim()) {
      if (mapQuery === lastSearchedQueryRef.current) {
        console.info('[LeafletMapPanel] Query unchanged, skipping search:', mapQuery)
        return // Already searched this exact query
      }
      
      lastSearchedQueryRef.current = mapQuery
      searchPOI(mapQuery)
    }
  }, [mapQuery, searchPOI, clearPOIMarkers]) // gps.coords removed to prevent re-trigger

  // ─── Execute Pending Query Once Map is Ready ────────────────────────────────
  useEffect(() => {
    if (mapInstanceRef.current && pendingQueryRef.current) {
      const query = pendingQueryRef.current
      pendingQueryRef.current = null
      
      if (typeof query === 'object' && query.type === 'show_location') {
        if (lastShowLocationRef.current) return // Already handled
        lastShowLocationRef.current = true
        
        if (gps.coords) {
          const { lat, lon } = gps.coords
          mapInstanceRef.current.flyTo([lat, lon], 16, { duration: 1.5 })
          setPhase('found')
          setSearchExpanded(false) // Auto-collapse search
          console.info('[LeafletMapPanel] Pending show_location executed')
        }
      } else if (typeof query === 'string' && query.trim()) {
        if (query === lastSearchedQueryRef.current) return // Already searched
        lastSearchedQueryRef.current = query
        searchPOI(query)
      }
    }
  }, [mapInstanceRef.current, gps.coords, searchPOI]) // Only runs when map becomes ready

  // ─── Clear Route ─────────────────────────────────────────────────────────────
  const clearRoute = useCallback(() => {
    if (routeLayerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(routeLayerRef.current)
      routeLayerRef.current = null
    }
    setActiveRouteInfo(null)
    setShowSteps(false)
  }, [])

  // ─── Manual Search Handler ───────────────────────────────────────────────────
  const handleManualSearch = useCallback((e) => {
    e.preventDefault()
    if (searchInput.trim()) {
      searchPOI(searchInput.trim())
    }
  }, [searchInput, searchPOI])

  // ─── Center on User Location ─────────────────────────────────────────────────
  const centerOnUser = useCallback(() => {
    if (gps.coords && mapInstanceRef.current) {
      const { lat, lon } = gps.coords
      mapInstanceRef.current.flyTo([lat, lon], 16, { duration: 1 })
    }
  }, [gps.coords])

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#0a0a0a' }}>
      {/* Radial gradient overlay for depth */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        background: 'radial-gradient(circle at 50% 50%, rgba(124,58,237,0.08) 0%, transparent 70%)',
        pointerEvents: 'none',
        zIndex: 1,
      }} />

      {/* Map Container — Dark background to prevent white flash */}
      <div ref={mapRef} style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        top: 0,
        left: 0,
        background: '#0a0a0a', // Dark background prevents white flash during tile loading
      }} />

      {/* Keyframe animations + Leaflet popup override (ISSUE 2) */}
      <style>{`
        /* Prevent white background flash */}
        .leaflet-container {
          background: #0a0a0a !important;
        }
        .leaflet-tile-pane {
          opacity: 1;
        }
        .leaflet-tile {
          opacity: 1 !important;
        }
        
        @keyframes marker-ring {
          0% { transform: translateX(-50%) scale(0.8); opacity: 0.9; }
          100% { transform: translateX(-50%) scale(2.2); opacity: 0; }
        }
        @keyframes you-pulse {
          0% { transform: translate(-50%,-50%) scale(0.8); opacity: 0.9; }
          100% { transform: translate(-50%,-50%) scale(1.5); opacity: 0; }
        }
        @keyframes you-ring {
          0% { transform: translate(-50%,-50%) scale(0.7); opacity: 0.8; }
          100% { transform: translate(-50%,-50%) scale(2); opacity: 0; }
        }
        @keyframes scan-line {
          0% { transform: translate(-50%, -50%) rotate(0deg); }
          100% { transform: translate(-50%, -50%) rotate(360deg); }
        }
        @keyframes pulse-ring-purple {
          0% { transform: scale(1); opacity: 1; }
          100% { transform: scale(3); opacity: 0; }
        }
        @keyframes route-dash {
          to { stroke-dashoffset: -20; }
        }
        @keyframes live-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
        /* Remove white Leaflet popup wrapper (ISSUE 2) */
        .leaflet-popup-content-wrapper {
          background: transparent !important;
          box-shadow: none !important;
          border: none !important;
          padding: 0 !important;
        }
        .leaflet-popup-tip-container {
          display: none !important;
        }
        .leaflet-popup-content {
          margin: 0 !important;
        }
      `}</style>

      {/* Idle Phase — Example Commands */}
      {phase === 'idle' && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          background: 'linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          pointerEvents: 'none',
        }}>
          <div style={{
            fontSize: 24,
            fontWeight: 600,
            color: '#a78bfa',
            marginBottom: 20,
            fontFamily: "'Orbitron', sans-serif",
            letterSpacing: '0.1em',
          }}>
            ALITA MAP
          </div>
          <div style={{
            fontSize: 13,
            color: '#94a3b8',
            textAlign: 'center',
            lineHeight: 1.8,
            fontFamily: "'Inter', sans-serif",
          }}>
            Try: "Alita, find nearest coffee shop"<br />
            "Alita, show my location"<br />
            "Alita, find petrol pump"
          </div>
        </div>
      )}

      {/* Locating Phase — Purple Animated Scan */}
      {phase === 'locating' && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          background: 'rgba(10, 10, 10, 0.85)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          pointerEvents: 'none',
        }}>
          <div style={{
            position: 'relative',
            width: 120,
            height: 120,
            marginBottom: 20,
          }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{
                position: 'absolute',
                width: '100%',
                height: '100%',
                border: '2px solid rgba(139,92,246,0.5)',
                borderRadius: '50%',
                animation: `pulse-ring-purple 2s ease-out infinite`,
                animationDelay: `${i * 0.6}s`,
                opacity: 0,
              }} />
            ))}
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 4,
              height: 60,
              background: 'linear-gradient(180deg, transparent 0%, #a78bfa 50%, transparent 100%)',
              animation: 'scan-line 2s linear infinite',
              transformOrigin: 'center 30px',
            }} />
          </div>
          <div style={{
            fontSize: 18,
            fontWeight: 600,
            color: '#a78bfa',
            fontFamily: "'Orbitron', sans-serif",
            letterSpacing: '0.15em',
          }}>
            ALITA — LOCATING
          </div>
        </div>
      )}

      {/* Error Toast */}
      {phase === 'error' && errorMsg && (
        <div style={{
          position: 'absolute',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1001,
          background: 'rgba(239, 68, 68, 0.9)',
          color: 'white',
          padding: '10px 20px',
          borderRadius: 8,
          fontSize: 13,
          fontWeight: 500,
          boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          fontFamily: "'Inter', sans-serif",
        }}>
          {errorMsg}
        </div>
      )}

      {/* Approximate Location Toast (ISSUE 1) */}
      {showApproxToast && (
        <div style={{
          position: 'absolute',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1001,
          background: 'rgba(245, 158, 11, 0.9)',
          color: 'white',
          padding: '8px 16px',
          borderRadius: 8,
          fontSize: 12,
          fontWeight: 500,
          fontFamily: "'Inter', sans-serif",
        }}>
          Using approximate location
        </div>
      )}

      {/* Live Scanning Indicator (ISSUE 6) */}
      {phase === 'locating' && (
        <div style={{
          position: 'absolute',
          top: 70,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1000,
          padding: '5px 14px',
          background: 'rgba(139,92,246,0.15)',
          border: '1px solid rgba(139,92,246,0.4)',
          borderRadius: 20,
          color: '#a78bfa',
          fontSize: 11,
          fontFamily: "'Inter',sans-serif",
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}>
          <span style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: '#a855f7',
            animation: 'live-blink 0.8s ease infinite',
            display: 'inline-block'
          }} />
          Scanning {searchRadius} area for {activeQuery}...
        </div>
      )}

      {/* Collapsible Search — Icon in top-left, expands on click */}
      {phase !== 'idle' && (
        <>
          {!searchExpanded ? (
            // Collapsed: Search icon button
            <button
              onClick={() => setSearchExpanded(true)}
              style={{
                position: 'absolute',
                top: 16,
                left: 16,
                zIndex: 1000,
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'rgba(15,10,30,0.85)',
                border: '1px solid rgba(139,92,246,0.3)',
                backdropFilter: 'blur(20px)',
                boxShadow: '0 4px 16px rgba(139,92,246,0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#a78bfa',
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(139,92,246,0.2)'
                e.currentTarget.style.transform = 'scale(1.05)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(15,10,30,0.85)'
                e.currentTarget.style.transform = 'scale(1)'
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
            </button>
          ) : (
            // Expanded: Full search bar
            <form onSubmit={handleManualSearch} style={{
              position: 'absolute',
              top: 16,
              left: 16,
              zIndex: 1000,
              display: 'flex',
              gap: 8,
              width: 'calc(100% - 32px)',
              maxWidth: 400,
              background: 'rgba(15,10,30,0.85)',
              border: '1px solid rgba(139,92,246,0.3)',
              borderRadius: 50,
              padding: '6px 6px 6px 16px',
              backdropFilter: 'blur(20px)',
              boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 20px rgba(139,92,246,0.1)',
            }}>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="nearest coffee shop or any place..."
                autoFocus
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: '#e2e8f0',
                  fontSize: 13,
                  fontFamily: "'Inter', sans-serif",
                }}
              />
              <button
                type="submit"
                style={{
                  padding: '8px 20px',
                  borderRadius: 50,
                  background: 'linear-gradient(135deg, #7c3aed, #a855f7)',
                  border: 'none',
                  color: 'white',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  letterSpacing: '0.05em',
                  boxShadow: '0 4px 15px rgba(139,92,246,0.5)',
                }}
              >
                FIND
              </button>
              <button
                type="button"
                onClick={() => setSearchExpanded(false)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  fontSize: 16,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ×
              </button>
            </form>
          )}
        </>
      )}

      {/* Distance Legend — Bottom Right (ISSUE 2) */}
      {phase === 'found' && results.length > 0 && (
        <div style={{
          position: 'absolute',
          bottom: 70,
          right: 16,
          zIndex: 1000,
          display: 'flex',
          gap: 10,
          padding: '6px 12px',
          background: 'rgba(15,10,30,0.85)',
          border: '1px solid rgba(139,92,246,0.2)',
          borderRadius: 20,
          backdropFilter: 'blur(16px)',
          fontSize: 10,
          color: '#94a3b8',
          alignItems: 'center',
        }}>
          <span style={{
            fontFamily: "'Orbitron',sans-serif",
            fontSize: 8,
            letterSpacing: '0.1em',
            color: '#7c3aed'
          }}>DISTANCE</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />
            &lt;1km
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b', display: 'inline-block' }} />
            1-3km
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#06b6d4', display: 'inline-block' }} />
            &gt;3km
          </span>
        </div>
      )}

      {/* Center on Me Button — Glowing Purple */}
      {gps.coords && phase !== 'idle' && (
        <button
          onClick={centerOnUser}
          style={{
            position: 'absolute',
            bottom: 24,
            right: 16,
            zIndex: 1000,
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, rgba(124,58,237,0.9), rgba(168,85,247,0.9))',
            border: '1px solid rgba(139,92,246,0.5)',
            boxShadow: '0 4px 20px rgba(139,92,246,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            color: 'white',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.boxShadow = '0 6px 30px rgba(139,92,246,0.8)'
            e.currentTarget.style.transform = 'scale(1.05)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.boxShadow = '0 4px 20px rgba(139,92,246,0.6)'
            e.currentTarget.style.transform = 'scale(1)'
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="2" x2="12" y2="6" />
            <line x1="12" y1="18" x2="12" y2="22" />
            <line x1="2" y1="12" x2="6" y2="12" />
            <line x1="18" y1="12" x2="22" y2="12" />
          </svg>
        </button>
      )}

      {/* GPS Denied Notice */}
      {gps.error === 'denied' && !gps.coords && (
        <div style={{
          position: 'absolute',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1001,
          background: 'rgba(239, 68, 68, 0.9)',
          color: 'white',
          padding: '8px 16px',
          borderRadius: 8,
          fontSize: 12,
          fontWeight: 500,
          fontFamily: "'Inter', sans-serif",
        }}>
          GPS permission denied — enable in browser settings
        </div>
      )}

      {/* GPS Unavailable Notice - only show if we don't have coords yet */}
      {gps.error === 'unavailable' && !gps.coords && (
        <div style={{
          position: 'absolute',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1001,
          background: 'rgba(245, 158, 11, 0.9)',
          color: 'white',
          padding: '8px 16px',
          borderRadius: 8,
          fontSize: 12,
          fontWeight: 500,
          fontFamily: "'Inter', sans-serif",
        }}>
          GPS signal unavailable — trying to locate...
        </div>
      )}

      {/* GPS Timeout Notice - only show if we don't have coords yet */}
      {gps.error === 'timeout' && !gps.coords && (
        <div style={{
          position: 'absolute',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1001,
          background: 'rgba(245, 158, 11, 0.9)',
          color: 'white',
          padding: '8px 16px',
          borderRadius: 8,
          fontSize: 12,
          fontWeight: 500,
          fontFamily: "'Inter', sans-serif",
        }}>
          Getting your location...
        </div>
      )}

      {/* Turn-by-Turn Navigation Panel (ISSUE 5) */}
      {activeRouteInfo && (
        <div style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 1001,
          background: 'rgba(15,10,30,0.96)',
          border: '1px solid rgba(139,92,246,0.3)',
          borderRadius: '16px 16px 0 0',
          backdropFilter: 'blur(20px)',
          padding: '12px 16px',
          maxHeight: showSteps ? '35vh' : '60px',
          overflow: 'hidden',
          transition: 'max-height 0.3s ease',
        }}>
          {/* Header row — always visible */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginBottom: showSteps ? 12 : 0
          }}>
            <span style={{ color: '#a78bfa', fontWeight: 700, fontSize: 13 }}>
              🗺️ {activeRouteInfo.name}
            </span>
            <span style={{ color: '#94a3b8' }}>|</span>
            <span style={{ color: '#e2e8f0', fontSize: 13 }}>
              🛣️ {activeRouteInfo.roadDist} km
            </span>
            <span style={{ color: '#94a3b8' }}>|</span>
            <span style={{ color: '#34d399', fontSize: 13 }}>
              ~{activeRouteInfo.duration} min
            </span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <button
                onClick={() => setShowSteps(s => !s)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 8,
                  background: 'rgba(139,92,246,0.2)',
                  border: '1px solid rgba(139,92,246,0.4)',
                  color: '#a78bfa',
                  fontSize: 11,
                  cursor: 'pointer'
                }}
              >
                {showSteps ? 'Hide' : 'Steps'}
              </button>
              <button
                onClick={clearRoute}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.15)',
                  background: 'transparent',
                  color: '#64748b',
                  cursor: 'pointer',
                  fontSize: 14
                }}
              >
                ×
              </button>
            </div>
          </div>

          {/* Turn-by-turn steps */}
          {showSteps && activeRouteInfo.steps && (
            <div style={{
              overflowY: 'auto',
              maxHeight: 'calc(35vh - 60px)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6
            }}>
              {activeRouteInfo.steps.map((step, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: i === 0 ? 'rgba(139,92,246,0.15)' : 'rgba(255,255,255,0.03)',
                    border: i === 0 ? '1px solid rgba(139,92,246,0.3)' : '1px solid transparent',
                  }}
                >
                  <span style={{ fontSize: 16, flexShrink: 0 }}>
                    {step.instruction === 'turn' && step.modifier === 'left' ? '↰' :
                     step.instruction === 'turn' && step.modifier === 'right' ? '↱' :
                     step.instruction === 'arrive' ? '📍' : '↑'}
                  </span>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: '#e2e8f0', fontSize: 12 }}>
                      {step.instruction === 'arrive'
                        ? `Arrive at ${activeRouteInfo.name}`
                        : `${step.instruction} ${step.modifier} onto ${step.name}`}
                    </div>
                    <div style={{ color: '#64748b', fontSize: 10 }}>
                      {step.distance}m · {step.duration} min
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}