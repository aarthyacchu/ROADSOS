/**
 * useVoiceCommands.jsx  (v8 — Groq AI intent extraction)
 *
 * Major changes from v7:
 *  - Switched from Gemini API to Groq API (using gsk_ key via VITE_GEMINI_API_KEY env var).
 *  - Alita now speaks with a female voice (auto-selects from available TTS voices).
 *  - Interim results used for instant wake word ("alita") detection → 880 Hz beep.
 *  - SpeechSynthesis for Alita spoken responses after every command.
 *  - Local keyword fallback when Groq API is unavailable or times out (>3 s).
 *  - Language set to 'en-IN' (Indian English) for accuracy; falls back gracefully.
 *  - Zero cooldown / debounce — instant command execution.
 *  - maxAlternatives = 3; all alternatives checked for wake word.
 *  - Recognition restarts immediately on end — never stops.
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useMemo,
  memo,
} from 'react'

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS = {
  IDLE:    'idle',
  COMMAND: 'command',
  ERROR:   'error',
}

const BAR_COUNT = 5

const WAVEFORM_COLORS = {
  [STATUS.IDLE]:    '#06b6d4', // Cyan
  [STATUS.COMMAND]: '#ef4444', // Red
  [STATUS.ERROR]:   '#f59e0b', // Amber
}

// ─── Groq AI (uses Groq API with user's gsk_ key) ────────────────────────────

const GROQ_API_KEY = import.meta.env.VITE_GROQ_API_KEY || import.meta.env.VITE_GEMINI_API_KEY || ''
const GROQ_MODEL   = 'llama-3.1-8b-instant'   // fast, free-tier model on Groq
const GROQ_URL     = 'https://api.groq.com/openai/v1/chat/completions'
const MIN_CALL_INTERVAL_MS = 2000   // minimum gap between API calls to avoid rate-limit bursts

const INTENT_SYSTEM_PROMPT = [
  'You are Alita, a voice assistant inside a road safety driving app.',
  'Extract the user\'s intent from their voice command.',
  'Respond ONLY with a valid JSON object, no markdown, no explanation.',
  'The JSON must have these fields:',
  '- intent: one of [find_place, show_location, drive_mode_on, drive_mode_off, call_help, navigate_to, weather, unknown]',
  '- query: the search term if intent is find_place or navigate_to (e.g. "coffee shop", "petrol pump", "hospital"), else null',
  '- response: a short friendly spoken response Alita should say out loud (max 10 words)',
  '- confidence: a number 0-1',
  '',
  'IMPORTANT RULES:',
  '- If user says "show current location", "where am I", "my location", "current position" → intent is "show_location"',
  '- If user says "find X", "search X", "nearest X" → intent is "find_place" with query=X',
  '- If user says "drive mode on", "activate", "start driving" → intent is "drive_mode_on"',
  '- If user says "drive mode off", "deactivate", "stop driving" → intent is "drive_mode_off"',
].join(' ')

// ─── Wake-word detection ──────────────────────────────────────────────────────
// Simplified phonetic patterns — only used for detecting "alita" in noisy
// speech transcripts. Command parsing is done by Gemini, not regexes.

const ALITA_RE = /(?:^|\b|\s)(alita|a\s*lita|aleta|elita|alida|adelita|a\s*leeta|elite\s*a|a\s*rita|arita|a\s+little|a\s+liter|a\s+lighter|alitha|alitta|elida|a\s+lida|a\s+leader|a\s+litter|alitah|a\s+lido)(?:\b|\s|$)/i

function detectAlita(text) {
  return ALITA_RE.test(text)
}

function extractAfterAlita(text) {
  const match = text.match(ALITA_RE)
  if (!match) return ''
  const endIdx = match.index + match[0].length
  return text.slice(endIdx).trim()
}

// ─── Audio beep (880 Hz, 200 ms) ─────────────────────────────────────────────

let _audioCtx = null
function playBeep() {
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)()
    // Resume context if suspended (autoplay policy)
    if (_audioCtx.state === 'suspended') _audioCtx.resume()
    const osc  = _audioCtx.createOscillator()
    const gain = _audioCtx.createGain()
    osc.connect(gain)
    gain.connect(_audioCtx.destination)
    osc.frequency.value = 880
    osc.type = 'sine'
    gain.gain.setValueAtTime(0.3, _audioCtx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.01, _audioCtx.currentTime + 0.2)
    osc.start()
    osc.stop(_audioCtx.currentTime + 0.2)
  } catch (e) {
    console.warn('[Alita] Beep failed:', e)
  }
}

// ─── Speech synthesis (female voice) ──────────────────────────────────────────

let _femaleVoice = null
let _voicesLoaded = false

function loadFemaleVoice() {
  if (_voicesLoaded) return
  const voices = window.speechSynthesis?.getVoices() || []
  if (voices.length === 0) return
  _voicesLoaded = true

  // Priority order: Microsoft Zira > Google UK Female > any female voice (same as DriveMode)
  _femaleVoice = voices.find(v => v.name.includes('Zira')) ||
                 voices.find(v => v.name.includes('Google UK English Female')) ||
                 voices.find(v => v.name.includes('Female')) ||
                 voices.find(v => v.name.toLowerCase().includes('female')) ||
                 voices.find(v => v.name.includes('Samantha')) ||
                 voices.find(v => v.name.includes('Victoria')) ||
                 voices.find(v => v.name.includes('Karen')) ||
                 voices[0]

  if (_femaleVoice) console.info('[Alita Voice] Selected voice:', _femaleVoice.name, _femaleVoice.lang)
}

// Voices load async in Chrome — listen for the event
if (typeof window !== 'undefined' && window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = loadFemaleVoice
  loadFemaleVoice()  // also try immediately
}

function speak(text) {
  if (!text || !window.speechSynthesis) return
  window.speechSynthesis.cancel()
  loadFemaleVoice()   // ensure we've tried to load
  const utt = new SpeechSynthesisUtterance(text)
  if (_femaleVoice) utt.voice = _femaleVoice
  utt.rate   = 1.15  // Same as DriveMode - fast, no lag
  utt.pitch  = 1.0   // Same as DriveMode - natural, mature
  utt.volume = 1.0
  utt.lang   = _femaleVoice?.lang || 'en-US'  // Same as DriveMode
  window.speechSynthesis.speak(utt)
}

// ─── Groq API call (with retry on 429) ────────────────────────────────────────

let _lastCallTime = 0

async function callGroq(command, signal) {
  if (!GROQ_API_KEY) throw new Error('No Groq API key configured')

  // Enforce minimum interval between calls to avoid rate-limit bursts
  const now = Date.now()
  const elapsed = now - _lastCallTime
  if (elapsed < MIN_CALL_INTERVAL_MS) {
    await new Promise(r => setTimeout(r, MIN_CALL_INTERVAL_MS - elapsed))
  }

  const payload = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GROQ_API_KEY}`,
    },
    signal,
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: 'system', content: INTENT_SYSTEM_PROMPT },
        { role: 'user',   content: command },
      ],
      temperature: 0.1,
      max_tokens: 200,
      response_format: { type: 'json_object' },
    }),
  }

  // First attempt
  _lastCallTime = Date.now()
  let res = await fetch(GROQ_URL, payload)

  // Retry once on 429 (rate limit) after a 1.5 s backoff
  if (res.status === 429) {
    console.warn('[Alita Voice] Groq 429 — retrying in 1.5 s …')
    await new Promise(r => setTimeout(r, 1500))
    if (signal.aborted) throw new Error('Aborted')
    _lastCallTime = Date.now()
    res = await fetch(GROQ_URL, payload)
  }

  if (!res.ok) throw new Error(`Groq ${res.status}`)

  const data = await res.json()
  const text = data?.choices?.[0]?.message?.content
  if (!text) throw new Error('Empty Groq response')

  return JSON.parse(text)
}

// ─── Local keyword fallback (used when Gemini is unreachable / >3 s) ─────────

function localFallback(command) {
  const c = command.toLowerCase()

  // Show location - expanded patterns
  if (
    /\b(show|display|where)\b.*\b(current|my)\b.*\b(location|position|place)\b/i.test(c) ||
    /\b(current|my)\b.*\b(location|position|place)\b/i.test(c) ||
    /\bwhere\s*(am|is)\s*i\b/i.test(c) ||
    /\bshow\s*(me\s*)?(location|position|place)\b/i.test(c) ||
    /\b(current|my)\s*(location|position)\b/i.test(c) ||
    /\blocation\b/i.test(c)
  ) {
    return { intent: 'show_location', query: null, response: "Here's your current location", confidence: 0.8 }
  }

  // Find place
  if (/\b(find|search|look\s*for|where\s*is|nearest|nearby|show\s*me)\b/i.test(c) && !/\b(location|position|place|where\s*am\s*i)\b/i.test(c)) {
    const query = c.replace(/\b(find|search|look\s*for|where\s*is|nearest|nearby|show\s*me)\b/gi, '').trim() || 'nearby place'
    return { intent: 'find_place', query, response: `Searching for ${query}`, confidence: 0.5 }
  }

  // Drive mode on
  if (/\bdrive\s*mode\s*on\b/i.test(c) || /\bactivate\b/i.test(c) || /\bstart\s*driv/i.test(c)) {
    return { intent: 'drive_mode_on', query: null, response: 'Drive mode activated', confidence: 0.7 }
  }

  // Drive mode off
  if (/\bdrive\s*mode\s*off\b/i.test(c) || /\bdeactivate\b/i.test(c) || /\bstop\s*driv/i.test(c)) {
    return { intent: 'drive_mode_off', query: null, response: 'Drive mode deactivated', confidence: 0.7 }
  }

  // Emergency
  if (/\b(help|sos|emergency|ambulance|call\s*for\s*help)\b/i.test(c)) {
    return { intent: 'call_help', query: null, response: 'Calling for help now', confidence: 0.7 }
  }

  // Navigate to
  if (/\b(navigate|direction|take\s*me|route)\b/i.test(c)) {
    const query = c.replace(/\b(navigate\s*to|directions?\s*to|take\s*me\s*to|route\s*to)\b/gi, '').trim() || null
    return { intent: 'navigate_to', query, response: `Navigating to ${query || 'destination'}`, confidence: 0.5 }
  }

  return { intent: 'unknown', query: null, response: "Sorry, I didn't understand that. Try again.", confidence: 0.1 }
}

// ─── Helper Functions ─────────────────────────────────────────────────────────

function getStatusColor(status) {
  if (status === STATUS.COMMAND) return '#ef4444' // Red - matches top bar
  if (status === STATUS.ERROR) return '#f59e0b' // Amber for errors
  return '#06b6d4' // Cyan - matches your theme
}

function getStatusLabel(status, permDenied) {
  if (permDenied) return 'NO MIC'
  if (status === STATUS.ERROR) return 'ERROR'
  if (status === STATUS.COMMAND) return 'ALITA!'
  return 'LISTENING'
}

// ─── Robot Face Components ────────────────────────────────────────────────────

function ListeningFace() {
  return (
    <svg viewBox="0 0 72 72" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      {/* Left eye - cyan glow */}
      <rect x="16" y="22" width="14" height="10" rx="3" fill="#06b6d4" opacity="0.9" style={{ filter: 'drop-shadow(0 0 6px #06b6d4)' }}>
        <animate attributeName="height" values="10;2;10" dur="3s" repeatCount="indefinite" begin="0s" />
      </rect>
      {/* Right eye - cyan glow */}
      <rect x="42" y="22" width="14" height="10" rx="3" fill="#06b6d4" opacity="0.9" style={{ filter: 'drop-shadow(0 0 6px #06b6d4)' }}>
        <animate attributeName="height" values="10;2;10" dur="3s" repeatCount="indefinite" begin="0.5s" />
      </rect>
      {/* Animated mouth — equaliser bars showing it's listening - cyan theme */}
      <rect x="18" y="46" width="4" height="8" rx="2" fill="#06b6d4" opacity="0.8">
        <animate attributeName="height" values="4;10;4;8;4" dur="0.6s" repeatCount="indefinite" />
        <animate attributeName="y" values="50;44;50;46;50" dur="0.6s" repeatCount="indefinite" />
      </rect>
      <rect x="25" y="44" width="4" height="10" rx="2" fill="#06b6d4" opacity="0.8">
        <animate attributeName="height" values="8;4;12;6;8" dur="0.5s" repeatCount="indefinite" />
        <animate attributeName="y" values="46;50;42;48;46" dur="0.5s" repeatCount="indefinite" />
      </rect>
      <rect x="32" y="42" width="4" height="12" rx="2" fill="#06b6d4" opacity="0.9">
        <animate attributeName="height" values="12;6;14;8;12" dur="0.4s" repeatCount="indefinite" />
        <animate attributeName="y" values="42;48;40;46;42" dur="0.4s" repeatCount="indefinite" />
      </rect>
      <rect x="39" y="44" width="4" height="10" rx="2" fill="#06b6d4" opacity="0.8">
        <animate attributeName="height" values="6;12;4;10;6" dur="0.55s" repeatCount="indefinite" />
        <animate attributeName="y" values="48;42;50;44;48" dur="0.55s" repeatCount="indefinite" />
      </rect>
      <rect x="46" y="47" width="4" height="7" rx="2" fill="#06b6d4" opacity="0.8">
        <animate attributeName="height" values="7;3;9;5;7" dur="0.65s" repeatCount="indefinite" />
        <animate attributeName="y" values="47;51;45;49;47" dur="0.65s" repeatCount="indefinite" />
      </rect>
    </svg>
  )
}

function ExcitedFace() {
  return (
    <svg viewBox="0 0 72 72" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      {/* Wide excited eyes - red theme */}
      <ellipse cx="23" cy="27" rx="9" ry="10" fill="#ef4444" style={{ filter: 'drop-shadow(0 0 10px #ef4444)' }} />
      <ellipse cx="49" cy="27" rx="9" ry="10" fill="#ef4444" style={{ filter: 'drop-shadow(0 0 10px #ef4444)' }} />
      {/* Pupils */}
      <circle cx="23" cy="27" r="4" fill="#0a0a0a" />
      <circle cx="49" cy="27" r="4" fill="#0a0a0a" />
      {/* Shine dots */}
      <circle cx="26" cy="24" r="2" fill="white" opacity="0.9" />
      <circle cx="52" cy="24" r="2" fill="white" opacity="0.9" />
      {/* Big smile arc - red glow */}
      <path d="M 18 50 Q 36 64 54 50" stroke="#ef4444" strokeWidth="3" fill="none" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 8px #ef4444)' }} />
    </svg>
  )
}

function ErrorFace() {
  return (
    <svg viewBox="0 0 72 72" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      {/* X left eye - amber for error */}
      <line x1="14" y1="18" x2="26" y2="30" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px #f59e0b)' }} />
      <line x1="26" y1="18" x2="14" y2="30" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px #f59e0b)' }} />
      {/* X right eye */}
      <line x1="46" y1="18" x2="58" y2="30" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px #f59e0b)' }} />
      <line x1="58" y1="18" x2="46" y2="30" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px #f59e0b)' }} />
      {/* Sad mouth */}
      <path d="M 20 54 Q 36 46 52 54" stroke="#f59e0b" strokeWidth="3" fill="none" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px #f59e0b)' }} />
    </svg>
  )
}

function RobotFace({ status, permDenied }) {
  if (permDenied) return <ErrorFace />
  if (status === STATUS.ERROR) return <ErrorFace />
  if (status === STATUS.COMMAND) return <ExcitedFace />
  return <ListeningFace />
}

function AlitaRobot({ status, permDenied, dragging }) {
  const statusColor = getStatusColor(status)
  
  return (
    <div style={{ position: 'relative', width: 80, height: 80 }}>
      {/* Outer glow ring - matches your theme */}
      <div
        style={{
          position: 'absolute',
          inset: -12,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${statusColor}40 0%, ${statusColor}20 40%, transparent 70%)`,
          animation: status === STATUS.IDLE ? 'robot-glow 2s ease infinite' : 'robot-glow-fast 0.6s ease infinite',
          filter: 'blur(8px)',
        }}
      />
      
      {/* Secondary glow ring */}
      <div
        style={{
          position: 'absolute',
          inset: -6,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${statusColor}60 0%, transparent 60%)`,
          animation: status === STATUS.IDLE ? 'robot-glow 2s ease infinite 0.5s' : 'robot-glow-fast 0.6s ease infinite 0.3s',
        }}
      />
      
      {/* Robot head — Dark theme matching your UI */}
      <div
        style={{
          width: 80,
          height: 80,
          borderRadius: 20,
          background: 'linear-gradient(145deg, #1a1a1a, #0f0f0f, #0a0a0a)',
          border: `2px solid ${statusColor}`,
          boxShadow: `
            0 12px 40px rgba(0,0,0,0.9),
            0 0 30px ${statusColor}66,
            0 0 60px ${statusColor}33,
            inset 0 2px 0 rgba(255,255,255,0.05),
            inset 0 -3px 8px rgba(0,0,0,0.7)
          `,
          position: 'relative',
          overflow: 'hidden',
          transition: 'all 0.3s ease',
          transform: dragging ? 'scale(1.05)' : 'scale(1)',
        }}
      >
        {/* Holographic shine effect */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(135deg, transparent 0%, ${statusColor}15 30%, transparent 50%, ${statusColor}20 70%, transparent 100%)`,
            animation: 'hologram-sweep 3s ease infinite',
            pointerEvents: 'none',
            zIndex: 3,
          }}
        />
        
        {/* Screen scanline effect */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(255,255,255,0.02) 2px, rgba(255,255,255,0.02) 4px)',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        />
        
        {/* Corner accents - cyberpunk style */}
        <div style={{ position: 'absolute', top: 4, left: 4, width: 12, height: 2, background: statusColor, opacity: 0.7, borderRadius: 1 }} />
        <div style={{ position: 'absolute', top: 4, left: 4, width: 2, height: 12, background: statusColor, opacity: 0.7, borderRadius: 1 }} />
        <div style={{ position: 'absolute', top: 4, right: 4, width: 12, height: 2, background: statusColor, opacity: 0.7, borderRadius: 1 }} />
        <div style={{ position: 'absolute', top: 4, right: 4, width: 2, height: 12, background: statusColor, opacity: 0.7, borderRadius: 1 }} />
        
        {/* Face expression */}
        <RobotFace status={status} permDenied={permDenied} />
        
        {/* Enhanced antenna with glow */}
        <div
          style={{
            position: 'absolute',
            top: -12,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 4,
            height: 12,
            background: `linear-gradient(180deg, ${statusColor}, ${statusColor}88)`,
            borderRadius: 2,
            boxShadow: `0 0 10px ${statusColor}, 0 0 20px ${statusColor}66`,
          }}
        >
          <div
            style={{
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${statusColor}, ${statusColor}cc)`,
              boxShadow: `0 0 12px ${statusColor}, 0 0 24px ${statusColor}88, inset 0 0 4px rgba(255,255,255,0.5)`,
              position: 'absolute',
              top: -6,
              left: -2.5,
              animation: 'antenna-pulse 1.5s ease infinite',
              border: `1px solid ${statusColor}`,
            }}
          />
        </div>
      </div>
      
      {/* Status label below robot - enhanced */}
      <div
        style={{
          position: 'absolute',
          bottom: -24,
          left: '50%',
          transform: 'translateX(-50%)',
          whiteSpace: 'nowrap',
          fontSize: 10,
          fontFamily: "'Orbitron',sans-serif",
          fontWeight: 600,
          letterSpacing: '0.15em',
          color: statusColor,
          textShadow: `0 0 10px ${statusColor}, 0 0 20px ${statusColor}66`,
          background: 'rgba(10,10,10,0.8)',
          padding: '3px 10px',
          borderRadius: 4,
          border: `1px solid ${statusColor}55`,
          boxShadow: `0 0 10px ${statusColor}33`,
        }}
      >
        {getStatusLabel(status, permDenied)}
      </div>
    </div>
  )
}

// ─── WaveformBars ─────────────────────────────────────────────────────────────

const WaveformBars = memo(function WaveformBars({ color, active }) {
  return (
    <div aria-hidden="true" style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 18 }}>
      {Array.from({ length: BAR_COUNT }).map((_, i) => (
        <span key={i} style={{
          display: 'block', width: 3, borderRadius: 2,
          background: color, minHeight: 3, maxHeight: 18,
          ...(active ? {
            animationName:           'vc-bar',
            animationDuration:       `${0.38 + i * 0.09}s`,
            animationTimingFunction: 'ease-in-out',
            animationIterationCount: 'infinite',
            animationDirection:      'alternate',
            animationDelay:          `${i * 0.06}s`,
          } : { height: 3 + i * 2.5 }),
        }} />
      ))}
    </div>
  )
})

// ─── VoiceWidget ──────────────────────────────────────────────────────────────

const VoiceWidget = memo(function VoiceWidget({ status, lastPhrase, liveText, supported, permDenied }) {
  const [pos, setPos] = useState({ 
    x: 24, // Bottom left instead of right
    y: typeof window !== 'undefined' ? window.innerHeight - 120 : 0 
  })
  const [dragging, setDragging] = useState(false)
  const dragOffset = useRef({ x: 0, y: 0 })

  const onMouseDown = useCallback((e) => {
    setDragging(true)
    dragOffset.current = {
      x: e.clientX - pos.x,
      y: e.clientY - pos.y,
    }
    e.preventDefault()
  }, [pos])

  const onTouchStart = useCallback((e) => {
    const touch = e.touches[0]
    setDragging(true)
    dragOffset.current = {
      x: touch.clientX - pos.x,
      y: touch.clientY - pos.y,
    }
    e.preventDefault()
  }, [pos])

  const onMouseMove = useCallback((e) => {
    if (!dragging) return
    setPos({
      x: Math.max(0, Math.min(window.innerWidth - 80, e.clientX - dragOffset.current.x)),
      y: Math.max(0, Math.min(window.innerHeight - 80, e.clientY - dragOffset.current.y)),
    })
  }, [dragging])

  const onTouchMove = useCallback((e) => {
    if (!dragging) return
    const touch = e.touches[0]
    setPos({
      x: Math.max(0, Math.min(window.innerWidth - 80, touch.clientX - dragOffset.current.x)),
      y: Math.max(0, Math.min(window.innerHeight - 80, touch.clientY - dragOffset.current.y)),
    })
    e.preventDefault()
  }, [dragging])

  const onMouseUp = useCallback(() => setDragging(false), [])

  useEffect(() => {
    if (dragging) {
      window.addEventListener('mousemove', onMouseMove)
      window.addEventListener('mouseup', onMouseUp)
      window.addEventListener('touchmove', onTouchMove, { passive: false })
      window.addEventListener('touchend', onMouseUp)
      return () => {
        window.removeEventListener('mousemove', onMouseMove)
        window.removeEventListener('mouseup', onMouseUp)
        window.removeEventListener('touchmove', onTouchMove)
        window.removeEventListener('touchend', onMouseUp)
      }
    }
  }, [dragging, onMouseMove, onMouseUp, onTouchMove])

  if (!supported) {
    return (
      <div id="voice-unsupported-banner" role="alert" style={{
        position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)',
        zIndex: 9999, display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 18px', borderRadius: 10,
        background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)',
        backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        color: '#fca5a5', fontSize: 13, fontFamily: "'Inter', sans-serif",
        letterSpacing: '0.02em', pointerEvents: 'none', userSelect: 'none',
      }}>
        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8"  x2="12"    y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
        Voice not supported in this browser — use Chrome.
      </div>
    )
  }

  return (
    <>
      <style>{`
        @keyframes robot-glow {
          0%, 100% { opacity: 0.6; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.15); }
        }
        @keyframes robot-glow-fast {
          0%, 100% { opacity: 0.8; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.2); }
        }
        @keyframes antenna-pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.5; transform: scale(0.8); }
        }
        @keyframes phrase-fade {
          0% { opacity: 1; transform: translateX(-50%) translateY(0); }
          70% { opacity: 1; transform: translateX(-50%) translateY(0); }
          100% { opacity: 0; transform: translateX(-50%) translateY(-12px); }
        }
        @keyframes hologram-sweep {
          0% { transform: translateX(-100%) skewX(-20deg); }
          100% { transform: translateX(200%) skewX(-20deg); }
        }
      `}</style>

      <div
        id="voice-robot-widget"
        aria-live="polite"
        style={{
          position: 'fixed',
          left: pos.x,
          top: pos.y,
          zIndex: 9999,
          cursor: dragging ? 'grabbing' : 'grab',
          userSelect: 'none',
          touchAction: 'none',
        }}
        onMouseDown={onMouseDown}
        onTouchStart={onTouchStart}
      >
        {/* Last phrase toast above robot - matches your red/cyan theme */}
        {lastPhrase && (
          <div
            key={lastPhrase}
            style={{
              position: 'absolute',
              bottom: 100,
              left: '50%',
              transform: 'translateX(-50%)',
              whiteSpace: 'nowrap',
              maxWidth: 240,
              padding: '6px 14px',
              borderRadius: 10,
              background: 'rgba(10,10,10,0.85)',
              backdropFilter: 'blur(12px)',
              border: `1px solid ${getStatusColor(status)}66`,
              color: getStatusColor(status),
              fontSize: 11,
              fontFamily: "'Inter',sans-serif",
              fontWeight: 500,
              letterSpacing: '0.02em',
              animation: 'phrase-fade 2.8s ease forwards',
              zIndex: 1,
              boxShadow: `0 4px 16px rgba(0,0,0,0.6), 0 0 20px ${getStatusColor(status)}33`,
            }}
          >
            {lastPhrase}
          </div>
        )}

        {/* Live transcript - enhanced styling */}
        {liveText && (
          <div
            style={{
              position: 'absolute',
              bottom: 95,
              left: '50%',
              transform: 'translateX(-50%)',
              fontSize: 10,
              color: 'rgba(6,182,212,0.6)',
              fontStyle: 'italic',
              whiteSpace: 'nowrap',
              maxWidth: 200,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              textShadow: '0 0 8px rgba(6,182,212,0.4)',
            }}
          >
            {liveText}
          </div>
        )}

        <AlitaRobot status={status} permDenied={permDenied} dragging={dragging} />
      </div>
    </>
  )
})

// ─── useVoiceCommands ─────────────────────────────────────────────────────────

export default function useVoiceCommands({
  onActivate,
  onDeactivate,
  onMapSearch,
  onEmergency,
  onShowLocation,
  onNavigateTo,
  onGenericCommand,
} = {}) {

  // ── Resolve SpeechRecognition API ONCE ──────────────────────────────────────
  const apiRef = useRef(null)
  if (apiRef.current === null) {
    apiRef.current =
      (typeof window !== 'undefined' &&
        (window.SpeechRecognition || window.webkitSpeechRecognition)) || false
  }
  const SpeechRecognitionAPI = apiRef.current
  const supported = Boolean(SpeechRecognitionAPI)

  const [status,     setStatus]     = useState(STATUS.IDLE)
  const [lastPhrase, setLastPhrase] = useState('')
  const [liveText,   setLiveText]   = useState('')
  const [permDenied, setPermDenied] = useState(false)

  const recogRef       = useRef(null)
  const cmdTimerRef    = useRef(null)
  const mountedRef     = useRef(true)
  const lastBeepRef    = useRef(0)
  const processingRef  = useRef(false)

  // Always-current callbacks (avoids stale closures)
  const cbRef = useRef({})
  cbRef.current = { onActivate, onDeactivate, onMapSearch, onEmergency, onShowLocation, onNavigateTo, onGenericCommand }

  // ── Flash confirmed command ────────────────────────────────────────────────
  const flashCommand = useCallback((label) => {
    setStatus(STATUS.COMMAND)
    setLastPhrase(label)
    setLiveText('')
    clearTimeout(cmdTimerRef.current)
    cmdTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setStatus(STATUS.IDLE)
    }, 2500)
  }, [])

  // ── Route parsed intent to the correct handler ─────────────────────────────
  const routeIntent = useCallback((intent) => {
    console.log('[Alita Voice] Routing intent:', intent)
    if (!intent) return
    switch (intent.intent) {
      case 'find_place':
        console.log('[Alita Voice] Calling onMapSearch with:', intent.query)
        if (intent.query) {
          speak(`Searching for ${intent.query}`)
          cbRef.current.onMapSearch?.(intent.query)
        }
        break
      case 'show_location':
        console.log('[Alita Voice] Calling onShowLocation')
        speak('Showing your current location')
        cbRef.current.onShowLocation?.()
        break
      case 'drive_mode_on':
        console.log('[Alita Voice] Calling onActivate')
        speak('Turning on drive mode for you')
        cbRef.current.onActivate?.()
        break
      case 'drive_mode_off':
        console.log('[Alita Voice] Calling onDeactivate')
        speak('Turning off drive mode')
        cbRef.current.onDeactivate?.()
        break
      case 'call_help':
        console.log('[Alita Voice] Calling onEmergency')
        speak('Activating emergency response')
        cbRef.current.onEmergency?.()
        break
      case 'navigate_to':
        console.log('[Alita Voice] Calling onNavigateTo with:', intent.query)
        if (intent.query) {
          speak(`Navigating to ${intent.query}`)
          cbRef.current.onNavigateTo?.(intent.query)
        } else {
          cbRef.current.onMapSearch?.(intent.query || 'destination')
        }
        break
      case 'weather':
        // Not yet implemented — just speak the response
        console.log('[Alita Voice] Weather intent (not implemented)')
        break
      case 'unknown':
      default:
        console.log('[Alita Voice] Unknown intent, calling onGenericCommand')
        cbRef.current.onGenericCommand?.(intent.query || '')
        break
    }
  }, [])

  // ── Process command: Local first → Groq fallback ──────────────────────────────
  const processCommand = useCallback(async (command) => {
    if (processingRef.current) return
    processingRef.current = true

    console.info('[Alita Voice] Processing command:', command)
    setStatus(STATUS.COMMAND)

    // Try local fallback FIRST for instant response
    let intent = localFallback(command)
    
    // If local fallback found a match, use it immediately (instant response)
    if (intent.confidence >= 0.6) {
      console.info('[Alita Voice] Local intent (instant):', intent)
      routeIntent(intent) // Execute command first (this calls speak() internally)
      flashCommand(`✓ ${command}`)
      processingRef.current = false
      setTimeout(() => setStatus(STATUS.IDLE), 1500)
      return
    }

    // Only use Groq API for complex/unknown commands
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 3000)
      intent = await callGroq(command, controller.signal)
      clearTimeout(timeoutId)
      console.info('[Alita Voice] Groq intent:', intent)
    } catch (err) {
      console.warn('[Alita Voice] Groq failed, using local fallback:', err.message)
      intent = localFallback(command)
      console.info('[Alita Voice] Fallback intent:', intent)
    }

    routeIntent(intent) // Execute command (this calls speak() internally)
    flashCommand(`✓ ${command}`)

    processingRef.current = false
  }, [routeIntent, flashCommand])

  // ── Core effect — SpeechRecognition lifecycle ──────────────────────────────
  useEffect(() => {
    if (!supported) return

    mountedRef.current = true
    setPermDenied(false)

    let alive = true
    let restartTimer = null

    function restart(delay = 80) {
      clearTimeout(restartTimer)
      restartTimer = setTimeout(() => {
        if (alive && mountedRef.current) startRecognition()
      }, delay)
    }

    function startRecognition() {
      if (!alive || !mountedRef.current) return

      const prev = recogRef.current
      if (prev) {
        prev._alive = false
        try { prev.stop() } catch (_) {}
        recogRef.current = null
      }

      const r = new SpeechRecognitionAPI()
      r._alive          = true
      r.continuous      = true
      r.interimResults  = true
      r.maxAlternatives = 3
      r.lang            = 'en-IN'   // Indian English primary — improves accuracy for Indian accents

      r.onstart = () => {
        console.debug('[Alita Voice] mic started')
        if (mountedRef.current) setStatus(STATUS.IDLE)
      }

      r.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result  = event.results[i]
          const isFinal = result.isFinal

          // Show live transcript while user is speaking
          if (mountedRef.current) {
            setLiveText(isFinal ? '' : result[0].transcript.trim())
          }

          // ── Check ALL alternatives for the wake word ────────────────────
          let alitaDetected  = false
          let bestTranscript = ''

          for (let alt = 0; alt < result.length; alt++) {
            const text = result[alt].transcript
            if (detectAlita(text)) {
              alitaDetected  = true
              bestTranscript = text
              break
            }
          }

          // ── INTERIM: instant beep on wake-word (throttled 2 s) ─────────
          if (!isFinal && alitaDetected) {
            const now = Date.now()
            if (now - lastBeepRef.current > 2000) {
              lastBeepRef.current = now
              playBeep()
              if (mountedRef.current) setStatus(STATUS.COMMAND)
            }
          }

          // ── FINAL: extract command after "alita" → Gemini → route ──────
          if (isFinal && alitaDetected) {
            const command = extractAfterAlita(bestTranscript)
            console.log('[Alita Voice] Wake word detected! Full transcript:', bestTranscript)
            console.log('[Alita Voice] Extracted command:', command)

            if (command) {
              processCommand(command)
            } else {
              // Just "Alita" with no command — acknowledge
              console.log('[Alita Voice] No command after wake word')
              speak("Yes? I'm listening.")
              flashCommand('✓ Alita')
            }
          }
        }
      }

      r.onerror = (event) => {
        const { error } = event
        console.debug('[Alita Voice] error:', error)

        if (error === 'no-speech' || error === 'aborted') return

        if (error === 'not-allowed' || error === 'service-not-allowed') {
          r._alive = false
          if (mountedRef.current) { setPermDenied(true); setStatus(STATUS.ERROR) }
          return
        }

        if (error === 'network') {
          restart(500)
          return
        }

        if (mountedRef.current) setStatus(STATUS.ERROR)
      }

      r.onend = () => {
        console.debug('[Alita Voice] mic ended, alive=', r._alive)
        if (mountedRef.current) setLiveText('')
        if (!r._alive) return
        restart()   // Always restart — never let recognition stop
      }

      recogRef.current = r
      try {
        r.start()
      } catch (err) {
        console.warn('[Alita Voice] start() threw:', err.message)
        r._alive = false
        restart(500)
      }
    }

    startRecognition()

    return () => {
      alive = false
      mountedRef.current = false
      clearTimeout(restartTimer)
      clearTimeout(cmdTimerRef.current)
      const r = recogRef.current
      if (r) {
        r._alive = false
        try { r.stop() } catch (_) {}
        recogRef.current = null
      }
    }
  }, [supported, processCommand])

  // ── Stable widget element ──────────────────────────────────────────────────
  const VoiceWidgetElement = useMemo(
    () => (
      <VoiceWidget
        status={status}
        lastPhrase={lastPhrase}
        liveText={liveText}
        supported={supported}
        permDenied={permDenied}
      />
    ),
    [status, lastPhrase, liveText, supported, permDenied],
  )

  return { VoiceWidget: VoiceWidgetElement, supported, status, lastPhrase, permDenied }
}
