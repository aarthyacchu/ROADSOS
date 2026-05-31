/**
 * AccidentResponse.js
 * 
 * Accident detection and emergency response system with injury assessment
 * and hospital dispatch for Bengaluru region.
 */

import * as cocoSsd from '@tensorflow-models/coco-ssd'
import '@tensorflow/tfjs-backend-webgl'

// ─── Hospital Database (Bengaluru) ────────────────────────────────────────────
const HOSPITAL_DATABASE = {
  // Category 1 — Minor injuries, wounds, fainting
  minor: [
    {
      name: 'Manipal Northside Hospital',
      address: 'Malleshwaram, Bengaluru',
      lat: 13.0035,
      lon: 77.5710,
      phone: '+91-80-43489999',
      type: 'General Hospital',
      category: 'minor',
      distance: null,
    },
    {
      name: 'Columbia Asia Hospital',
      address: 'Hebbal, Bengaluru',
      lat: 13.0358,
      lon: 77.5970,
      phone: '+91-80-61226000',
      type: 'Multi-specialty Hospital',
      category: 'minor',
      distance: null,
    },
    {
      name: 'Sakra World Hospital',
      address: 'Devarabeesanahalli, Bengaluru',
      lat: 12.9698,
      lon: 77.6978,
      phone: '+91-80-49694969',
      type: 'General Hospital',
      category: 'minor',
      distance: null,
    },
  ],

  // Category 2 — Moderate injuries, fractures, unconscious
  moderate: [
    {
      name: 'St. John\'s Medical College Hospital',
      address: 'Sarjapur Road, Bengaluru',
      lat: 12.9352,
      lon: 77.6245,
      phone: '+91-80-22065000',
      type: 'Emergency Hospital',
      category: 'moderate',
      distance: null,
    },
    {
      name: 'Bowring & Lady Curzon Hospital',
      address: 'Shivajinagar, Bengaluru',
      lat: 12.9789,
      lon: 77.6011,
      phone: '+91-80-25548560',
      type: 'Emergency Hospital',
      category: 'moderate',
      distance: null,
    },
    {
      name: 'Narayana Health City',
      address: 'Bommasandra, Bengaluru',
      lat: 12.8395,
      lon: 77.6719,
      phone: '+91-80-71222222',
      type: 'Multi-specialty Hospital',
      category: 'moderate',
      distance: null,
    },
  ],

  // Category 3 — Critical, severe trauma, bleeding, life-threatening
  critical: [
    {
      name: 'Manipal Hospital (Trauma Centre)',
      address: 'HAL Airport Road, Bengaluru',
      lat: 12.9591,
      lon: 77.6487,
      phone: '+91-80-25023344',
      type: 'Trauma Centre',
      category: 'critical',
      distance: null,
    },
    {
      name: 'Victoria Hospital Trauma Centre',
      address: 'Fort Road, Bengaluru',
      lat: 12.9634,
      lon: 77.5755,
      phone: '+91-80-26701150',
      type: 'Trauma Centre',
      category: 'critical',
      distance: null,
    },
    {
      name: 'NIMHANS Trauma Centre',
      address: 'Hosur Road, Bengaluru',
      lat: 12.9403,
      lon: 77.5957,
      phone: '+91-80-46110007',
      type: 'Trauma Centre',
      category: 'critical',
      distance: null,
    },
  ],
}

// ─── Constants ────────────────────────────────────────────────────────────────
const MIN_PERSON_CONF = 0.5
const ALERT_COOLDOWN_MS = 15000

// Injury severity levels
const SEVERITY = {
  NONE: 'none',
  MINOR: 'minor',
  FAINTED: 'fainted',
  MODERATE: 'moderate',
  CRITICAL: 'critical',
}

// ─── Module State ─────────────────────────────────────────────────────────────
let model = null
let modelLoading = false
let lastAlertTime = 0
let currentIncident = null
let onIncidentRef = null

// ─── Load COCO-SSD Model ──────────────────────────────────────────────────────
async function ensureModel() {
  if (model) return model
  if (modelLoading) {
    await new Promise(r => setTimeout(r, 100))
    return ensureModel()
  }

  modelLoading = true
  console.info('[AccidentResponse] Loading COCO-SSD model...')
  model = await cocoSsd.load()
  console.info('[AccidentResponse] Model loaded ✓')
  modelLoading = false
  return model
}

// ─── Haversine Distance ───────────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// ─── Capture Frame from Video ─────────────────────────────────────────────────
function captureFrame(videoEl) {
  const canvas = document.createElement('canvas')
  canvas.width = videoEl.videoWidth || 640
  canvas.height = videoEl.videoHeight || 480
  const ctx = canvas.getContext('2d')
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height)
  return canvas
}

// ─── Analyze Frame for Injury Assessment ──────────────────────────────────────
async function analyzeFrame(canvas) {
  try {
    const m = await ensureModel()
    const predictions = await m.detect(canvas)
    const persons = predictions.filter(p => p.class === 'person' && p.score >= MIN_PERSON_CONF)

    if (persons.length === 0) {
      return {
        severity: SEVERITY.NONE,
        label: 'Driver Not Visible',
        description: 'Cannot assess injury — driver not in frame',
        hospitalCategory: 'moderate',
        icon: '❓',
        color: '#94a3b8',
      }
    }

    const person = persons[0]
    const [x, y, width, height] = person.bbox
    const ratio = width / height
    const frameH = canvas.height
    const bboxBottom = y + height
    const verticalPosition = bboxBottom / frameH

    // Decision logic based on posture
    if (ratio > 1.8) {
      return {
        severity: SEVERITY.CRITICAL,
        label: 'Critical Injury',
        description: 'Person appears to be lying flat — possible severe trauma',
        hospitalCategory: 'critical',
        icon: '🆘',
        color: '#dc2626',
        ratio,
        confidence: person.score,
      }
    }

    if (ratio > 1.2) {
      return {
        severity: SEVERITY.MODERATE,
        label: 'Moderate Injury',
        description: 'Person appears slumped — possible fracture or unconscious',
        hospitalCategory: 'moderate',
        icon: '🚨',
        color: '#ef4444',
        ratio,
        confidence: person.score,
      }
    }

    if (verticalPosition > 0.85 && ratio > 0.8) {
      return {
        severity: SEVERITY.FAINTED,
        label: 'Fainted / Collapsed',
        description: 'Person may have fainted — needs immediate assessment',
        hospitalCategory: 'minor',
        icon: '😵',
        color: '#f59e0b',
        ratio,
        confidence: person.score,
      }
    }

    if (ratio < 0.6) {
      return {
        severity: SEVERITY.MINOR,
        label: 'Minor Injury',
        description: 'Person appears upright — possible minor wound or shock',
        hospitalCategory: 'minor',
        icon: '🩹',
        color: '#22c55e',
        ratio,
        confidence: person.score,
      }
    }

    return {
      severity: SEVERITY.MODERATE,
      label: 'Injury Detected',
      description: 'Injury detected — sending for emergency assessment',
      hospitalCategory: 'moderate',
      icon: '⚠️',
      color: '#f59e0b',
      ratio,
      confidence: person.score,
    }
  } catch (e) {
    console.error('[AccidentResponse] Frame analysis error:', e)
    return {
      severity: SEVERITY.MODERATE,
      label: 'Assessment Failed',
      description: 'Could not assess injury — dispatching moderate response',
      hospitalCategory: 'moderate',
      icon: '⚠️',
      color: '#f59e0b',
    }
  }
}

// ─── Find Nearby Hospitals ────────────────────────────────────────────────────
async function findNearbyHospitals(lat, lon, hospitalCategory) {
  const pool = HOSPITAL_DATABASE[hospitalCategory] || HOSPITAL_DATABASE.moderate
  return pool
    .map(h => ({
      ...h,
      distance: haversine(lat, lon, h.lat, h.lon),
      travelTime: `~${Math.round(haversine(lat, lon, h.lat, h.lon) / 0.4)} min`,
    }))
    .sort((a, b) => a.distance - b.distance)
}

// ─── Process Incident ─────────────────────────────────────────────────────────
async function processIncident(frontVideoEl, gpsCoords) {
  if (!frontVideoEl) return

  try {
    const canvas = captureFrame(frontVideoEl)
    const analysis = await analyzeFrame(canvas)

    // Use real GPS if available, fallback to Bengaluru centre
    const location = gpsCoords?.lat ? gpsCoords : { lat: 12.9716, lon: 77.5946 }

    const hospitals = await findNearbyHospitals(
      location.lat,
      location.lon,
      analysis.hospitalCategory
    )

    const hospital = hospitals[0]
    if (!hospital) throw new Error('No hospitals found')

    const incident = {
      timestamp: new Date().toISOString(),
      severity: analysis.severity,
      label: analysis.label,
      description: analysis.description,
      icon: analysis.icon,
      color: analysis.color,
      location,
      hospital,
      allHospitals: hospitals.slice(0, 3),
      analysis,
    }

    currentIncident = incident
    onIncidentRef?.(incident)
    return incident
  } catch (e) {
    console.error('[AccidentResponse] Incident processing failed:', e)
    const fallback = {
      timestamp: new Date().toISOString(),
      severity: SEVERITY.MODERATE,
      label: 'Accident Detected',
      description: 'Emergency response activated',
      icon: '🚨',
      color: '#ef4444',
      location: gpsCoords || { lat: 12.9716, lon: 77.5946 },
      hospital: HOSPITAL_DATABASE.moderate[0],
      allHospitals: HOSPITAL_DATABASE.moderate,
    }
    currentIncident = fallback
    onIncidentRef?.(fallback)
    return fallback
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────
const AccidentResponse = {
  async init() {
    await ensureModel()
  },

  setOnIncident(callback) {
    onIncidentRef = callback
  },

  async triggerManualSOS(frontVideoEl, getGPS) {
    console.info('[AccidentResponse] Manual SOS triggered')
    const gps = typeof getGPS === 'function' ? getGPS() : null
    return await processIncident(frontVideoEl, gps)
  },

  async detectAccident(frontVideoEl, getGPS) {
    const now = Date.now()
    if (now - lastAlertTime < ALERT_COOLDOWN_MS) return null

    const gps = typeof getGPS === 'function' ? getGPS() : null
    const incident = await processIncident(frontVideoEl, gps)

    if (incident && incident.severity !== SEVERITY.NONE) {
      lastAlertTime = now
      return incident
    }

    return null
  },

  getLastIncident() {
    return currentIncident
  },

  cancelAlert() {
    console.info('[AccidentResponse] Alert cancelled')
    currentIncident = null
  },
}

export default AccidentResponse
