// Gradients as data, for MGradientEditor and for the apps that store what it edits: to and from CSS, the color at any
// position, and the edits its buttons do. No Vue and no DOM here.
import { cssColorToHex, parseAngle, parseUnit } from './_cssColors'
import { parseHex, toHex } from './_colorUtils'
import { roundTo } from './curves'

export interface GradientStop {
  /** `#rrggbb` or `#rrggbbaa`. Any other CSS color is drawn too, but the editor's color picker can't show it */
  color: string
  /** Percent along the gradient, 0–100 */
  position: number
}

export type GradientType = 'linear' | 'radial' | 'conic'

export interface Gradient {
  type: GradientType
  /** The colors, at least two */
  stops: GradientStop[]
  /** Degrees, clockwise: a linear gradient's direction (0 up, 90 right; default 180, down) or where a conic one starts (default 0, up) */
  angle?: number
  /** Radial and conic: the center, in percent of the box (default 50, 50) */
  center?: { x: number; y: number }
  /** Radial: default `ellipse` */
  shape?: 'circle' | 'ellipse'
  /** Radial: how far the last color is; default `farthest-corner` */
  extent?: 'closest-side' | 'closest-corner' | 'farthest-side' | 'farthest-corner'
  /** Repeats the stops past the last one */
  repeating?: boolean
}

/** The stops by position */
export const sortStops = <T extends GradientStop>(stops: readonly T[]): T[] =>
  // Array.sort is stable: of two stops at the same position (a hard edge) the first stays first
  [...stops].sort((a, b) => a.position - b.position)

/** The angle CSS uses when a gradient has none */
export const gradientAngle = (g: Gradient): number => g.angle ?? (g.type === 'linear' ? 180 : 0)

// ── To CSS ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The gradient as a CSS `background` / `background-image` value (`none` without stops) */
export function gradientToCss(gradient: Gradient): string {
  const stops = sortStops(gradient.stops)
  if (!stops.length) return 'none'
  // CSS needs two; one color is a flat fill
  if (stops.length === 1) stops.push(stops[0]!)
  const n = (v: number) => roundTo(v, 2)
  const at = `at ${n(gradient.center?.x ?? 50)}% ${n(gradient.center?.y ?? 50)}%`
  const extent = gradient.extent && gradient.extent !== 'farthest-corner' ? `${gradient.extent} ` : ''
  const head =
    gradient.type === 'linear'
      ? `${n(gradientAngle(gradient))}deg`
      : gradient.type === 'radial'
        ? `${gradient.shape ?? 'ellipse'} ${extent}${at}`
        : `from ${n(gradientAngle(gradient))}deg ${at}`
  const list = stops.map((s) => `${s.color} ${n(s.position)}%`).join(', ')
  return `${gradient.repeating ? 'repeating-' : ''}${gradient.type}-gradient(${head}, ${list})`
}

// ── From CSS ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Splits at `separator` outside parentheses; null when they don't balance */
function splitTop(text: string, separator: RegExp): string[] | null {
  const out: string[] = []
  let depth = 0
  let current = ''
  for (const ch of text) {
    if (ch === '(') depth++
    else if (ch === ')' && --depth < 0) return null
    if (depth === 0 && separator.test(ch)) {
      out.push(current)
      current = ''
    } else current += ch
  }
  if (depth) return null
  out.push(current)
  return out.map((s) => s.trim())
}

const words = (text: string) => splitTop(text, /\s/)?.filter(Boolean) ?? null

/** A direction in degrees. Corners are taken as 45° ones: CSS makes `to top right` depend on the box's proportions */
const DIRECTIONS = new Map([
  ['top', 0], ['right top', 45], ['right', 90], ['bottom right', 135],
  ['bottom', 180], ['bottom left', 225], ['left', 270], ['left top', 315],
])

const X = new Map([['left', 0], ['center', 50], ['right', 100]])
const Y = new Map([['top', 0], ['center', 50], ['bottom', 100]])

function percent(token: string): number | null {
  const v = parseUnit(token, ['%', ''])
  return v && (v[1] === '%' || v[0] === 0) ? v[0] : null
}

/** `at` positions: one or two keywords or percentages, in either order for keywords */
function parseCenter(tokens: string[]): { x: number; y: number } | null {
  if (tokens.length < 1 || tokens.length > 2) return null
  let [a, b = 'center'] = tokens as [string, string?]
  if ((a !== 'center' && Y.has(a)) || (b !== 'center' && X.has(b))) [a, b] = [b, a]
  const x = X.get(a) ?? percent(a)
  const y = Y.get(b) ?? percent(b)
  return x === null || y === null ? null : { x, y }
}

/** What comes before the stops (an angle, a shape, a center); null when it isn't one, `false` when it's one we can't keep */
function parseHead(type: GradientType, text: string): Partial<Gradient> | null | false {
  const tokens = words(text.toLowerCase())
  if (!tokens?.length) return null
  if (tokens.includes('in')) return false // a color space: ours is always sRGB
  if (type === 'linear') {
    if (tokens[0] === 'to') {
      const angle = DIRECTIONS.get(tokens.slice(1).sort().join(' '))
      return angle === undefined ? false : { angle }
    }
    if (tokens.length > 1) return null
    const angle = parseAngle(tokens[0]!)
    return angle === null ? null : { angle }
  }
  const head: Partial<Gradient> = {}
  const at = tokens.indexOf('at')
  if (at >= 0) {
    const center = parseCenter(tokens.slice(at + 1))
    if (!center) return false
    head.center = center
  }
  const rest = at >= 0 ? tokens.slice(0, at) : tokens
  if (type === 'conic') {
    if (rest.length) {
      if (rest[0] !== 'from') return at >= 0 ? false : null
      const angle = rest.length === 2 ? parseAngle(rest[1]!) : null
      if (angle === null) return false
      head.angle = angle
    }
    return head
  }
  for (const token of rest) {
    if (token === 'circle' || token === 'ellipse') {
      if (head.shape) return false
      head.shape = token
    } else if (/^(closest|farthest)-(side|corner)$/.test(token)) {
      if (head.extent) return false
      head.extent = token as Gradient['extent']
    } else {
      // A size in px or percent (we have no field for it), or not a head at all but the first stop
      return head.shape || head.extent || at >= 0 || parseUnit(token, ['px', '%', 'em', 'rem', 'vw', 'vh', '']) ? false : null
    }
  }
  return head
}

/** Color functions only a browser can work out: kept as they are written */
const OPAQUE_COLOR = /^(var|oklch|oklab|lab|lch|hwb|color|color-mix|light-dark)\(.+\)$/i

function parseStopColor(text: string): string | null {
  return cssColorToHex(text) ?? (OPAQUE_COLOR.test(text) || /^currentcolor$/i.test(text) ? text : null)
}

function parseStopPosition(type: GradientType, token: string): number | null {
  if (type === 'conic') {
    const angle = parseAngle(token)
    if (angle !== null) return (angle / 360) * 100
  }
  return percent(token)
}

/**
 * Reads one CSS gradient (`linear-gradient(…)`, `radial-gradient(…)`, `conic-gradient(…)` and their `repeating-`
 * forms, with or without `background:` in front). Colors come back as hex, missing stop positions are filled in as
 * CSS does, and a color hint (a bare percentage) becomes a stop halfway between its two colors. Null for anything
 * that wouldn't survive the round trip: several layers, positions or sizes in px, `calc()`, a color space
 */
export function parseGradient(css: string): Gradient | null {
  const text = css.trim().replace(/^background(-image)?\s*:/i, '').replace(/;\s*$/, '').trim()
  const m = /^(repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/i.exec(text)
  if (!m) return null
  const type = m[2]!.toLowerCase() as GradientType
  const args = splitTop(m[3]!, /,/)
  if (!args || args.some((a) => !a)) return null

  const head = parseHead(type, args[0]!)
  if (head === false) return null
  if (head) args.shift()

  const raw: { color: string | null; position: number | null }[] = []
  for (const arg of args) {
    const tokens = words(arg)
    if (!tokens?.length) return null
    const positions: number[] = []
    while (tokens.length && positions.length < 2) {
      const p = parseStopPosition(type, tokens[tokens.length - 1]!)
      if (p === null) break
      positions.unshift(p)
      tokens.pop()
    }
    if (!tokens.length) {
      if (positions.length !== 1) return null
      raw.push({ color: null, position: positions[0]! })
      continue
    }
    const color = parseStopColor(tokens.join(' '))
    if (!color) return null
    if (positions.length) for (const position of positions) raw.push({ color, position })
    else raw.push({ color, position: null })
  }
  if (raw.filter((s) => s.color).length < 2) return null
  // A hint only makes sense between two colors
  if (raw.some((s, i) => !s.color && (!raw[i - 1]?.color || !raw[i + 1]?.color))) return null

  // CSS Images' color stop fix-up: ends at 0 and 100, never going back, the rest spread evenly
  raw[0]!.position ??= 0
  raw[raw.length - 1]!.position ??= 100
  let furthest = -Infinity
  for (const s of raw) {
    if (s.position === null) continue
    furthest = Math.max(furthest, s.position)
    s.position = furthest
  }
  for (let i = 1; i < raw.length; i++) {
    if (raw[i]!.position !== null) continue
    let end = i
    while (raw[end]!.position === null) end++
    const from = raw[i - 1]!.position!
    const step = (raw[end]!.position! - from) / (end - i + 1)
    for (let j = i; j < end; j++) raw[j]!.position = from + step * (j - i + 1)
  }

  const stops: GradientStop[] = raw.map((s, i) => ({
    color: s.color ?? mixColors(raw[i - 1]!.color!, raw[i + 1]!.color!, 0.5),
    position: roundTo(s.position!, 3),
  }))
  return { type, ...head, ...(m[1] ? { repeating: true } : {}), stops }
}

// ── Colors and edits ────────────────────────────────────────────────────────────────────────────────────────────

/** Mixes as a CSS gradient does: in sRGB with premultiplied alpha, so a transparent end doesn't darken the middle */
function mixColors(from: string, to: string, t: number): string {
  const a = parseHex(cssColorToHex(from) ?? '')
  const b = parseHex(cssColorToHex(to) ?? '')
  if (!a || !b) return t < 0.5 ? from : to
  const alpha = a.a + (b.a - a.a) * t
  if (alpha <= 0) return toHex({ ...(t < 0.5 ? a : b), a: 0 })
  const ch = (k: 'r' | 'g' | 'b') => (a[k] * a.a + (b[k] * b.a - a[k] * a.a) * t) / alpha
  return toHex({ r: ch('r'), g: ch('g'), b: ch('b'), a: alpha })
}

/** The gradient's color at `position` (0–100), as hex: coloring a value by a scale, or the color of a new stop */
export function gradientColorAt(gradient: Gradient | readonly GradientStop[], position: number): string {
  const stops = sortStops('stops' in gradient ? gradient.stops : gradient)
  if (!stops.length) return '#00000000'
  const hex = (color: string) => cssColorToHex(color) ?? color
  // The last stop at or before the position, so a hard edge gives the color after it
  let i = stops.length - 1
  while (i >= 0 && stops[i]!.position > position) i--
  if (i < 0) return hex(stops[0]!.color)
  const a = stops[i]!
  const b = stops[i + 1]
  if (!b) return hex(a.color)
  return mixColors(a.color, b.color, (position - a.position) / (b.position - a.position))
}

/** The same colors in the opposite order */
export function reverseGradient(gradient: Gradient): Gradient {
  return { ...gradient, stops: sortStops(gradient.stops).reverse().map((s) => ({ ...s, position: roundTo(100 - s.position, 3) })) }
}

/** The stops spread evenly from 0 to 100, in their order */
export function distributeGradientStops(gradient: Gradient): Gradient {
  const stops = sortStops(gradient.stops)
  const last = stops.length - 1
  return { ...gradient, stops: stops.map((s, i) => ({ ...s, position: last ? roundTo((i / last) * 100, 2) : s.position })) }
}
