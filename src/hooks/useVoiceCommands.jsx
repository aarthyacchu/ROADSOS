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
  [STATUS.IDLE]:    '#22c55e',
  [STATUS.COMMAND]: '#f59e0b',
  [STATUS.ERROR]:   '#ef4444',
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
  if (voices.length === 0) return  // voices not loaded yet
  _voicesLoaded = true

  // Priority: look for a female English voice
  // Chrome/Edge expose name hints like "Female", "Zira", "Samantha", "Google UK English Female"
  const femaleKeywords = ['female', 'zira', 'samantha', 'fiona', 'karen', 'moira', 'tessa', 'veena', 'victoria', 'susan', 'hazel', 'heera', 'linda']
  const enVoices = voices.filter(v => /^en/i.test(v.lang))

  // First try: explicit female keyword match
  _femaleVoice = enVoices.find(v =>
    femaleKeywords.some(kw => v.name.toLowerCase().includes(kw))
  )

  // Second try: any en-IN voice (good for Indian accent)
  if (!_femaleVoice) _femaleVoice = enVoices.find(v => /en.IN/i.test(v.lang))

  // Third try: any English voice
  if (!_femaleVoice && enVoices.length > 0) _femaleVoice = enVoices[0]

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
  utt.rate   = 1.05
  utt.pitch  = 1.15   // slightly higher for a more feminine tone
  utt.volume = 1.0
  utt.lang   = _femaleVoice?.lang || 'en-IN'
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

  if (/\b(find|search|look\s*for|where\s*is|nearest|nearby)\b/.test(c)) {
    const query = c.replace(/\b(find|search|look\s*for|where\s*is|nearest|nearby)\b/gi, '').trim() || 'nearby place'
    return { intent: 'find_place', query, response: `Searching for ${query}`, confidence: 0.5 }
  }
  if (/\b(show|my)\b.*\b(location|where|position)\b/i.test(c) || /\bwhere\s*am\s*i\b/i.test(c) || /\blocation\b/i.test(c)) {
    return { intent: 'show_location', query: null, response: "Here's your current location", confidence: 0.6 }
  }
  if (/\bdrive\s*mode\s*on\b/i.test(c) || /\bactivate\b/i.test(c) || /\bstart\s*driv/i.test(c)) {
    return { intent: 'drive_mode_on', query: null, response: 'Drive mode activated', confidence: 0.7 }
  }
  if (/\bdrive\s*mode\s*off\b/i.test(c) || /\bdeactivate\b/i.test(c) || /\bstop\s*driv/i.test(c)) {
    return { intent: 'drive_mode_off', query: null, response: 'Drive mode deactivated', confidence: 0.7 }
  }
  if (/\b(help|sos|emergency|ambulance|call\s*for\s*help)\b/i.test(c)) {
    return { intent: 'call_help', query: null, response: 'Calling for help now', confidence: 0.7 }
  }
  if (/\b(navigate|direction|take\s*me|route)\b/i.test(c)) {
    const query = c.replace(/\b(navigate\s*to|directions?\s*to|take\s*me\s*to|route\s*to)\b/gi, '').trim() || null
    return { intent: 'navigate_to', query, response: `Navigating to ${query || 'destination'}`, confidence: 0.5 }
  }
  return { intent: 'unknown', query: null, response: "Sorry, I didn't understand that. Try again.", confidence: 0.1 }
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
  const color   = WAVEFORM_COLORS[status] ?? WAVEFORM_COLORS[STATUS.IDLE]
  const hasLive = Boolean(liveText)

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
        @keyframes vc-bar {
          from { height: 3px; }
          to   { height: 18px; }
        }
        @keyframes vc-fade-phrase {
          0%  { opacity: 1; transform: translateY(0); }
          70% { opacity: 1; transform: translateY(0); }
          100%{ opacity: 0; transform: translateY(-8px); }
        }
        .vc-phrase-toast { animation: vc-fade-phrase 2.8s ease forwards; }
        .vc-live-text {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
          max-width: 200px;
          transition: max-width 0.3s ease, opacity 0.2s ease;
        }
      `}</style>

      <div id="voice-waveform-widget" aria-live="polite" style={{
        position: 'fixed', bottom: 20, right: 20, zIndex: 9998,
        display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6,
        pointerEvents: 'none', userSelect: 'none',
      }}>

        {/* Permission denied hint */}
        {permDenied && (
          <div style={{
            padding: '5px 12px', borderRadius: 8,
            background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
            color: '#fca5a5', fontSize: 11, fontFamily: "'Inter', sans-serif",
            letterSpacing: '0.04em',
          }}>
            Mic blocked — allow in browser settings
          </div>
        )}

        {/* Command confirmed toast */}
        {lastPhrase && (
          <div key={lastPhrase} className="vc-phrase-toast" style={{
            padding: '5px 12px', borderRadius: 8,
            background: 'rgba(0,0,0,0.7)', border: `1px solid ${color}44`,
            backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
            color, fontSize: 11, fontFamily: "'Inter', sans-serif",
            letterSpacing: '0.03em', maxWidth: 260,
            textAlign: 'right', lineHeight: 1.4,
          }}>
            {lastPhrase}
          </div>
        )}

        {/* Pill: dot + bars + [live text] + label */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 12px', borderRadius: 999,
          background: 'rgba(10,10,10,0.84)', border: `1px solid ${color}55`,
          backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
          boxShadow: `0 0 14px ${color}22`,
          transition: 'border-color 0.35s ease, box-shadow 0.35s ease',
        }}>
          {/* Status dot */}
          <div style={{
            width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
            background: color, boxShadow: `0 0 5px ${color}`,
            transition: 'background 0.35s ease, box-shadow 0.35s ease',
          }} />

          <WaveformBars color={color} active={status !== STATUS.ERROR} />

          {/* Live transcript — appears while speaking */}
          {hasLive && (
            <span className="vc-live-text" style={{
              fontSize: 11, color: 'rgba(255,255,255,0.55)',
              fontFamily: "'Inter', sans-serif",
              fontStyle: 'italic',
              letterSpacing: '0.01em',
            }}>
              {liveText}
            </span>
          )}

          {/* Status label */}
          {!hasLive && (
            <span style={{
              fontSize: 10, fontFamily: "'Orbitron', sans-serif",
              letterSpacing: '0.12em', color,
              transition: 'color 0.35s ease',
              textTransform: 'uppercase',
            }}>
              {status === STATUS.ERROR
                ? (permDenied ? 'NO PERM' : 'MIC ERR')
                : status === STATUS.COMMAND ? 'DETECTED'
                : 'LISTENING'}
            </span>
          )}
        </div>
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
    if (!intent) return
    switch (intent.intent) {
      case 'find_place':
        if (intent.query) cbRef.current.onMapSearch?.(intent.query)
        break
      case 'show_location':
        cbRef.current.onShowLocation?.()
        break
      case 'drive_mode_on':
        cbRef.current.onActivate?.()
        break
      case 'drive_mode_off':
        cbRef.current.onDeactivate?.()
        break
      case 'call_help':
        cbRef.current.onEmergency?.()
        break
      case 'navigate_to':
        if (intent.query) cbRef.current.onNavigateTo?.(intent.query)
        else cbRef.current.onMapSearch?.(intent.query || 'destination')
        break
      case 'weather':
        // Not yet implemented — just speak the response
        break
      case 'unknown':
      default:
        cbRef.current.onGenericCommand?.(intent.query || '')
        break
    }
  }, [])

  // ── Process command: Gemini API → fallback ─────────────────────────────────
  const processCommand = useCallback(async (command) => {
    if (processingRef.current) return
    processingRef.current = true

    console.info('[Alita Voice] Processing command:', command)
    setStatus(STATUS.COMMAND)

    let intent
    try {
      // 3-second timeout on Groq API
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

    routeIntent(intent)
    speak(intent.response)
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

            if (command) {
              processCommand(command)
            } else {
              // Just "Alita" with no command — acknowledge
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
