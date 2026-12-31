// The room MFlow keeps around what it fits or centers (`padding`), and the level of detail for a zoom
import type { FlowLevel, FlowLevels, FlowPadding, FlowPaddingValue } from './useFlow'

export interface Insets { top: number; right: number; bottom: number; left: number }

/** The two sides together never take more than this much of the view: past it nothing would be left to fit in */
const MAX = 0.9

function px(v: FlowPaddingValue | undefined, size: number, fallback: number): number {
  if (v === undefined) return fallback * size
  const n = typeof v === 'number' ? v * size : v.trim().endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v)
  return Number.isFinite(n) ? Math.max(0, n) : fallback * size
}

/** `padding` in px on each side; a side left out of an object takes `fallback` (a fraction of the view) */
export function resolvePadding(padding: FlowPadding | undefined, size: { width: number; height: number }, fallback: number): Insets {
  const p = typeof padding === 'object' ? padding : { top: padding, right: padding, bottom: padding, left: padding }
  const pair = (a: FlowPaddingValue | undefined, b: FlowPaddingValue | undefined, total: number) => {
    const [x, y] = [px(a, total, fallback), px(b, total, fallback)]
    const k = x + y > total * MAX ? (total * MAX) / (x + y) : 1
    return [x * k, y * k] as const
  }
  const [left, right] = pair(p.left, p.right, size.width)
  const [top, bottom] = pair(p.top, p.bottom, size.height)
  return { top, right, bottom, left }
}

/** Past a threshold by this much before the level goes back, so a zoom resting on one doesn't flicker */
const SLACK = 1.06

/** The level of detail for a zoom, given the one it had */
export function levelFor(zoom: number, levels: boolean | FlowLevels | undefined, was: FlowLevel | undefined): FlowLevel {
  if (!levels) return 'near'
  const { far = 0.4, mid = 0.7 } = levels === true ? {} : levels
  if (zoom < far * (was === 'far' ? SLACK : 1)) return 'far'
  if (zoom < mid * (was === 'far' || was === 'mid' ? SLACK : 1)) return 'mid'
  return 'near'
}
