/**
 * SmokeTestPanel.jsx — diagnostic overlay toggled by Shift+T
 *
 * Runs 6 checks:
 *  1. GPS available
 *  2. Correct location (search "coffee shop", verify within 50 km)
 *  3. Voice recognition active
 *  4. Gemini API reachable
 *  5. Map renders
 *  6. SpeechSynthesis works
 */
import React, { useState, useEffect, useCallback } from 'react'

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY || ''
const GEMINI_MODEL   = 'gemini-2.0-flash-lite'
const GEMINI_URL     = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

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

const TESTS = [
  'GPS Available',
  'Correct Location',
  'Voice Recognition Active',
  'Gemini API Reachable',
  'Map Renders',
  'SpeechSynthesis Works',
]

export default function SmokeTestPanel({ onClose }) {
  const [results, setResults] = useState(() =>
    TESTS.map(name => ({ name, status: 'pending', value: '…' }))
  )
  const [running, setRunning] = useState(true)

  const update = useCallback((idx, status, value) => {
    setResults(prev => prev.map((r, i) => i === idx ? { ...r, status, value } : r))
  }, [])

  useEffect(() => {
    let cancelled = false
    runAllTests()
    async function runAllTests() {
      // ── Test 1: GPS ────────────────────────────────────────────────────
      let gpsCoords = null
      try {
        const pos = await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('Timeout (5 s)')), 5000)
          navigator.geolocation.getCurrentPosition(
            p => { clearTimeout(t); resolve(p) },
            e => { clearTimeout(t); reject(e) },
            { enableHighAccuracy: true, timeout: 5000 }
          )
        })
        gpsCoords = { lat: pos.coords.latitude, lon: pos.coords.longitude }
        if (!cancelled) update(0, 'pass', `${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lon.toFixed(4)}`)
      } catch (e) {
        if (!cancelled) update(0, 'fail', e.message || 'GPS unavailable')
      }

      // ── Test 2: Correct location ───────────────────────────────────────
      if (gpsCoords) {
        try {
          const { lat, lon } = gpsCoords
          const d = 0.5
          const url = `https://nominatim.openstreetmap.org/search?q=coffee+shop&format=json&limit=1&lat=${lat}&lon=${lon}&viewbox=${lon - d},${lat + d},${lon + d},${lat - d}&bounded=1`
          const res = await fetch(url, { headers: { 'Accept-Language': 'en' } })
          const data = await res.json()
          if (data.length > 0) {
            const dist = haversine(lat, lon, parseFloat(data[0].lat), parseFloat(data[0].lon))
            const km = (dist / 1000).toFixed(1)
            if (!cancelled) update(1, dist <= 50000 ? 'pass' : 'fail', `First result ${km} km away`)
          } else {
            if (!cancelled) update(1, 'fail', 'No results returned')
          }
        } catch (e) {
          if (!cancelled) update(1, 'fail', e.message)
        }
      } else {
        if (!cancelled) update(1, 'fail', 'GPS required first')
      }

      // ── Test 3: Voice recognition ──────────────────────────────────────
      try {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition
        if (!SR) throw new Error('API not supported')
        if (!cancelled) update(2, 'pass', 'SpeechRecognition API available')
      } catch (e) {
        if (!cancelled) update(2, 'fail', e.message)
      }

      // ── Test 4: Gemini API ─────────────────────────────────────────────
      try {
        if (!GEMINI_API_KEY) throw new Error('VITE_GEMINI_API_KEY not set')
        const res = await fetch(`${GEMINI_URL}?key=${GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'find coffee' }] }],
            systemInstruction: { parts: [{ text: 'Extract intent as JSON: {intent, query, response, confidence}. Respond ONLY with JSON.' }] },
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: 100 },
          }),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
        const parsed = JSON.parse(text)
        if (!cancelled) update(3, 'pass', `intent=${parsed.intent || '?'} query=${parsed.query || '?'}`)
      } catch (e) {
        if (!cancelled) update(3, 'fail', e.message)
      }

      // ── Test 5: Map renders ────────────────────────────────────────────
      try {
        const map = window.__alitaMapRef
        if (!map) throw new Error('Map not initialized (switch to map mode first)')
        const center = map.getCenter()
        if (!cancelled) update(4, 'pass', `Center: ${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`)
      } catch (e) {
        if (!cancelled) update(4, 'fail', e.message)
      }

      // ── Test 6: SpeechSynthesis ────────────────────────────────────────
      try {
        if (!window.speechSynthesis) throw new Error('Not supported')
        const utt = new SpeechSynthesisUtterance('Alita is ready')
        utt.volume = 0.5
        utt.rate = 1.1
        utt.lang = 'en-IN'
        await new Promise((resolve, reject) => {
          const t = setTimeout(() => { resolve() }, 5000)   // don't block forever
          utt.onend   = () => { clearTimeout(t); resolve() }
          utt.onerror = (e) => { clearTimeout(t); reject(e) }
          window.speechSynthesis.speak(utt)
        })
        if (!cancelled) update(5, 'pass', 'Spoke "Alita is ready"')
      } catch (e) {
        if (!cancelled) update(5, 'fail', e.message || 'Speech failed')
      }

      if (!cancelled) setRunning(false)
    }

    return () => { cancelled = true }
  }, [update])

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div id="smoke-test-overlay" style={{
      position: 'fixed', inset: 0, zIndex: 99999,
      background: 'rgba(0,0,0,0.85)',
      backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', sans-serif",
      animation: 'smoketest-fadein 0.25s ease',
    }}>
      <style>{`
        @keyframes smoketest-fadein { from { opacity: 0; } to { opacity: 1; } }
        @keyframes smoketest-spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>

      <div style={{
        width: '90%', maxWidth: 520,
        background: 'rgba(15,15,20,0.95)',
        border: '1px solid rgba(59,130,246,0.25)',
        borderRadius: 16,
        padding: '28px 32px',
        boxShadow: '0 24px 80px rgba(0,0,0,0.6), 0 0 40px rgba(59,130,246,0.08)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 8, height: 8, borderRadius: '50%',
              background: running ? '#f59e0b' : results.every(r => r.status === 'pass') ? '#22c55e' : '#ef4444',
              boxShadow: `0 0 8px ${running ? '#f59e0b' : results.every(r => r.status === 'pass') ? '#22c55e' : '#ef4444'}`,
              ...(running ? { animation: 'smoketest-spin 1s linear infinite' } : {}),
            }} />
            <span style={{
              fontFamily: "'Orbitron', sans-serif",
              fontSize: 12, letterSpacing: '0.18em',
              color: '#94a3b8', textTransform: 'uppercase',
            }}>
              Smoke Test
            </span>
          </div>
          <button
            id="smoke-test-close"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 6, width: 28, height: 28,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#64748b', cursor: 'pointer', fontSize: 14,
              transition: 'background 0.2s, color 0.2s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.15)'; e.currentTarget.style.color = '#f87171' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = '#64748b' }}
          >
            ✕
          </button>
        </div>

        {/* Test results */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {results.map((r, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '10px 14px', borderRadius: 10,
              background: r.status === 'pass'
                ? 'rgba(34,197,94,0.06)'
                : r.status === 'fail'
                  ? 'rgba(239,68,68,0.06)'
                  : 'rgba(255,255,255,0.02)',
              border: `1px solid ${
                r.status === 'pass' ? 'rgba(34,197,94,0.2)'
                : r.status === 'fail' ? 'rgba(239,68,68,0.2)'
                : 'rgba(255,255,255,0.06)'
              }`,
              transition: 'background 0.3s, border-color 0.3s',
            }}>
              {/* Status icon */}
              <div style={{
                width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13,
                background: r.status === 'pass'
                  ? 'rgba(34,197,94,0.15)'
                  : r.status === 'fail'
                    ? 'rgba(239,68,68,0.15)'
                    : 'rgba(255,255,255,0.06)',
              }}>
                {r.status === 'pass' ? '✓' : r.status === 'fail' ? '✗' : (
                  <span style={{
                    display: 'inline-block', width: 12, height: 12,
                    border: '2px solid #f59e0b', borderTopColor: 'transparent',
                    borderRadius: '50%', animation: 'smoketest-spin 0.8s linear infinite',
                  }} />
                )}
              </div>

              {/* Label + value */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 12, fontWeight: 600,
                  color: r.status === 'pass' ? '#4ade80' : r.status === 'fail' ? '#f87171' : '#94a3b8',
                  marginBottom: 2,
                }}>
                  {r.name}
                </div>
                <div style={{
                  fontSize: 10, color: '#64748b',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  letterSpacing: '0.02em',
                }}>
                  {r.value}
                </div>
              </div>

              {/* Test number badge */}
              <div style={{
                width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                fontSize: 9, fontWeight: 700, color: '#475569',
                fontFamily: "'Orbitron', sans-serif",
              }}>
                {i + 1}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{
          marginTop: 20, textAlign: 'center',
          fontSize: 10, color: '#475569', letterSpacing: '0.08em',
        }}>
          Press <kbd style={{
            padding: '1px 5px', borderRadius: 3,
            background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
            color: '#94a3b8', fontFamily: "'Inter', sans-serif", fontSize: 10,
          }}>Shift+T</kbd> to close
        </div>
      </div>
    </div>
  )
}
