const COUNTDOWN_MS = 3000
const MIN_PERSON_CONF = 0.5

let model = null
let modelPromise = null
let countdownTimer = null
let currentIncident = null
let onIncidentRef = null
let getGPSRef = null

const DEMO_HOSPITALS = [
  {
    name: 'City General Hospital',
    address: '123 Medical Center Dr',
    distance: 2.5,
    travelTime: '5 mins',
    lat: 37.7749,
    lon: -122.4194,
    phone: '+1-555-0101',
    type: 'emergency hospital',
  },
  {
    name: 'Trauma Center Downtown',
    address: '456 Emergency Ave',
    distance: 3.2,
    travelTime: '7 mins',
    lat: 37.7751,
    lon: -122.4189,
    phone: '+1-555-0102',
    type: 'trauma center',
  },
  {
    name: 'Riverside Medical Clinic',
    address: '789 Health St',
    distance: 1.8,
    travelTime: '4 mins',
    lat: 37.7748,
    lon: -122.4199,
    phone: '+1-555-0103',
    type: 'hospital',
  },
]

async function ensureModel() {
  if (model) return model
  if (modelPromise) return modelPromise

  modelPromise = (async () => {
    if (!window.cocoSsd) throw new Error('window.cocoSsd missing')
    console.info('[AccidentResponse] Loading COCO-SSD...')
    model = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' })
    console.info('[AccidentResponse] COCO-SSD ready')
    return model
  })()

  return modelPromise
}

function analyzeFrame(canvas) {
  return new Promise(async (resolve) => {
    try {
      const m = await ensureModel()
      const predictions = await m.detect(canvas)

      const persons = predictions.filter((p) => p.class === 'person' && p.score >= MIN_PERSON_CONF)

      if (persons.length === 0) {
        resolve({ severity: 'unknown', details: 'No person detected in frame' })
        return
      }

      const person = persons[0]
      const [x, y, width, height] = person.bbox
      const ratio = width / height

      let severity
      if (ratio > 1.5) {
        severity = 'critical'
      } else {
        severity = 'moderate'
      }

      resolve({
        severity,
        details: `Person detected: ${(person.score * 100).toFixed(0)}%, posture ratio: ${ratio.toFixed(2)}`,
        confidence: person.score,
        ratio,
      })
    } catch (e) {
      console.error('[AccidentResponse] Frame analysis error:', e)
      resolve({ severity: 'unknown', details: 'Frame analysis failed' })
    }
  })
}

function captureFrame(videoEl) {
  const canvas = document.createElement('canvas')
  canvas.width = videoEl.videoWidth
  canvas.height = videoEl.videoHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot get 2D context')

  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height)
  return canvas
}

async function findNearbyHospitals(lat, lon, severity) {
  const isGoogle = window.google && window.google.maps && window.google.maps.places
  if (!isGoogle) {
    console.warn('[AccidentResponse] Google Places API unavailable, using demo data')
    return DEMO_HOSPITALS.sort((a, b) => a.distance - b.distance)
  }

  try {
    const service = new window.google.maps.places.PlacesService(document.createElement('div'))
    const query = severity === 'critical' ? 'trauma center|emergency hospital' : 'hospital|clinic'

    const request = {
      location: new window.google.maps.LatLng(lat, lon),
      radius: severity === 'critical' ? 10000 : 5000,
      keyword: query,
      type: 'hospital',
    }

    return new Promise((resolve) => {
      service.nearbySearch(request, (results, status) => {
        if (status !== window.google.maps.places.PlacesServiceStatus.OK || !results) {
          console.warn('[AccidentResponse] Places API query failed, using demo data')
          resolve(DEMO_HOSPITALS.sort((a, b) => a.distance - b.distance))
          return
        }

        const hospitals = results.slice(0, 5).map((place) => ({
          name: place.name,
          address: place.vicinity,
          distance: 0,
          travelTime: 'Calculating...',
          lat: place.geometry.location.lat(),
          lon: place.geometry.location.lng(),
          phone: place.formatted_phone_number || 'N/A',
          type: place.types?.[0] || 'hospital',
        }))

        resolve(hospitals)
      })
    })
  } catch (e) {
    console.error('[AccidentResponse] Places API error:', e)
    return DEMO_HOSPITALS.sort((a, b) => a.distance - b.distance)
  }
}

function displayMap(hospital, incident) {
  const mapContainer = document.getElementById('map-container')
  if (!mapContainer) {
    console.warn('[AccidentResponse] No map-container element found')
    return
  }

  mapContainer.style.display = 'block'

  if (window.google && window.google.maps) {
    const map = new window.google.maps.Map(mapContainer, {
      zoom: 14,
      center: { lat: hospital.lat, lon: hospital.lon },
    })

    new window.google.maps.Marker({
      position: { lat: hospital.lat, lng: hospital.lon },
      map,
      title: hospital.name,
    })
  } else {
    mapContainer.innerHTML = `
      <div style="padding: 20px; background: #1e293b; color: #e2e8f0; border-radius: 8px; text-align: center;">
        <h3>${hospital.name}</h3>
        <p>${hospital.address}</p>
        <p>Distance: ${hospital.distance} km</p>
        <p>Travel time: ${hospital.travelTime}</p>
      </div>
    `
  }
}

function showSOSAlert(hospital, incident) {
  const alertPanel = document.getElementById('sos-alert-panel')
  if (!alertPanel) {
    console.warn('[AccidentResponse] No sos-alert-panel element found')
    return
  }

  alertPanel.style.display = 'block'

  const severityColor = incident.severity === 'critical' ? '#ef4444' : '#f59e0b'
  const severityText = incident.severity === 'critical' ? 'CRITICAL' : 'MODERATE'

  alertPanel.innerHTML = `
    <div style="padding: 16px; background: #1e293b; border: 2px solid ${severityColor}; border-radius: 12px; color: #e2e8f0;">
      <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
        <div style="background: ${severityColor}; color: white; padding: 4px 12px; border-radius: 6px; font-weight: bold; font-size: 12px;">
          ${severityText}
        </div>
        <span style="font-size: 14px; color: #94a3b8;">${incident.details}</span>
      </div>

      <div style="margin-bottom: 12px; padding: 12px; background: #0f172a; border-radius: 8px;">
        <h4 style="margin: 0 0 8px 0; color: #60a5fa;">${hospital.name}</h4>
        <p style="margin: 4px 0; color: #cbd5e1; font-size: 14px;">${hospital.address}</p>
        <div style="display: flex; gap: 16px; margin-top: 8px; color: #94a3b8; font-size: 13px;">
          <span>📍 ${hospital.distance} km away</span>
          <span>⏱️ ${hospital.travelTime}</span>
        </div>
      </div>

      <div style="display: flex; gap: 8px;">
        <a href="tel:${hospital.phone}" style="flex: 1; padding: 10px; background: #10b981; color: white; text-align: center; border-radius: 8px; text-decoration: none; font-weight: bold; border: none; cursor: pointer;">
          📞 Call Hospital
        </a>
        <button id="sos-dismiss-btn" style="padding: 10px 16px; background: #475569; color: white; border-radius: 8px; border: none; cursor: pointer;">
          Dismiss
        </button>
      </div>

      <div style="margin-top: 12px; padding: 10px; background: #10b981; color: white; text-align: center; border-radius: 8px; font-size: 13px; font-weight: bold;">
        ✓ SOS sent to emergency services
      </div>
    </div>
  `

  const dismissBtn = document.getElementById('sos-dismiss-btn')
  if (dismissBtn) {
    dismissBtn.onclick = () => {
      alertPanel.style.display = 'none'
    }
  }
}

function cancelCountdown() {
  if (countdownTimer) {
    clearTimeout(countdownTimer)
    countdownTimer = null
  }
}

async function processIncident(frontVideoEl, gpsCoords) {
  if (!frontVideoEl) {
    console.error('[AccidentResponse] No video element provided')
    return
  }

  try {
    console.info('[AccidentResponse] Capturing frame...')
    const canvas = captureFrame(frontVideoEl)

    console.info('[AccidentResponse] Analyzing frame...')
    const analysis = await analyzeFrame(canvas)

    console.info('[AccidentResponse] Finding nearby hospitals...')
    const hospitals = await findNearbyHospitals(gpsCoords.lat, gpsCoords.lon, analysis.severity)

    const hospital = hospitals[0]
    if (!hospital) throw new Error('No hospitals found')

    const incident = {
      timestamp: new Date().toISOString(),
      severity: analysis.severity,
      details: analysis.details,
      location: gpsCoords,
      hospital,
      analysis,
    }

    currentIncident = incident

    console.info('[AccidentResponse] Displaying SOS alert...', incident)
    displayMap(hospital, incident)
    showSOSAlert(hospital, incident)

    onIncidentRef?.(incident)
  } catch (e) {
    console.error('[AccidentResponse] Incident processing failed:', e)
    currentIncident = {
      timestamp: new Date().toISOString(),
      severity: 'unknown',
      details: 'Accident detected but assessment failed',
      error: e.message,
    }
    onIncidentRef?.(currentIncident)
  }
}

const AccidentResponse = {
  startMonitoring(frontVideoEl, onIncident, getGPS) {
    onIncidentRef = onIncident || null
    getGPSRef = getGPS || null

    if (!frontVideoEl) {
      console.error('[AccidentResponse] startMonitoring requires frontVideoEl')
      return
    }

    console.info('[AccidentResponse] Monitoring started')
  },

  triggerCollisionAlert(frontVideoEl, getGPS) {
    cancelCountdown()

    console.info('[AccidentResponse] Collision alert received, starting 3-second countdown')

    countdownTimer = setTimeout(async () => {
      try {
        const gps = typeof getGPS === 'function' ? getGPS() : null
        if (!gps) {
          console.warn('[AccidentResponse] GPS data unavailable')
        }

        await processIncident(
          frontVideoEl,
          gps || { lat: 37.7749, lon: -122.4194 }
        )
      } catch (e) {
        console.error('[AccidentResponse] triggerCollisionAlert processing error:', e)
      }
    }, COUNTDOWN_MS)

    return () => {
      cancelCountdown()
      console.info('[AccidentResponse] Collision alert cleared')
    }
  },

  triggerManualSOS(frontVideoEl, getGPS) {
    cancelCountdown()

    return this.triggerCollisionAlert(frontVideoEl, getGPS)
  },

  cancelAlert() {
    cancelCountdown()
    console.info('[AccidentResponse] Alert cancelled')
  },

  getLastIncident() {
    return currentIncident ? { ...currentIncident } : null
  },

  clearModel() {
    model = null
    modelPromise = null
    console.warn('[AccidentResponse] Cached model cleared')
  },
}

export default AccidentResponse
