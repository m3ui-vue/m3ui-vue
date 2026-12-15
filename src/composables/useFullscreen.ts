import { computed, getCurrentInstance, onBeforeUnmount, ref, toValue, type MaybeRefOrGetter, type WritableComputedRef } from 'vue'
import { hasOpenSurface } from './_useEscapeStack'

export interface UseFullscreen {
  /**
   * On while fullscreen: the browser's, or only this state where the browser has none or refused it. Writable:
   * setting it enters or leaves, so `v-model:fullscreen="isFullscreen"` on MFloorPlan works as is
   */
  isFullscreen: WritableComputedRef<boolean>
  /** Whether the browser has the Fullscreen API (false on iPhone Safari) */
  supported: boolean
  enter(): Promise<void>
  exit(): Promise<void>
  toggle(): Promise<void>
}

/**
 * Fullscreen for a page or part of it: `isFullscreen` (`v-model:fullscreen="isFullscreen"` on MFloorPlan, or use it
 * to grow your layout), `enter`, `exit` and `toggle`. It asks the browser for fullscreen on `target` (default the
 * whole page, `<html>`, so dialogs and menus teleported to `<body>` still show; the library also moves its overlays
 * into a fullscreen element of yours), with the browser's navigation UI hidden on phones, and follows the user leaving
 * it (Esc, the back gesture). Where the browser has no fullscreen (iPhone) or refuses it (an iframe without
 * allowfullscreen), `isFullscreen` still turns on, for a layout that grows by CSS, and Escape turns it off (unless
 * that Escape closed something else, such as a dialog).
 */
export function useFullscreen(target?: MaybeRefOrGetter<HTMLElement | null | undefined>): UseFullscreen {
  const on = ref(false)
  /** The browser's fullscreen really is on (else `on` is only our state, and Escape is ours to handle) */
  let native = false
  const hasDoc = typeof document !== 'undefined'
  const supported = hasDoc && typeof document.documentElement.requestFullscreen === 'function'
  const el = () => toValue(target) ?? (hasDoc ? document.documentElement : null)

  function onChange() {
    // Left by the browser (Esc, a gesture), or entered elsewhere: follow it
    native = !!document.fullscreenElement && document.fullscreenElement === el()
    on.value = native
  }
  // An Escape that something open (a dialog, a menu) takes isn't ours: checked before their handlers close it
  let surfaceOpen = false
  const onKeyCapture = (e: KeyboardEvent) => {
    if (e.key === 'Escape') surfaceOpen = hasOpenSurface()
  }
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !on.value || native || e.defaultPrevented || surfaceOpen) return
    on.value = false
  }

  async function enter() {
    on.value = true
    const t = el()
    if (!supported || !t || document.fullscreenElement === t) return
    try {
      await t.requestFullscreen({ navigationUI: 'hide' })
      native = document.fullscreenElement === t
    } catch {
      // Refused (not from a user gesture, an iframe without allowfullscreen): the state alone, as without the API
      native = false
    }
  }
  async function exit() {
    on.value = false
    if (supported && document.fullscreenElement) await document.exitFullscreen().catch(() => {})
    native = false
  }
  const toggle = () => (on.value ? exit() : enter())

  const isFullscreen = computed({
    get: () => on.value,
    set: (v: boolean) => {
      if (v !== on.value) void (v ? enter() : exit())
    },
  })

  if (hasDoc) {
    window.addEventListener('keydown', onKeyCapture, true)
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('keydown', onKey)
    if (getCurrentInstance()) {
      onBeforeUnmount(() => {
        window.removeEventListener('keydown', onKeyCapture, true)
        document.removeEventListener('fullscreenchange', onChange)
        document.removeEventListener('keydown', onKey)
        if (on.value) void exit()
      })
    }
  }
  return { isFullscreen, supported, enter, exit, toggle }
}
