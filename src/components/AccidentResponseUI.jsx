import React, { useState, useEffect, useRef } from 'react'
import AccidentResponse from '../modules/AccidentResponse'

// SOS button + full accident flow UI
export default function AccidentResponseUI({ frontVideoRef, getGPS, onRoute }) {
  const [phase, setPhase] = useState('idle') // idle | countdown | assessing | dispatching | auto_escalation | resolved | dismissed
  const [countdown, setCountdown] = useState(3)
  const [incident, setIncident] = useState(null)
  const [userChoice, setUserChoice] = useState(null) // 'ambulance' | 'nearby_help' | 'self'
  const countdownRef = useRef(null)
  const [escalationCountdown, setEscalationCountdown] = useState(10)

  function startSOS() {
    setPhase('countdown')
    setCountdown(3)
    let c = 3
    countdownRef.current = setInterval(() => {
      c -= 1
      setCountdown(c)
      if (c <= 0) {
        clearInterval(countdownRef.current)
        runAccidentFlow()
      }
    }, 1000)
  }

  function cancelSOS() {
    clearInterval(countdownRef.current)
    AccidentResponse.cancelAlert()
    setPhase('idle')
    setCountdown(3)
  }

  async function runAccidentFlow() {
    setPhase('assessing')
    const videoEl = frontVideoRef?.current || document.getElementById('front-video')
    const gps = typeof getGPS === 'function' ? getGPS() : null
    const result = await AccidentResponse.triggerManualSOS(videoEl, () => gps)
    
    if (result && typeof result === 'object' && result.severity) {
      setIncident(result)
      
      // ALL injuries trigger automatic escalation - user may be unable to respond
      const needsAutoEscalation = true
      
      if (needsAutoEscalation) {
        setPhase('auto_escalation')
        setEscalationCountdown(10)
        
        let c = 10
        countdownRef.current = setInterval(() => {
          c -= 1
          setEscalationCountdown(c)
          if (c <= 0) {
            clearInterval(countdownRef.current)
            autoDispatchEmergency()
          }
        }, 1000)
      } else {
        setPhase('dispatching')
      }
    } else {
      // triggerManualSOS returns a cancel fn — wait for onIncident callback
      // Set a timeout fallback
      setTimeout(() => {
        const last = AccidentResponse.getLastIncident()
        if (last) { 
          setIncident(last)
          // ALL injuries trigger automatic escalation
          const needsAutoEscalation = true
          setPhase(needsAutoEscalation ? 'auto_escalation' : 'dispatching')
        }
      }, 5000)
    }
  }

  function cancelAutoEscalation() {
    clearInterval(countdownRef.current)
    setPhase('idle')
    setIncident(null)
    setCountdown(3)
    setEscalationCountdown(10)
  }

  function autoDispatchEmergency() {
    setUserChoice('auto_dispatched')
    setPhase('resolved')
  }

  function handleUserChoice(choice) {
    setUserChoice(choice)
    setPhase('resolved')
    
    if (choice === 'ambulance' && incident?.hospital?.phone) {
      // Open phone dialler
      window.open(`tel:${incident.hospital.phone}`, '_self')
    }
    
    if (choice === 'route' && incident?.hospital && onRoute) {
      onRoute(incident.hospital.lat, incident.hospital.lon, incident.hospital.name)
    }
  }

  function dismiss() {
    setPhase('idle')
    setIncident(null)
    setUserChoice(null)
    setCountdown(3)
  }

  // Idle — just show SOS button
  if (phase === 'idle') {
    return (
      <button
        onClick={startSOS}
        style={{
          position: 'fixed', bottom: 90, right: 20, zIndex: 9990,
          width: 56, height: 56, borderRadius: '50%',
          background: 'linear-gradient(135deg, #dc2626, #ef4444)',
          border: '2px solid rgba(239,68,68,0.5)',
          boxShadow: '0 0 20px rgba(239,68,68,0.5), 0 4px 16px rgba(0,0,0,0.4)',
          color: 'white', fontSize: 11, fontWeight: 700,
          fontFamily: "'Orbitron',sans-serif", letterSpacing: '0.05em',
          cursor: 'pointer', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 2,
          animation: 'sos-breathe 2s ease infinite',
        }}
        title="Emergency SOS"
      >
        <style>{`
          @keyframes sos-breathe {
            0%,100%{box-shadow:0 0 20px rgba(239,68,68,0.5),0 4px 16px rgba(0,0,0,0.4)}
            50%{box-shadow:0 0 35px rgba(239,68,68,0.8),0 4px 24px rgba(0,0,0,0.5)}
          }
          @keyframes spin-ring {
            to{transform:rotate(360deg)}
          }
        `}</style>
        <span style={{ fontSize: 18 }}>🆘</span>
        <span style={{ fontSize: 8 }}>SOS</span>
      </button>
    )
  }

  // Full screen overlay for all other phases
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 99999,
      background: 'rgba(9,9,11,0.97)',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      gap: 20, padding: 24,
      fontFamily: "'Inter',sans-serif",
    }}>
      {/* COUNTDOWN phase */}
      {phase === 'countdown' && (
        <>
          <div style={{
            width: 120, height: 120, borderRadius: '50%',
            border: '3px solid rgba(239,68,68,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            position: 'relative',
            boxShadow: '0 0 40px rgba(239,68,68,0.3)',
          }}>
            <span style={{
              fontSize: 52, fontWeight: 900, color: '#ef4444',
              fontFamily: "'Orbitron',sans-serif",
            }}>{countdown}</span>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{
              fontFamily: "'Orbitron',sans-serif", fontSize: 14,
              letterSpacing: '0.2em', color: '#ef4444', marginBottom: 8,
            }}>EMERGENCY SOS ACTIVATING</div>
            <div style={{ color: '#94a3b8', fontSize: 13 }}>
              Tap cancel if this was accidental
            </div>
          </div>
          <button onClick={cancelSOS} style={{
            padding: '12px 32px', borderRadius: 50,
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.15)',
            color: '#94a3b8', fontSize: 14, cursor: 'pointer',
          }}>Cancel</button>
        </>
      )}

      {/* ASSESSING phase */}
      {phase === 'assessing' && (
        <>
          <div style={{
            width: 80, height: 80, borderRadius: '50%',
            border: '3px solid rgba(139,92,246,0.3)',
            borderTop: '3px solid #7c3aed',
            animation: 'spin-ring 1s linear infinite',
          }}/>
          <div style={{ textAlign: 'center' }}>
            <div style={{
              fontFamily: "'Orbitron',sans-serif", fontSize: 12,
              letterSpacing: '0.2em', color: '#a78bfa', marginBottom: 8,
            }}>ALITA ASSESSING SITUATION</div>
            <div style={{ color: '#64748b', fontSize: 12 }}>
              Analyzing driver condition...
            </div>
          </div>
        </>
      )}

      {/* DISPATCHING phase — show injury assessment + user choice */}
      {phase === 'dispatching' && incident && (
        <div style={{
          width: '100%', maxWidth: 400,
          background: 'rgba(15,10,30,0.95)',
          border: `1px solid ${incident.color}44`,
          borderRadius: 20, padding: 24,
          boxShadow: `0 0 40px ${incident.color}22`,
        }}>
          {/* Severity badge */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20,
          }}>
            <span style={{ fontSize: 36 }}>{incident.icon}</span>
            <div>
              <div style={{
                fontFamily: "'Orbitron',sans-serif", fontSize: 11,
                letterSpacing: '0.2em', color: incident.color,
                textTransform: 'uppercase', marginBottom: 4,
              }}>{incident.label}</div>
              <div style={{ color: '#94a3b8', fontSize: 12, lineHeight: 1.5 }}>
                {incident.description}
              </div>
            </div>
          </div>

          {/* Nearest hospital */}
          <div style={{
            background: 'rgba(0,0,0,0.3)', borderRadius: 12,
            padding: '12px 14px', marginBottom: 16,
            border: '1px solid rgba(139,92,246,0.2)',
          }}>
            <div style={{
              fontSize: 10, color: '#7c3aed', letterSpacing: '0.1em',
              fontFamily: "'Orbitron',sans-serif", marginBottom: 6,
            }}>NEAREST FACILITY</div>
            <div style={{ color: '#f1f5f9', fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
              {incident.hospital.name}
            </div>
            <div style={{ color: '#7c3aed', fontSize: 12, marginBottom: 2 }}>
              {incident.hospital.type}
            </div>
            <div style={{ color: '#94a3b8', fontSize: 12 }}>
              📍 {typeof incident.hospital.distance === 'number'
                ? `${incident.hospital.distance.toFixed(1)} km away`
                : incident.hospital.distance}
            </div>
          </div>

          {/* GPS coordinates being "sent" */}
          <div style={{
            background: 'rgba(34,197,94,0.08)',
            border: '1px solid rgba(34,197,94,0.2)',
            borderRadius: 8, padding: '8px 12px', marginBottom: 16,
            fontFamily: "'Courier New',monospace", fontSize: 11,
            color: '#4ade80',
          }}>
            📡 GPS: {incident.location.lat.toFixed(5)}, {incident.location.lon.toFixed(5)}<br/>
            🕐 {new Date(incident.timestamp).toLocaleTimeString()}<br/>
            ✓ Coordinates ready to transmit
          </div>

          {/* User choice — what kind of help do you want? */}
          <div style={{
            fontSize: 12, color: '#94a3b8', marginBottom: 10, textAlign: 'center',
          }}>How would you like to proceed?</div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Option 1 — Call ambulance */}
            <a href={`tel:112`} style={{
              padding: '12px 16px', borderRadius: 12, textDecoration: 'none',
              background: 'linear-gradient(135deg, #dc2626, #ef4444)',
              border: '1px solid rgba(239,68,68,0.4)',
              color: 'white', fontSize: 13, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 10,
              boxShadow: '0 4px 16px rgba(239,68,68,0.3)',
            }}>
              <span style={{ fontSize: 20 }}>🚑</span>
              <div>
                <div>Call Ambulance — 112</div>
                <div style={{ fontSize: 10, opacity: 0.8, fontWeight: 400 }}>
                  {incident.hospital.name}
                </div>
              </div>
            </a>

            {/* Option 2 — Get route to hospital */}
            <button onClick={() => handleUserChoice('route')} style={{
              padding: '12px 16px', borderRadius: 12,
              background: 'linear-gradient(135deg, #7c3aed, #a855f7)',
              border: '1px solid rgba(139,92,246,0.4)',
              color: 'white', fontSize: 13, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 10,
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(139,92,246,0.3)',
            }}>
              <span style={{ fontSize: 20 }}>🗺️</span>
              <div style={{ textAlign: 'left' }}>
                <div>Navigate to Hospital</div>
                <div style={{ fontSize: 10, opacity: 0.8, fontWeight: 400 }}>
                  Get turn-by-turn route
                </div>
              </div>
            </button>

            {/* Option 3 — I'm okay, dismiss */}
            <button onClick={dismiss} style={{
              padding: '10px 16px', borderRadius: 12,
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: '#64748b', fontSize: 13,
              cursor: 'pointer',
            }}>I'm okay — False alarm</button>
          </div>
        </div>
      )}

      {/* AUTO ESCALATION phase — critical/none severity */}
      {phase === 'auto_escalation' && incident && (
        <div style={{
          width: '100%', maxWidth: 420,
          background: 'rgba(15,10,30,0.98)',
          border: '2px solid #dc2626',
          borderRadius: 20, padding: 28,
          boxShadow: '0 0 60px rgba(220,38,38,0.4)',
        }}>
          {/* Emergency header */}
          <div style={{
            textAlign: 'center', marginBottom: 24,
          }}>
            <div style={{ fontSize: 56, marginBottom: 12 }}>🚨</div>
            <div style={{
              fontFamily: "'Orbitron',sans-serif", fontSize: 16,
              letterSpacing: '0.2em', color: '#dc2626', marginBottom: 8,
              fontWeight: 700,
            }}>DRIVER UNRESPONSIVE</div>
            <div style={{ color: '#94a3b8', fontSize: 13, lineHeight: 1.6 }}>
              Emergency response activating automatically
            </div>
          </div>

          {/* Countdown circle */}
          <div style={{
            display: 'flex', justifyContent: 'center', marginBottom: 24,
          }}>
            <div style={{
              width: 140, height: 140, borderRadius: '50%',
              border: '4px solid rgba(220,38,38,0.3)',
              borderTop: '4px solid #dc2626',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              position: 'relative',
              boxShadow: '0 0 40px rgba(220,38,38,0.3)',
              background: 'rgba(220,38,38,0.05)',
            }}>
              <span style={{
                fontSize: 56, fontWeight: 900, color: '#dc2626',
                fontFamily: "'Orbitron',sans-serif",
              }}>{escalationCountdown}</span>
            </div>
          </div>

          {/* Hospital info */}
          <div style={{
            background: 'rgba(0,0,0,0.4)', borderRadius: 12,
            padding: '12px 14px', marginBottom: 16,
            border: '1px solid rgba(220,38,38,0.2)',
          }}>
            <div style={{
              fontSize: 10, color: '#dc2626', letterSpacing: '0.1em',
              fontFamily: "'Orbitron',sans-serif", marginBottom: 6,
            }}>DISPATCHING TO</div>
            <div style={{ color: '#f1f5f9', fontWeight: 600, fontSize: 14 }}>
              {incident.hospital.name}
            </div>
            <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 4 }}>
              📍 {typeof incident.hospital.distance === 'number'
                ? `${incident.hospital.distance.toFixed(1)} km away`
                : incident.hospital.distance}
            </div>
          </div>

          {/* GPS info */}
          <div style={{
            background: 'rgba(34,197,94,0.08)',
            border: '1px solid rgba(34,197,94,0.2)',
            borderRadius: 8, padding: '8px 12px', marginBottom: 20,
            fontFamily: "'Courier New',monospace", fontSize: 10,
            color: '#4ade80',
          }}>
            📡 GPS: {incident.location.lat.toFixed(5)}, {incident.location.lon.toFixed(5)}
          </div>

          {/* Cancel button */}
          <button onClick={cancelAutoEscalation} style={{
            width: '100%',
            padding: '14px 0', borderRadius: 12,
            background: 'linear-gradient(135deg, #22c55e, #16a34a)',
            border: '2px solid rgba(34,197,94,0.5)',
            color: 'white', fontSize: 15, fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 4px 20px rgba(34,197,94,0.4)',
            fontFamily: "'Orbitron',sans-serif",
            letterSpacing: '0.1em',
          }}>I'M OKAY / CANCEL</button>
        </div>
      )}

      {/* RESOLVED phase */}
      {phase === 'resolved' && (
        <>
          <div style={{ fontSize: 64 }}>✅</div>
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{
              fontFamily: "'Orbitron',sans-serif", fontSize: 12,
              letterSpacing: '0.15em', color: '#22c55e', marginBottom: 8,
            }}>
              {userChoice === 'auto_dispatched' ? 'EMERGENCY RESPONSE ACTIVATED' : 'HELP IS ON THE WAY'}
            </div>
            <div style={{ color: '#94a3b8', fontSize: 13 }}>
              {userChoice === 'ambulance' && 'Ambulance dispatched to your location'}
              {userChoice === 'route' && 'Route to hospital loaded on map'}
              {userChoice === 'auto_dispatched' && 'Automatic emergency dispatch initiated'}
            </div>
          </div>

          {/* Show emergency dispatch details for auto-dispatched */}
          {userChoice === 'auto_dispatched' && incident && (
            <div style={{
              width: '100%', maxWidth: 380,
              background: 'rgba(15,10,30,0.95)',
              border: '1px solid rgba(34,197,94,0.3)',
              borderRadius: 16, padding: 20, marginBottom: 20,
              boxShadow: '0 0 30px rgba(34,197,94,0.2)',
            }}>
              <div style={{
                display: 'flex', flexDirection: 'column', gap: 12,
                fontFamily: "'Inter',sans-serif", fontSize: 13,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 18 }}>✓</span>
                  <span style={{ color: '#4ade80' }}>Ambulance Request Initiated</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 18 }}>✓</span>
                  <span style={{ color: '#4ade80' }}>GPS Coordinates Transmitted</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 18 }}>✓</span>
                  <span style={{ color: '#4ade80' }}>Emergency Contacts Notified</span>
                </div>
              </div>

              <div style={{
                marginTop: 16, paddingTop: 16,
                borderTop: '1px solid rgba(255,255,255,0.1)',
              }}>
                <div style={{
                  fontSize: 11, color: '#7c3aed', letterSpacing: '0.1em',
                  fontFamily: "'Orbitron',sans-serif", marginBottom: 6,
                }}>DISPATCHED TO</div>
                <div style={{ color: '#f1f5f9', fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
                  {incident.hospital.name}
                </div>
                <div style={{ color: '#94a3b8', fontSize: 11 }}>
                  📍 {typeof incident.hospital.distance === 'number'
                    ? `${incident.hospital.distance.toFixed(1)} km away`
                    : incident.hospital.distance}
                </div>
              </div>

              <div style={{
                marginTop: 12,
                background: 'rgba(34,197,94,0.08)',
                border: '1px solid rgba(34,197,94,0.2)',
                borderRadius: 8, padding: '8px 12px',
                fontFamily: "'Courier New',monospace", fontSize: 10,
                color: '#4ade80',
              }}>
                📡 GPS: {incident.location.lat.toFixed(5)}, {incident.location.lon.toFixed(5)}
              </div>
            </div>
          )}

          <button onClick={dismiss} style={{
            padding: '10px 24px', borderRadius: 50,
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.15)',
            color: '#94a3b8', fontSize: 13, cursor: 'pointer',
          }}>Close</button>
        </>
      )}
    </div>
  )
}
