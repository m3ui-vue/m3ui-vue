import { shallowRef } from 'vue'

/*
 * Internal (not exported from index.ts): where overlays go (tooltips, menus, dialogs, toasts, effects). Normally
 * <body>; while an element is in fullscreen only it and what's inside it are drawn, so overlays go into it instead
 * (a menu opened from a fullscreen video player's controls, a tooltip in a fullscreen dashboard). An element that
 * can't hold children (a <video>, an <img>, a <canvas>, an <iframe>) leaves them on <body>.
 */

const VOID = new Set(['VIDEO', 'AUDIO', 'IMG', 'CANVAS', 'IFRAME', 'SVG', 'svg', 'OBJECT', 'EMBED'])

function current(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const el = document.fullscreenElement as HTMLElement | null
  return el && !VOID.has(el.tagName) ? el : null
}

/** The element in fullscreen that overlays go into, or null (then <body>); reactive */
export const fullscreenRoot = shallowRef<HTMLElement | null>(null)
let listening = false
/** Starts following fullscreen changes (once, on first use) */
export function trackFullscreen() {
  if (listening || typeof document === 'undefined') return
  listening = true
  fullscreenRoot.value = current()
  document.addEventListener('fullscreenchange', () => { fullscreenRoot.value = current() })
}

/** Where to append an overlay made by hand (v-tooltip, effect canvases) right now */
export function overlayRoot(): HTMLElement {
  return current() ?? document.body
}
