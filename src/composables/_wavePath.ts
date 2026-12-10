/**
 * The M3 Expressive wave, as LinearWavyProgressModifiers.kt draws it: not a sine but a chain of quadratic
 * half-waves (`quadraticTo` with the control point a quarter wavelength in, at twice the amplitude), so each
 * half-wave is a parabola peaking at `amplitude`. The first half-wave after x = 0 bends toward +y (down on
 * screen), like Compose's. Used by MProgressBar's wavy variant and MDivider's `wavy` line.
 */

export interface WaveOptions {
  /** Length of one full wave (two half-waves), in px */
  wavelength: number
  /** Peak distance from the baseline, in px (0 draws a straight line) */
  amplitude: number
  /** The baseline (y, or x when vertical) */
  base?: number
  /**
   * How far along the wave the drawing starts, in px: the point drawn at x shows the wave at x + shift, so a
   * growing shift moves the wave toward x = 0 (Compose's waveOffset × wavelength).
   */
  shift?: number
  /** Run along y instead of x (a vertical wave, offsets on x) */
  vertical?: boolean
}

const r = (n: number) => Math.round(n * 100) / 100

/** Offset from the baseline of the wave at `x` (px, +y = down) */
export function waveOffset(x: number, wavelength: number, amplitude: number): number {
  if (!amplitude || !(wavelength > 0)) return 0
  const half = wavelength / 2
  const u = x / half
  const k = Math.floor(u)
  const f = u - k
  return (k % 2 === 0 ? 1 : -1) * 4 * amplitude * f * (1 - f)
}

/**
 * SVG path data for the wave from `x0` to `x1`, one exact quadratic segment per (partial) half-wave: each
 * half-wave is a parabola, so any piece of it is again a quadratic with its control point where the end
 * tangents meet.
 */
export function wavePath(x0: number, x1: number, o: WaveOptions): string {
  const base = o.base ?? 0
  const shift = o.shift ?? 0
  const pt = (along: number, off: number) => (o.vertical ? `${r(base + off)},${r(along)}` : `${r(along)},${r(base + off)}`)
  if (x1 <= x0) return ''
  if (!o.amplitude || !(o.wavelength > 0)) return `M${pt(x0, 0)}L${pt(x1, 0)}`
  const half = o.wavelength / 2
  const y = (x: number) => waveOffset(x + shift, o.wavelength, o.amplitude)
  // Slope at x, on the half-wave that starts at or after x (the right-hand derivative)
  const slope = (x: number) => {
    const u = (x + shift) / half
    const k = Math.floor(u)
    return ((k % 2 === 0 ? 1 : -1) * 4 * o.amplitude * (1 - 2 * (u - k))) / half
  }
  let d = `M${pt(x0, y(x0))}`
  let a = x0
  while (a < x1 - 1e-9) {
    // The next half-wave boundary after a (in drawing coordinates)
    const next = (Math.floor((a + shift) / half + 1e-9) + 1) * half - shift
    const b = Math.min(next, x1)
    const ya = y(a)
    // y(b) on the same half-wave as a: evaluate just inside it so a boundary doesn't flip the sign
    const yb = b === next ? 0 : y(b)
    const cy = ya + (slope(a) * (b - a)) / 2
    d += `Q${pt((a + b) / 2, cy)} ${pt(b, yb)}`
    a = b
  }
  return d
}
