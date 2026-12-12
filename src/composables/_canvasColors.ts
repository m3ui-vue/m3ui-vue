// Internal: colors for the math canvases (MPlot3D, MVectorField's particles, MComplexPlane's domain coloring).
// A canvas can't read CSS variables, so roles are resolved on the component's own element (an MScheme around it
// counts) and redrawn when the theme changes.
import { watch } from 'vue'
import { parseColor, useThemeTokens } from './useThemeTokens'
import type { RGB } from './_plot3d'

const ROLE = /^[a-z][a-z-]*$/

/** An M3 role (`primary`, `outline-variant`) or a hex / rgb() color as [r, g, b]; gray when it can't be read */
export function resolveRgb(el: Element | null | undefined, color: string): RGB {
  let value = color
  if (ROLE.test(color) && el && typeof getComputedStyle !== 'undefined') {
    value = getComputedStyle(el).getPropertyValue(`--color-${color}`).trim() || color
  }
  const c = parseColor(value)
  return c ? [c[0], c[1], c[2]] : [128, 128, 128]
}

/** Calls `redraw` whenever light/dark, the palette or the contrast changes (following the switch's fade) */
export function onThemeChange(redraw: () => void) {
  const tokens = useThemeTokens(['primary', 'surface', 'on-surface'] as const, { live: true })
  watch(tokens, redraw)
}

/** Sizes a canvas for the device's pixel ratio (capped at 2) and returns its 2D context scaled to CSS px */
export function fitCanvas(canvas: HTMLCanvasElement | null, W: number, H: number): CanvasRenderingContext2D | null {
  if (!canvas || !W || !H) return null
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)
  const w = Math.round(W * dpr), h = Math.round(H * dpr)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  let ctx: CanvasRenderingContext2D | null = null
  try { ctx = canvas.getContext('2d') } catch { ctx = null }
  if (!ctx) return null
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}
