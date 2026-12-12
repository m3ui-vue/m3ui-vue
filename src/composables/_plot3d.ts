// The engine under MPlot3D, without dependencies: a surface z = f(x, y) (or a parametric one of u, v) sampled on a
// grid, normalized into a box, seen by an orbit camera (yaw around the vertical, pitch above the horizon, a mild
// perspective) and cut into quads sorted back to front for a painter's-algorithm canvas. Pure functions, so they're
// tested without a canvas.

export interface Camera3D {
  /** Turn around the vertical axis, radians */
  yaw: number
  /** Height above the horizon, radians (−π/2..π/2) */
  pitch: number
  /** 1 fits the box in the view */
  zoom: number
}

export const DEFAULT_CAMERA: Camera3D = { yaw: -0.65, pitch: 0.5, zoom: 1 }

export interface SurfaceMesh {
  /** Samples along u (x) and v (y): (rows + 1) × (cols + 1) vertices */
  rows: number
  cols: number
  /** Box coordinates of each vertex, x y z interleaved, about −1..1 */
  box: Float64Array
  /** Data coordinates of each vertex, x y z interleaved */
  data: Float64Array
  /** Whether a vertex is defined (a finite z inside the range) */
  ok: Uint8Array
  bounds: { x: [number, number]; y: [number, number]; z: [number, number] }
  /** Half sizes of the box in box units */
  half: { x: number; y: number; z: number }
}

type F2 = (a: number, b: number) => number

/** Robust z range: the finite values' min / max, trimmed to the 2nd–98th percentile when a few spikes dwarf the rest */
export function autoRange(values: number[]): [number, number] {
  const finite = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!finite.length) return [-1, 1]
  let lo = finite[0]!, hi = finite[finite.length - 1]!
  const p = (q: number) => finite[Math.min(finite.length - 1, Math.max(0, Math.round(q * (finite.length - 1))))]!
  const plo = p(0.02), phi = p(0.98)
  if (phi > plo && hi - lo > (phi - plo) * 4) { lo = plo; hi = phi }
  if (hi - lo < 1e-12) { lo -= 1; hi += 1 }
  return [lo, hi]
}

/** z = f(x, y) on a `resolution` × `resolution` grid; x and y fill a square box, z a box `zAspect` as tall */
export function sampleSurface(f: F2, xr: [number, number], yr: [number, number], resolution: number, zRange?: [number, number], zAspect = 0.7): SurfaceMesh {
  const n = Math.max(2, Math.min(200, Math.round(resolution)))
  const count = (n + 1) * (n + 1)
  const data = new Float64Array(count * 3)
  const zs: number[] = []
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const x = xr[0] + ((xr[1] - xr[0]) * i) / n
      const y = yr[0] + ((yr[1] - yr[0]) * j) / n
      let z = NaN
      try { z = f(x, y) } catch { /* undefined there */ }
      const k = (i * (n + 1) + j) * 3
      data[k] = x; data[k + 1] = y; data[k + 2] = z
      zs.push(z)
    }
  }
  const zb = zRange ?? autoRange(zs)
  return finish(n, n, data, { x: xr, y: yr, z: zb }, { x: 1, y: 1, z: zAspect }, true)
}

/** A parametric surface (x(u, v), y(u, v), z(u, v)); its box keeps the data's proportions (a sphere stays round) */
export function sampleParametricSurface(fx: F2, fy: F2, fz: F2, ur: [number, number], vr: [number, number], resolution: number): SurfaceMesh {
  const n = Math.max(2, Math.min(200, Math.round(resolution)))
  const count = (n + 1) * (n + 1)
  const data = new Float64Array(count * 3)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const u = ur[0] + ((ur[1] - ur[0]) * i) / n
      const v = vr[0] + ((vr[1] - vr[0]) * j) / n
      const k = (i * (n + 1) + j) * 3
      const xyz = [fx(u, v), fy(u, v), fz(u, v)]
      for (let c = 0; c < 3; c++) {
        data[k + c] = xyz[c]!
        if (Number.isFinite(xyz[c]!)) { lo[c] = Math.min(lo[c]!, xyz[c]!); hi[c] = Math.max(hi[c]!, xyz[c]!) }
      }
    }
  }
  const span = (c: number) => (Number.isFinite(hi[c]! - lo[c]!) ? Math.max(hi[c]! - lo[c]!, 1e-9) : 2)
  const big = Math.max(span(0), span(1), span(2))
  const bounds = {
    x: (Number.isFinite(lo[0]!) ? [lo[0]!, lo[0]! + span(0)] : [-1, 1]) as [number, number],
    y: (Number.isFinite(lo[1]!) ? [lo[1]!, lo[1]! + span(1)] : [-1, 1]) as [number, number],
    z: (Number.isFinite(lo[2]!) ? [lo[2]!, lo[2]! + span(2)] : [-1, 1]) as [number, number],
  }
  return finish(n, n, data, bounds, { x: span(0) / big, y: span(1) / big, z: span(2) / big }, false)
}

function finish(rows: number, cols: number, data: Float64Array, bounds: SurfaceMesh['bounds'], half: SurfaceMesh['half'], clipZ: boolean): SurfaceMesh {
  const count = data.length / 3
  const box = new Float64Array(count * 3)
  const ok = new Uint8Array(count)
  const [x0, x1] = bounds.x, [y0, y1] = bounds.y, [z0, z1] = bounds.z
  const tol = (z1 - z0) * 1e-9
  for (let i = 0; i < count; i++) {
    const x = data[i * 3]!, y = data[i * 3 + 1]!, z = data[i * 3 + 2]!
    const good = Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && (!clipZ || (z >= z0 - tol && z <= z1 + tol))
    ok[i] = good ? 1 : 0
    box[i * 3] = ((x - x0) / (x1 - x0 || 1) * 2 - 1) * half.x
    box[i * 3 + 1] = ((y - y0) / (y1 - y0 || 1) * 2 - 1) * half.y
    box[i * 3 + 2] = ((z - z0) / (z1 - z0 || 1) * 2 - 1) * half.z
  }
  return { rows, cols, box, data, ok, bounds, half }
}

/** Eye distance in box units; small enough for a hint of depth, far enough not to distort */
const EYE = 5

/** Box point → [screen x, screen y, depth] (depth grows away from the camera) */
export type Projector = (x: number, y: number, z: number) => [number, number, number]

export function projector(cam: Camera3D, W: number, H: number): Projector {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw)
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch)
  const scale = Math.min(W, H) * 0.34 * cam.zoom
  const ox = W / 2, oy = H / 2
  return (x, y, z) => {
    const x1 = x * cy - y * sy
    const y1 = x * sy + y * cy
    const up = z * cp + y1 * sp
    const depth = y1 * cp - z * sp
    const s = EYE / (EYE + depth)
    return [ox + x1 * s * scale, oy - up * s * scale, depth]
  }
}

/** The depth component of a direction (normal) in box space: > 0 points away from the camera */
export function directionDepth(cam: Camera3D, x: number, y: number, z: number): number {
  const y1 = x * Math.sin(cam.yaw) + y * Math.cos(cam.yaw)
  return y1 * Math.cos(cam.pitch) - z * Math.sin(cam.pitch)
}

export interface Quad {
  /** Screen corners x0 y0 … x3 y3 */
  pts: [number, number, number, number, number, number, number, number]
  depth: number
  /** Height in the z range, 0..1, for the color ramp */
  t: number
  /** Light on the quad, 0..1 (two-sided) */
  light: number
  /** Data coordinates of its center */
  center: [number, number, number]
}

// A light from above, behind the viewer's left shoulder, fixed to the camera
const LIGHT = (() => { const v = [-0.45, -0.55, 0.7]; const l = Math.hypot(...v); return v.map((c) => c / l) as [number, number, number] })()

/** The mesh's defined quads, projected and sorted back to front */
export function buildQuads(mesh: SurfaceMesh, cam: Camera3D, project: Projector): Quad[] {
  const { rows, cols, box, data, ok } = mesh
  const stride = cols + 1
  const scr = new Float64Array(box.length)
  for (let i = 0; i < box.length; i += 3) {
    const [a, b, d] = project(box[i]!, box[i + 1]!, box[i + 2]!)
    scr[i] = a; scr[i + 1] = b; scr[i + 2] = d
  }
  // The light in box space: undo the camera's turn so it stays put on screen while the surface rotates
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch)
  // view axes in box space: right, toward far, up
  const right = [cy, -sy, 0]
  const far = [sy * cp, cy * cp, -sp]
  const upv = [sy * sp, cy * sp, cp]
  const L = [0, 1, 2].map((c) => right[c]! * LIGHT[0] + far[c]! * LIGHT[1] + upv[c]! * LIGHT[2])
  const hz = mesh.half.z || 1
  const out: Quad[] = []
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * stride + j, b = (i + 1) * stride + j, c = (i + 1) * stride + j + 1, d = i * stride + j + 1
      if (!ok[a] || !ok[b] || !ok[c] || !ok[d]) continue
      // Normal from the two diagonals
      const ux = box[c * 3]! - box[a * 3]!, uy = box[c * 3 + 1]! - box[a * 3 + 1]!, uz = box[c * 3 + 2]! - box[a * 3 + 2]!
      const vx = box[d * 3]! - box[b * 3]!, vy = box[d * 3 + 1]! - box[b * 3 + 1]!, vz = box[d * 3 + 2]! - box[b * 3 + 2]!
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const nl = Math.hypot(nx, ny, nz) || 1
      nx /= nl; ny /= nl; nz /= nl
      const light = Math.abs(nx * L[0]! + ny * L[1]! + nz * L[2]!)
      const zc = (box[a * 3 + 2]! + box[b * 3 + 2]! + box[c * 3 + 2]! + box[d * 3 + 2]!) / 4
      out.push({
        pts: [scr[a * 3]!, scr[a * 3 + 1]!, scr[b * 3]!, scr[b * 3 + 1]!, scr[c * 3]!, scr[c * 3 + 1]!, scr[d * 3]!, scr[d * 3 + 1]!],
        depth: (scr[a * 3 + 2]! + scr[b * 3 + 2]! + scr[c * 3 + 2]! + scr[d * 3 + 2]!) / 4,
        t: Math.max(0, Math.min(1, (zc / hz + 1) / 2)),
        light,
        center: [0, 1, 2].map((k) => (data[a * 3 + k]! + data[b * 3 + k]! + data[c * 3 + k]! + data[d * 3 + k]!) / 4) as [number, number, number],
      })
    }
  }
  out.sort((p, q) => q.depth - p.depth)
  return out
}

export type RGB = [number, number, number]

/** A color along evenly spaced stops, t in 0..1 */
export function rampColor(stops: RGB[], t: number): RGB {
  if (!stops.length) return [128, 128, 128]
  if (stops.length === 1) return stops[0]!
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = x - i
  const a = stops[i]!, b = stops[i + 1]!
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

/** Lit color: from 55% of the color in shadow to the full color, plus a little white in the highlight */
export function shade(c: RGB, light: number): RGB {
  const k = 0.55 + 0.45 * light
  const w = Math.max(0, light - 0.85) * 0.8
  return [c[0] * k + (255 - c[0] * k) * w, c[1] * k + (255 - c[1] * k) * w, c[2] * k + (255 - c[2] * k) * w]
}

export const rgbString = (c: RGB, alpha = 1) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${alpha})`

/** Whether (px, py) is inside the quad on screen (crossing count) */
export function pointInQuad(q: Quad['pts'], px: number, py: number): boolean {
  let inside = false
  for (let i = 0, j = 3; i < 4; j = i++) {
    const xi = q[i * 2]!, yi = q[i * 2 + 1]!, xj = q[j * 2]!, yj = q[j * 2 + 1]!
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** The 8 corners of the box, and its 6 faces as corner indices with their outward normals */
export function boxCorners(half: SurfaceMesh['half']): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = []
  for (const z of [-1, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) out.push([x * half.x, y * half.y, z * half.z])
  return out
}
export const BOX_FACES: Array<{ corners: [number, number, number, number]; normal: [number, number, number] }> = [
  { corners: [0, 1, 3, 2], normal: [0, 0, -1] },
  { corners: [4, 5, 7, 6], normal: [0, 0, 1] },
  { corners: [0, 1, 5, 4], normal: [0, -1, 0] },
  { corners: [2, 3, 7, 6], normal: [0, 1, 0] },
  { corners: [0, 2, 6, 4], normal: [-1, 0, 0] },
  { corners: [1, 3, 7, 5], normal: [1, 0, 0] },
]
