/**
 * Keyboard shortcut matching shared by MHotkeys and MCooldown's `listenHotkey`. A combination is keys joined by `+`
 * (`Shift+Q`, `mod+k`), case-insensitive; `mod` is Cmd on Apple platforms and Ctrl elsewhere.
 */

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

/** Modifier names a combination can contain */
export const HOTKEY_MODIFIERS = ['ctrl', 'alt', 'shift', 'meta', 'mod']
/** `KeyboardEvent.key` values of the modifier keys themselves */
export const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock']

/** `Shift+Q` → `['shift', 'q']` */
export function parseCombo(keys: string): string[] {
  return keys.split('+').map((k) => k.trim().toLowerCase())
}

/** Whether the event is exactly that combination: the key and no more, no fewer modifiers */
export function matchesCombo(combo: string[], e: KeyboardEvent): boolean {
  // `mod` is resolved to the platform's physical key first: comparing it as a fifth modifier
  // made Ctrl count as both `ctrl` and `mod`, so neither `mod+z` nor `ctrl+z` ever matched.
  const wanted = { ctrl: false, alt: false, shift: false, meta: false }
  let key = ''
  for (const part of combo) {
    if (part === 'mod') wanted[isMac ? 'meta' : 'ctrl'] = true
    else if (part in wanted) wanted[part as keyof typeof wanted] = true
    else key = part
  }
  // A symbol (`?`, `+`, `!`) already says whether Shift was needed to type it, on each keyboard layout: `?` is
  // Shift+/ on a US keyboard and Shift+' on a Spanish one, so Shift isn't compared unless the binding asks for it
  const symbol = key.length === 1 && !/[\p{L}\p{N}]/u.test(key)
  return e.ctrlKey === wanted.ctrl
    && e.altKey === wanted.alt
    && (e.shiftKey === wanted.shift || (symbol && !wanted.shift))
    && e.metaKey === wanted.meta
    && e.key.toLowerCase() === key
}

/**
 * Whether the combination has a modifier, so it can fire even while typing in a field. With `textShift`, Shift
 * doesn't count (Shift+Q is a capital Q in a field)
 */
export function comboHasModifier(combo: string[], textShift = false): boolean {
  return combo.some((k) => HOTKEY_MODIFIERS.includes(k) && !(textShift && k === 'shift'))
}

/** Whether the key went to something the user types in (a key without a modifier is text there, not a shortcut) */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el?.tagName) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
}

/** How a key of a combination reads on this platform: `mod` → ⌘ on Apple, Ctrl elsewhere; arrows, Enter… as symbols */
export function keyLabel(raw: string, mac = isMac): string {
  return raw
    .replace(/mod/gi, mac ? '⌘' : 'Ctrl')
    .replace(/ctrl/gi, mac ? '⌃' : 'Ctrl')
    .replace(/alt/gi, mac ? '⌥' : 'Alt')
    .replace(/shift/gi, mac ? '⇧' : 'Shift')
    .replace(/meta/gi, '⌘')
    .replace(/enter/gi, '↵')
    .replace(/escape/gi, 'Esc')
    .replace(/backspace/gi, '⌫')
    .replace(/delete/gi, '⌦')
    .replace(/arrowup/gi, '↑')
    .replace(/arrowdown/gi, '↓')
    .replace(/arrowleft/gi, '←')
    .replace(/arrowright/gi, '→')
}

/** Steps of a sequence: spaces separate steps, `+` joins a combination (spaces around a `+` are allowed) */
export function parseSteps(keys: string): string[] {
  return keys.trim().replace(/\s*\+\s*/g, '+').split(/\s+/).filter(Boolean)
}

const MODIFIER_ORDER = ['mod', 'ctrl', 'alt', 'shift', 'meta']

/** A combination in canonical form (modifiers in a fixed order, lowercase), so two spellings compare equal */
export function normalizeCombo(keys: string, mac = isMac): string {
  return parseSteps(keys)
    .map((step) => {
      const parts = parseCombo(step).map((p) => (p === 'cmd' || p === 'command' ? 'meta' : p === 'control' ? 'ctrl' : p === 'option' ? 'alt' : p))
      // `mod` is the platform's own key: on Apple it's meta, elsewhere ctrl, so `ctrl+k` and `mod+k` clash off Apple
      const mods = new Set(parts.filter((p) => MODIFIER_ORDER.includes(p)).map((p) => (p === 'mod' ? (mac ? 'meta' : 'ctrl') : p)))
      const key = parts.find((p) => !MODIFIER_ORDER.includes(p)) ?? ''
      return [...MODIFIER_ORDER.filter((m) => mods.has(m)), key].filter(Boolean).join('+')
    })
    .join(' ')
}

/**
 * The combination a keydown is (`null` while only modifiers are down). With `useMod`, the platform's command key
 * (⌘ on Apple, Ctrl elsewhere) is written `mod`, so the binding means the same thing on every platform
 */
export function comboFromEvent(e: KeyboardEvent, useMod = true, mac = isMac): string | null {
  if (MODIFIER_KEYS.includes(e.key)) return null
  const parts: string[] = []
  const modKey = mac ? e.metaKey : e.ctrlKey
  if (useMod && modKey) parts.push('mod')
  if (e.ctrlKey && !(useMod && !mac)) parts.push('ctrl')
  if (e.altKey) parts.push('alt')
  if (e.shiftKey) parts.push('shift')
  if (e.metaKey && !(useMod && mac)) parts.push('meta')
  let key = e.key === ' ' ? 'space' : e.key.toLowerCase()
  if (key === '+') key = 'plus'
  parts.push(key)
  return parts.join('+')
}
