/**
 * voiceModule — placeholder for voice recognition integration.
 *
 * Usage (once setUIMode is wired):
 *
 *   import { initVoiceModule } from './modules/voiceModule'
 *   import { setUIMode } from '../App'   // or via context
 *
 *   initVoiceModule({
 *     onActivate: () => appCtx.activateDriveMode(),
 *     onMapMode:  () => appCtx.setUIMode('map'),
 *     onMonitor:  () => appCtx.setUIMode('monitoring'),
 *     onDeactivate: () => appCtx.deactivate(),
 *   })
 *
 * Triggers:
 *   "Drive mode on"  → activateDriveMode()
 *   "Show map"       → setUIMode('map')
 *   "Show cameras"   → setUIMode('monitoring')
 *   "Drive mode off" → deactivate()
 */
export function initVoiceModule(callbacks = {}) {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    console.warn('[voiceModule] Web Speech API not supported in this browser.')
    return null
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
  const recognition = new SpeechRecognition()
  recognition.continuous = true
  recognition.interimResults = false
  recognition.lang = 'en-IN'

  recognition.onresult = (event) => {
    const transcript = Array.from(event.results)
      .map(r => r[0].transcript.toLowerCase().trim())
      .join(' ')

    console.log('[voiceModule] Heard:', transcript)

    if (transcript.includes('drive mode on'))  callbacks.onActivate?.()
    if (transcript.includes('show map'))        callbacks.onMapMode?.()
    if (transcript.includes('show camera'))     callbacks.onMonitor?.()
    if (transcript.includes('drive mode off'))  callbacks.onDeactivate?.()
  }

  recognition.onerror = (e) => console.error('[voiceModule] error:', e.error)

  recognition.start()
  return recognition
}
