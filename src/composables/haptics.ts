/**
 * Haptic feedback the components ask for (a long press that picks something up, a key tap, a refused drop), named
 * after Compose's `HapticFeedbackType`. By default it's `navigator.vibrate` with a short pulse, which iOS doesn't
 * have and some Android WebViews ignore; a native shell plugs in its own with `setHapticHandler` (the
 * `@m3ui-vue/capacitor` package does).
 */

/** What happened, so the handler can pick the right effect (Compose's `HapticFeedbackType` names) */
export type HapticType = 'longPress' | 'keyboardTap' | 'reject' | 'confirm' | 'segmentTick' | 'toggleOn' | 'toggleOff'

export type HapticHandler = (type: HapticType) => void

// Pulse lengths for the default: what the components used before there was a handler
const PULSE_MS: Record<HapticType, number> = {
  longPress: 10,
  keyboardTap: 8,
  reject: 30,
  confirm: 10,
  segmentTick: 5,
  toggleOn: 8,
  toggleOff: 8,
}

const vibrate: HapticHandler = (type) => {
  if (typeof navigator !== 'undefined') navigator.vibrate?.(PULSE_MS[type])
}

let handler: HapticHandler = vibrate

/** Plays the haptic feedback for `type` through the current handler */
export function haptic(type: HapticType): void {
  try {
    handler(type)
  } catch {
    // A missing native plugin must never break the gesture that asked for it
  }
}

/** Replaces how haptic feedback is played, for every component; `null` goes back to `navigator.vibrate` */
export function setHapticHandler(next: HapticHandler | null): void {
  handler = next ?? vibrate
}
