import { computed, ref, type ComputedRef, type WritableComputedRef } from 'vue'
import { onStoragePrefix, storageKey } from './_storageKeys'

/**
 * `'system'`: follow the device's "reduce motion" setting. `'always'`: cut animations down whatever it says (an
 * in-app setting, a kiosk). There's deliberately no "never": an app shouldn't animate against the user's setting
 */
export type ReducedMotionMode = 'system' | 'always'

const MOTION_KEY = 'm3-motion'
const inBrowser = typeof window !== 'undefined'

function readStored(): ReducedMotionMode | null {
  if (!inBrowser) return null
  let v: string | null = null
  try { v = localStorage.getItem(storageKey(MOTION_KEY)) } catch { /* storage blocked */ }
  return v === 'always' || v === 'system' ? v : null
}

// createM3UI({ reducedMotion }): the app's default, until the user picks
let appDefault: ReducedMotionMode = 'system'
const mode = ref<ReducedMotionMode>(readStored() ?? 'system')
const system = ref(false)

/** `data-m3-motion="reduce"` on <html>: what shouldReduceMotion() and the stylesheet read */
function apply(m: ReducedMotionMode) {
  if (!inBrowser) return
  const root = document.documentElement.dataset
  if (m === 'always') root.m3Motion = 'reduce'
  else delete root.m3Motion
}

// A stored choice applies before anything renders; without one, the page's own attribute (SSR) is left alone
if (inBrowser && readStored()) apply(mode.value)

onStoragePrefix(() => {
  mode.value = readStored() ?? appDefault
  apply(mode.value)
})

let listening = false
function listen() {
  if (listening || !inBrowser || !window.matchMedia) return
  listening = true
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
  system.value = mq.matches
  mq.addEventListener?.('change', (e) => { system.value = e.matches })
}

/** @internal createM3UI({ reducedMotion }): applied unless the user has already picked */
export function __setReducedMotionDefault(m: ReducedMotionMode) {
  appDefault = m
  if (readStored()) return
  mode.value = m
  apply(m)
}

/**
 * The "reduce motion" choice, switchable while the app runs (an accessibility setting in the app). `mode` is the
 * choice, stored like the theme; `reduced` is whether animations are cut down now, also when the user turns the
 * device's setting on. The library's components follow it; read `reduced` for your own animations
 */
export function useReducedMotion(): { mode: WritableComputedRef<ReducedMotionMode>; reduced: ComputedRef<boolean> } {
  listen()
  return {
    mode: computed({
      get: () => mode.value,
      set(m) {
        mode.value = m
        apply(m)
        try { localStorage.setItem(storageKey(MOTION_KEY), m) } catch { /* storage blocked */ }
      },
    }),
    reduced: computed(() => mode.value === 'always' || system.value),
  }
}

/** @internal Tests */
export function __resetReducedMotion() {
  mode.value = 'system'
  appDefault = 'system'
  if (inBrowser) delete document.documentElement.dataset.m3Motion
}
