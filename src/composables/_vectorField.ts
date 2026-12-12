// Internal: the math under MVectorField. Pure functions over F(x, y) = (u, v) in plot units.
import { niceStep, type PlotView } from './_plotSampling'

export type Field = (x: number, y: number) => [number, number]

export interface Arrow { x: number; y: number; u: number; v: number; mag: number }

/** Arrows on a grid fixed to the plane (so they don't swim while panning), about `spacing` px apart */
export function arrowGrid(f: Field, view: PlotView, W: number, spacing: number): { arrows: Arrow[]; step: number; maxMag: number } {
  const step = niceStep(view.xMax - view.xMin, Math.max(1, W / Math.max(8, spacing)))
  const arrows: Arrow[] = []
  let maxMag = 0
  const i0 = Math.ceil(view.xMin / step - 0.5), i1 = Math.floor(view.xMax / step - 0.5)
  const j0 = Math.ceil(view.yMin / step - 0.5), j1 = Math.floor(view.yMax / step - 0.5)
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > 6000) return { arrows, step, maxMag }
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      // Cell centers, so the axes (often where a field is 0 or undefined) fall between arrows
      const x = (i + 0.5) * step, y = (j + 0.5) * step
      let u = NaN, v = NaN
      try { [u, v] = f(x, y) } catch { /* undefined there */ }
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue
      const mag = Math.hypot(u, v)
      if (mag > maxMag) maxMag = mag
      arrows.push({ x, y, u, v, mag })
    }
  }
  return { arrows, step, maxMag }
}

/** One Runge–Kutta 4 step of length h along the field's direction (unit speed); null where it's undefined or still */
export function rk4Direction(f: Field, x: number, y: number, h: number): [number, number] | null {
  const dir = (px: number, py: number): [number, number] | null => {
    let u: number, v: number
    try { [u, v] = f(px, py) } catch { return null }
    const m = Math.hypot(u, v)
    if (!Number.isFinite(m) || m < 1e-12) return null
    return [u / m, v / m]
  }
  const k1 = dir(x, y); if (!k1) return null
  const k2 = dir(x + (h / 2) * k1[0], y + (h / 2) * k1[1]); if (!k2) return null
  const k3 = dir(x + (h / 2) * k2[0], y + (h / 2) * k2[1]); if (!k3) return null
  const k4 = dir(x + h * k3[0], y + h * k3[1]); if (!k4) return null
  return [x + (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), y + (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])]
}

/**
 * The streamline through a seed, both ways, in steps of `h` plot units: stops where the field is undefined or still,
 * after `maxSteps` each way, well outside the view, or when it closes on itself (an orbit)
 */
export function streamline(f: Field, seed: { x: number; y: number }, view: PlotView, h: number, maxSteps = 1500): Array<[number, number]> {
  const pad = Math.max(view.xMax - view.xMin, view.yMax - view.yMin)
  const outside = (x: number, y: number) => x < view.xMin - pad || x > view.xMax + pad || y < view.yMin - pad || y > view.yMax + pad
  const walk = (sign: number) => {
    const pts: Array<[number, number]> = []
    let x = seed.x, y = seed.y
    for (let i = 0; i < maxSteps; i++) {
      const next = rk4Direction(f, x, y, sign * h)
      if (!next || outside(next[0], next[1])) break
      ;[x, y] = next
      pts.push([x, y])
      // Back near the seed after going somewhere: a closed orbit
      if (i > 20 && Math.hypot(x - seed.x, y - seed.y) < h * 0.75) { pts.push([seed.x, seed.y]); return { pts, closed: true } }
    }
    return { pts, closed: false }
  }
  const fwd = walk(1)
  if (fwd.closed) return [[seed.x, seed.y], ...fwd.pts]
  const back = walk(-1)
  return [...back.pts.reverse(), [seed.x, seed.y], ...fwd.pts]
}

/** Divergence and curl at a point (central differences) */
export function divCurl(f: Field, x: number, y: number, h = 1e-4): { div: number; curl: number } {
  const [ux1, vx1] = f(x + h, y), [ux0, vx0] = f(x - h, y)
  const [uy1, vy1] = f(x, y + h), [uy0, vy0] = f(x, y - h)
  return { div: (ux1 - ux0) / (2 * h) + (vy1 - vy0) / (2 * h), curl: (vx1 - vx0) / (2 * h) - (uy1 - uy0) / (2 * h) }
}
