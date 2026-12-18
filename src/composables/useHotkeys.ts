// Keyboard shortcuts for a component, released when it unmounts. One document listener serves every registration;
// the registry behind it is also what a command palette, a cheat sheet or a shortcut editor read
// (`useHotkeyRegistry`). A binding is a combination (`mod+k`, `shift+/`) or a sequence of them separated by spaces
// (`g i`: g, then i within a second, as on GitHub or Gmail); `mod` is ⌘ on Apple platforms and Ctrl elsewhere.
//
// Modal surfaces: while a dialog, sheet or other modal surface is open, only the shortcuts registered from inside it
// (or marked `global`) fire, so the page under a dialog doesn't react to keys meant for the dialog.
import {
  computed, getCurrentInstance, onBeforeUnmount, onMounted, ref, shallowReactive, toValue, watch,
  type ComputedRef, type MaybeRefOrGetter, type Ref,
} from 'vue'
import { comboHasModifier, isTypingTarget, keyLabel, matchesCombo, MODIFIER_KEYS, parseCombo, parseSteps } from './_hotkeys'
import { hasOpenSurface } from './_useEscapeStack'

export type HotkeyHandler = (e: KeyboardEvent) => void

export interface HotkeyOptions {
  /** What the shortcut does */
  run: HotkeyHandler
  /** What it does, in words: listed by `useHotkeyRegistry()` (command palette, cheat sheet, shortcut editor) */
  description?: string
  /** A section to list it under */
  group?: string
  /**
   * A stable id: lets `useHotkeyRegistry().overrides` (an `MShortcutEditor`'s v-model) rebind it. Defaults to the
   * keys as written
   */
  id?: string
  /** Leading icon where it's listed (Material Symbols) */
  icon?: string
  /** Off for now */
  disabled?: boolean
  /**
   * Fire while typing in a field even without a modifier (by default a plain key is text there; a combination
   * with Ctrl/⌘/Alt fires anyway)
   */
  allowInInputs?: boolean
  /** Fire even while a modal surface opened elsewhere is on top */
  global?: boolean
  /** Call `preventDefault()` on the key that fires it (default true) */
  preventDefault?: boolean
}

export interface UseHotkeysOptions {
  /** Turn every binding of this call on and off */
  enabled?: MaybeRefOrGetter<boolean>
  /** Only while focus is inside this element (a panel, an editor) */
  target?: MaybeRefOrGetter<HTMLElement | null | undefined>
  /** A section for the bindings that don't name their own */
  group?: string
  /** Every binding of this call fires even under a modal surface opened elsewhere */
  global?: boolean
}

/** A registered shortcut, as `useHotkeyRegistry()` lists it */
export interface RegisteredHotkey {
  id: string
  /** The keys in effect (an override if one is set) */
  keys: string
  /** The keys it was registered with */
  defaultKeys: string
  /** The keys for display: `⌘+k` on Apple, `Ctrl+k` elsewhere; a sequence's steps separated by spaces */
  label: string
  description?: string
  group?: string
  icon?: string
  /** Runs it, as if pressed */
  run: () => void
}

interface Entry {
  id: string
  defaultKeys: string
  options: HotkeyOptions
  call: UseHotkeysOptions
  /** The element the registering component renders, to know whether it sits inside an open modal surface */
  scope: () => Element | null
  /** Which one fires first: later calls first, within a call the order written */
  order: number
  /** Registration order, for listing */
  seq: number
}

// The next step of a sequence has to come within this long
export const HOTKEY_SEQUENCE_TIMEOUT = 1000

const entries = shallowReactive<Entry[]>([])
/** Rebound keys by binding id (the v-model of an MShortcutEditor) */
const overrides: Ref<Record<string, string>> = ref({})
let order = 0
let seq = 0
let listening = false

const keysOf = (e: Entry) => overrides.value[e.id] ?? e.defaultKeys

function isActive(e: Entry): boolean {
  if (e.options.disabled) return false
  if (e.call.enabled !== undefined && !toValue(e.call.enabled)) return false
  return true
}

/** Whether a binding may fire for this key, by where focus is and what's open */
function inScope(e: Entry, ev: KeyboardEvent): boolean {
  if (e.call.target !== undefined) {
    const t = toValue(e.call.target)
    const focus = (ev.target as Node | null) ?? document.activeElement
    if (!t || !focus || !t.contains(focus)) return false
  }
  if (e.options.global || e.call.global || !hasOpenSurface()) return true
  // A modal surface is open: only bindings registered from inside it (the one holding focus) fire
  const active = document.activeElement
  const modal = active?.closest('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')
  const scope = e.scope()
  return !!modal && !!scope && modal.contains(scope)
}

let progress = new Map<Entry, number>()
let lastKeyAt = 0

function onKeydown(ev: KeyboardEvent) {
  // Pressing Shift on its way to `shift+/` isn't a step, nor does it break a sequence
  if (MODIFIER_KEYS.includes(ev.key)) return
  const typing = isTypingTarget(ev.target)
  const now = Date.now()
  if (now - lastKeyAt > HOTKEY_SEQUENCE_TIMEOUT) progress = new Map()
  lastKeyAt = now

  const next = new Map<Entry, number>()
  let completed: Entry | null = null
  let continued = false
  let single: Entry | null = null
  // The newest registration wins (an open panel over the page); within one call, the first listed
  const ordered = [...entries].sort((a, b) => b.order - a.order)
  for (const e of ordered) {
    if (!isActive(e)) continue
    const steps = parseSteps(keysOf(e)).map(parseCombo)
    if (!steps.length) continue
    // A key without a modifier is text in a field: the shortcut doesn't fire there
    if (typing && !e.options.allowInInputs && steps.some((c) => !comboHasModifier(c))) continue
    if (!inScope(e, ev)) continue
    if (steps.length === 1) {
      if (!single && matchesCombo(steps[0]!, ev)) single = e
      continue
    }
    const done = progress.get(e) ?? 0
    let reached = 0
    if (done > 0 && matchesCombo(steps[done]!, ev)) { reached = done + 1; continued = true }
    else if (matchesCombo(steps[0]!, ev)) reached = 1
    if (reached === steps.length) completed ??= e
    else if (reached > 0) next.set(e, reached)
  }

  const fire = (e: Entry) => {
    if (e.options.preventDefault !== false) ev.preventDefault()
    e.options.run(ev)
  }
  if (completed) {
    progress = new Map()
    fire(completed)
    return
  }
  progress = next
  // A key that carries a sequence on (the i of `g i`) belongs to it, not to a single-key binding
  if (continued) { ev.preventDefault(); return }
  if (single) fire(single)
}

function listen(on: boolean) {
  if (typeof document === 'undefined' || on === listening) return
  listening = on
  if (on) document.addEventListener('keydown', onKeydown)
  else document.removeEventListener('keydown', onKeydown)
}

function normalize(value: HotkeyHandler | HotkeyOptions): HotkeyOptions {
  return typeof value === 'function' ? { run: value } : value
}

/**
 * Registers keyboard shortcuts while the calling component is mounted (or until `stop()` when called outside one).
 *
 * ```ts
 * useHotkeys({
 *   'mod+k': { run: openSearch, description: 'Search' },
 *   'g i': { run: () => router.push('/inbox'), description: 'Go to inbox', group: 'Navigation' },
 *   '?': showCheatSheet,
 * })
 * ```
 *
 * The bindings can be a ref or a getter, re-read when they change.
 */
export function useHotkeys(
  bindings: MaybeRefOrGetter<Record<string, HotkeyHandler | HotkeyOptions>>,
  options: UseHotkeysOptions = {},
): { stop: () => void } {
  const instance = getCurrentInstance()
  const scope = () => {
    const el = instance?.proxy?.$el as Node | null | undefined
    // A fragment root or a text node: its parent element sits where the component does
    return el ? (el.nodeType === 1 ? (el as Element) : el.parentElement) : null
  }
  const mine: Entry[] = []
  let stopped = false

  function sync() {
    if (stopped) return
    for (const e of mine) {
      const i = entries.indexOf(e)
      if (i >= 0) entries.splice(i, 1)
    }
    mine.length = 0
    const base = order++
    let k = 0
    for (const [keys, value] of Object.entries(toValue(bindings))) {
      const opts = normalize(value)
      const entry: Entry = {
        id: opts.id ?? keys,
        defaultKeys: keys,
        options: { ...opts, group: opts.group ?? options.group },
        call: options,
        scope,
        // Later calls first; within a call, the order written
        order: base - k++ / 1000,
        seq: seq++,
      }
      mine.push(entry)
      entries.push(entry)
    }
    listen(entries.length > 0)
  }

  function stop() {
    for (const e of mine) {
      const i = entries.indexOf(e)
      if (i >= 0) entries.splice(i, 1)
    }
    mine.length = 0
    stopped = true
    listen(entries.length > 0)
  }

  if (typeof document !== 'undefined') {
    if (instance) {
      onMounted(sync)
      onBeforeUnmount(stop)
      // Re-register when the bindings change (a ref or a getter); the scope element exists once mounted
      let mounted = false
      onMounted(() => { mounted = true })
      watch(() => toValue(bindings), () => { if (mounted) sync() }, { deep: true })
    } else sync()
  }
  return { stop }
}

/**
 * Every shortcut registered with `useHotkeys` (and `MHotkeys`) that's on right now, for a command palette, a cheat
 * sheet or a shortcut editor, plus `overrides`: rebound keys by binding id. Bind an `MShortcutEditor` to them and the
 * shortcuts follow live:
 *
 * ```vue
 * <MShortcutEditor v-model="overrides" :commands="commands" />
 * ```
 */
export function useHotkeyRegistry(): {
  hotkeys: ComputedRef<RegisteredHotkey[]>
  commands: ComputedRef<{ id: string; label: string; group?: string; icon?: string; defaultKeys: string }[]>
  overrides: Ref<Record<string, string>>
} {
  const hotkeys = computed<RegisteredHotkey[]>(() => {
    const seen = new Set<string>()
    const list: RegisteredHotkey[] = []
    // Newest first so a rebinding of the same id wins, then back to registration order
    for (const e of [...entries].sort((a, b) => b.seq - a.seq)) {
      if (!isActive(e) || seen.has(e.id)) continue
      seen.add(e.id)
      const keys = keysOf(e)
      list.push({
        id: e.id,
        keys,
        defaultKeys: e.defaultKeys,
        label: parseSteps(keys).map((step) => keyLabel(step)).join(' '),
        description: e.options.description,
        group: e.options.group,
        icon: e.options.icon,
        run: () => e.options.run(new KeyboardEvent('keydown')),
      })
    }
    return list.reverse()
  })
  const commands = computed(() => hotkeys.value
    .filter((h) => h.description)
    .map((h) => ({ id: h.id, label: h.description!, group: h.group, icon: h.icon, defaultKeys: h.defaultKeys })))
  return { hotkeys, commands, overrides }
}

/** Internal: drops every registration and override (tests) */
export function __resetHotkeys() {
  entries.splice(0)
  overrides.value = {}
  progress = new Map()
  listen(false)
}
