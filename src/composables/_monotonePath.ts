// Internal: an SVG path through a row of points, straight or as a smooth curve (MSparkline, MEqualizer)
type Points = readonly (readonly [number, number])[]

export function straightPath(pts: Points): string {
  return pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(2)},${py.toFixed(2)}`).join('')
}

/** Monotone cubic (Fritsch–Carlson): a smooth curve that never bulges past its points. `x` must increase */
export function monotonePath(pts: Points): string {
  if (pts.length < 2) return pts.length ? `M${pts[0]![0]},${pts[0]![1]}` : ''
  const n = pts.length
  const dx = [], dy = [], m = [], tan: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1]![0] - pts[i]![0])
    dy.push(pts[i + 1]![1] - pts[i]![1])
    m.push(dy[i]! / dx[i]!)
  }
  tan.push(m[0]!)
  for (let i = 1; i < n - 1; i++) tan.push(m[i - 1]! * m[i]! <= 0 ? 0 : (m[i - 1]! + m[i]!) / 2)
  tan.push(m[n - 2]!)
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tan[i] = 0
      tan[i + 1] = 0
      continue
    }
    const a = tan[i]! / m[i]!
    const b = tan[i + 1]! / m[i]!
    const h = a * a + b * b
    if (h > 9) {
      const k = 3 / Math.sqrt(h)
      tan[i] = k * a * m[i]!
      tan[i + 1] = k * b * m[i]!
    }
  }
  let d = `M${pts[0]![0].toFixed(2)},${pts[0]![1].toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!
    const [x1, y1] = pts[i + 1]!
    const c = dx[i]! / 3
    d += `C${(x0 + c).toFixed(2)},${(y0 + tan[i]! * c).toFixed(2)} ${(x1 - c).toFixed(2)},${(y1 - tan[i + 1]! * c).toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`
  }
  return d
}
