/**
 * useVoiceCommands.jsx  (v5 — performance rewrite)
 *
 * Fixes vs v4:
 *  - SpeechRecognition API resolved once (useRef), no per-render recalc
 *  - Effect deps simplified — no more teardown/recreate loops
 *  - maxAlternatives: 2 (was 5) — less garbage to parse
 *  - Cooldown: 1200ms (was 2500ms) — much snappier repeat commands
 *  - normalise() uses single pass with a replacement map — faster
 *  - Restart delay: 80ms (was 150ms) — less dead air between sessions
 *  - Added broader phonetic aliases for "alita", "drive", "find"
 *  - Widget uses React.memo to avoid unnecessary re-renders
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

const COMMAND_COOLDOWN_MS = 1200          // ← was 2500ms, now much snappier
const RESTART_DELAY_MS    = 80            // ← was 150ms, less dead air

// ─── Phonetic normalization (single-pass) ─────────────────────────────────────

const PHONETIC_MAP = [
  // drive
  [/\b(dry|drip|dri\s*ve|driv|tribe|jive|dr ive)\b/gi, 'drive'],
  // mode
  [/\b(mod|moat|mowed|mood|moad|node)\b/gi, 'mode'],
  // alita — broad coverage for speech engine mishears
  [/\b(alitha|alita|a\s*lita|a\s*leeta|aleta|elita|a\s*lite|alite|a\s*lida|alida|alitah|alitta|aleta|a leader|a litter|a leader|elida|allied a|elite a|I need a|a rita|arita)\b/gi, 'alita'],
  // find
  [/\b(fined|fine|fond|fynd|find|vine|fight|fun\s*d)\b/gi, 'find'],
  // help
  [/\b(held|hemp|kelp|health|helped)\b/gi, 'help'],
]

function normalise(raw) {
  let t = raw.trim().toLowerCase()
  for (let i = 0; i < PHONETIC_MAP.length; i++) {
    t = t.replace(PHONETIC_MAP[i][0], PHONETIC_MAP[i][1])
  }
  return t
}

// ─── Command parser ───────────────────────────────────────────────────────────

function parseCommand(phrase, cbRef) {
  const t = normalise(phrase)

  // ── Simple binary commands — fire on interim ──────────────────────────────
  if (t.includes('drive mode on')) {
    return { key: 'activate', requiresFinal: false, run: () => cbRef.current.onActivate?.() }
  }
  if (t.includes('drive mode off')) {
    return { key: 'deactivate', requiresFinal: false, run: () => cbRef.current.onDeactivate?.() }
  }

  // ── Alita-prefixed commands ───────────────────────────────────────────────
  const alitaIdx = t.indexOf('alita')
  if (alitaIdx === -1) return null

  const after = t.slice(alitaIdx + 5).trim()

  // "call for help" — fire on interim
  if (after.includes('call for help')) {
    return { key: 'emergency', requiresFinal: false, run: () => cbRef.current.onEmergency?.() }
  }

  // "find <query>" — MUST be final so the full query is captured
  const findMatch = after.match(/\bfind\b(.+)/)
  if (findMatch) {
    const query = findMatch[1].trim()
    if (query) {
      return {
        key: 'search',
        requiresFinal: true,
        run: () => cbRef.current.onMapSearch?.(query),
      }
    }
    return { key: '__find_partial__', requiresFinal: true, run: null }
  }

  // Generic "hey alita …" — final only
  if (after) {
    return {
      key: 'generic',
      requiresFinal: true,
      run: () => cbRef.current.onGenericCommand?.(after),
    }
  }

  return null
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
  const color     = WAVEFORM_COLORS[status] ?? WAVEFORM_COLORS[STATUS.IDLE]
  const hasLive   = Boolean(liveText)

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
          max-width: 180px;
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
            letterSpacing: '0.03em', maxWidth: 240,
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

  const recogRef        = useRef(null)
  const restartTimerRef = useRef(null)
  const cmdTimerRef     = useRef(null)
  const mountedRef      = useRef(true)

  // Always-current callbacks (avoids stale closures)
  const cbRef = useRef({})
  cbRef.current = { onActivate, onDeactivate, onMapSearch, onEmergency, onGenericCommand }

  // Per-command cooldown: { [key]: lastFiredMs }
  const cooldownRef = useRef({})

  // ── Flash confirmed command ────────────────────────────────────────────────
  const flashCommand = useCallback((label) => {
    setStatus(STATUS.COMMAND)
    setLastPhrase(label)
    setLiveText('')
    clearTimeout(cmdTimerRef.current)
    cmdTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setStatus(STATUS.IDLE)
    }, 2000)
  }, [])

  // ── Attempt to dispatch a parsed command ───────────────────────────────────
  const tryDispatch = useCallback((cmd, rawPhrase, isFinal) => {
    if (!cmd || !cmd.run) return false

    // Skip query/generic commands unless this is a final result
    if (cmd.requiresFinal && !isFinal) return false

    // Cooldown check
    const now  = Date.now()
    const last = cooldownRef.current[cmd.key] ?? 0
    if (now - last < COMMAND_COOLDOWN_MS) return true   // suppress, but signal "matched"

    cooldownRef.current[cmd.key] = now

    const label = `✓ ${rawPhrase.trim()}`
    console.info(`[Alita Voice] ${isFinal ? 'FINAL' : 'INTERIM'} → ${cmd.key}`)
    flashCommand(label)
    cmd.run()
    return true
  }, [flashCommand])

  // ── Core effect — single instance, stable deps ─────────────────────────────
  useEffect(() => {
    if (!supported) return

    mountedRef.current = true
    setPermDenied(false)

    let alive = true                 // local flag — simpler than ref for this closure
    let restartTimer = null

    function restart(delay = RESTART_DELAY_MS) {
      clearTimeout(restartTimer)
      restartTimer = setTimeout(() => {
        if (alive && mountedRef.current) startRecognition()
      }, delay)
    }

    function startRecognition() {
      if (!alive || !mountedRef.current) return

      // Kill previous instance
      const prev = recogRef.current
      if (prev) {
        prev._alive = false
        try { prev.stop() } catch (_) {}
        recogRef.current = null
      }

      const r = new SpeechRecognitionAPI()
      r._alive         = true
      r.continuous     = true
      r.interimResults = true
      r.maxAlternatives = 2          // ← was 5, less garbage to process
      r.lang           = 'en-US'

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

          // Walk alternatives (highest-confidence first)
          for (let alt = 0; alt < result.length; alt++) {
            const phrase = result[alt].transcript
            const cmd    = parseCommand(phrase, cbRef)
            if (!cmd) continue

            // partial "find" with no query yet — keep accumulating
            if (cmd.key === '__find_partial__') break

            if (tryDispatch(cmd, phrase, isFinal)) break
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
          // Network errors are transient — retry quickly
          restart(500)
          return
        }

        if (mountedRef.current) setStatus(STATUS.ERROR)
      }

      r.onend = () => {
        console.debug('[Alita Voice] mic ended, alive=', r._alive)
        if (mountedRef.current) setLiveText('')
        if (!r._alive) return
        restart()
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
      clearTimeout(restartTimerRef.current)
      clearTimeout(cmdTimerRef.current)
      const r = recogRef.current
      if (r) {
        r._alive = false
        try { r.stop() } catch (_) {}
        recogRef.current = null
      }
    }
  }, [supported, tryDispatch])   // tryDispatch is stable (useCallback with [flashCommand])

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
