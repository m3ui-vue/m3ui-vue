// Small helpers shared by the interactive figures of /math (MNumberLine, MUnitCircle, MFractionBar)

/** Drops floating point noise: 0.1 + 0.2 → 0.3 */
export const clean = (v: number) => (Number.isFinite(v) ? +v.toPrecision(12) : v)

/** The nearest multiple of `step` counted from `origin` (no snapping when step is 0) */
export function snapTo(v: number, step: number, origin = 0): number {
  if (!step) return v
  return clean(origin + Math.round((v - origin) / step) * step)
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** The M3 color roles a figure's marks can take, as Tailwind classes */
export type FigureColor = 'primary' | 'secondary' | 'tertiary' | 'error'
export const FIGURE_COLORS: Record<FigureColor, { bg: string; text: string; on: string; onFill: string; border: string; stroke: string; fill: string }> = {
  primary: { bg: 'bg-primary', text: 'text-primary', on: 'text-on-primary', onFill: 'fill-on-primary', border: 'border-primary', stroke: 'stroke-primary', fill: 'fill-primary' },
  secondary: { bg: 'bg-secondary', text: 'text-secondary', on: 'text-on-secondary', onFill: 'fill-on-secondary', border: 'border-secondary', stroke: 'stroke-secondary', fill: 'fill-secondary' },
  tertiary: { bg: 'bg-tertiary', text: 'text-tertiary', on: 'text-on-tertiary', onFill: 'fill-on-tertiary', border: 'border-tertiary', stroke: 'stroke-tertiary', fill: 'fill-tertiary' },
  error: { bg: 'bg-error', text: 'text-error', on: 'text-on-error', onFill: 'fill-on-error', border: 'border-error', stroke: 'stroke-error', fill: 'fill-error' },
}
