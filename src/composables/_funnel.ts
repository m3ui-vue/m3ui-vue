/**
 * MFunnel's numbers and shapes, as pure functions: conversion between stages, how wide each stage starts and ends, and
 * how its segments stack. Sizes are fractions of the widest stage, so the component can spring them whatever its size.
 */

export interface FunnelSegment {
  /** Names the segment; the same label in several stages is the same segment, with one color */
  label: string
  value: number
  /** An M3 color role or any CSS color; by default the next one of the series */
  color?: string
}

export interface FunnelStage {
  /** Tells the stage apart when the list changes; defaults to its index */
  id?: string | number
  label: string
  /** How many reached it. Can be left out with `segments`: their sum */
  value?: number
  /** Parts the stage is made of, stacked across it. What they don't add up to is drawn in the stage's color */
  segments?: FunnelSegment[]
  /** The value in the period it's compared with, drawn as a dashed outline */
  previous?: number
  /** An M3 color role or any CSS color */
  color?: string
  /** Material Symbol before the label */
  icon?: string
}

export type FunnelShape = 'tapered' | 'smooth' | 'bars'

export interface FunnelStageData {
  key: string
  stage: FunnelStage
  index: number
  value: number
  previous: number | null
  /** Share of the stage before; null for the first one, or when the one before is 0 */
  fromPrevious: number | null
  /** Share of the first stage; null when that one is 0 */
  fromFirst: number | null
  /** How many fewer than the stage before (negative when there are more); 0 for the first one */
  dropOff: number
  segments: { key: string; segment: FunnelSegment; value: number; share: number }[]
}

const amount = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

export function funnelData(stages: readonly FunnelStage[]): FunnelStageData[] {
  const out: FunnelStageData[] = []
  stages.forEach((stage, index) => {
    const key = String(stage.id ?? index)
    const parts = (stage.segments ?? []).map((segment) => ({ key: `${key}:${segment.label}`, segment, value: amount(segment.value), share: 0 }))
    const sum = parts.reduce((s, p) => s + p.value, 0)
    // Segments worth more than the stage says: the stage is at least what it's made of
    const value = Math.max(amount(stage.value), sum)
    for (const p of parts) p.share = value ? p.value / value : 0
    const before = out[index - 1]?.value
    const first = out[0]?.value ?? value
    out.push({
      key, stage, index, value,
      previous: stage.previous == null ? null : amount(stage.previous),
      fromPrevious: before ? value / before : null,
      fromFirst: first ? value / first : null,
      dropOff: before === undefined ? 0 : before - value,
      segments: parts,
    })
  })
  return out
}

/** The labels of all the segments, in order of appearance, with the first color any of them names */
export function funnelSeries(stages: readonly FunnelStageData[]): { label: string; color?: string }[] {
  const out = new Map<string, string | undefined>()
  for (const s of stages) for (const { segment } of s.segments) out.set(segment.label, out.get(segment.label) ?? segment.color)
  return [...out].map(([label, color]) => ({ label, color }))
}

/** How wide a stage starts and ends (fractions of the widest one): towards the next stage's width, or straight bars */
export function funnelWidths(values: readonly number[], max: number, shape: FunnelShape): [start: number, end: number][] {
  return values.map((v, i) => {
    const start = max > 0 ? v / max : 0
    const end = shape === 'bars' || i === values.length - 1 ? start : max > 0 ? values[i + 1]! / max : 0
    return [start, end]
  })
}

/**
 * Where a stage's segments sit across it, 0–1, at its start and at its end: the end follows the make-up of the next
 * stage, so a segment that drops off faster narrows faster
 */
export function funnelStacks(stage: FunnelStageData, next: FunnelStageData | undefined, shape: FunnelShape): Map<string, [number, number, number, number]> {
  const out = new Map<string, [number, number, number, number]>()
  const follow = shape !== 'bars' && !!next?.segments.length && next.value > 0
  let a = 0
  let b = 0
  for (const p of stage.segments) {
    const end = follow ? (next!.segments.find((q) => q.segment.label === p.segment.label)?.share ?? 0) : p.share
    out.set(p.key, [a, a + p.share, b, b + end])
    a += p.share
    b += end
  }
  return out
}

/** The stretch of the chart's length each stage takes, `gap` apart */
export function funnelBands(count: number, length: number, gap: number): [number, number][] {
  const g = count > 1 ? Math.min(gap, length / 2 / (count - 1)) : 0
  const size = count ? (length - g * (count - 1)) / count : 0
  return Array.from({ length: count }, (_, i) => [i * (size + g), i * (size + g) + size])
}

type Point = [number, number]
const f = (n: number) => (Math.abs(n) < 0.005 ? '0' : n.toFixed(2))

/** A closed polygon with its corners rounded by up to `r` (less on short sides) */
export function roundedPolygon(points: readonly Point[], r: number): string {
  const n = points.length
  let d = ''
  points.forEach((p, i) => {
    const a = points[(i + n - 1) % n]!
    const b = points[(i + 1) % n]!
    const toward = (q: Point): Point => {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1])
      const k = len ? Math.min(r, len / 2) / len : 0
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]
    }
    const s = toward(a)
    const e = toward(b)
    d += `${i ? 'L' : 'M'}${f(s[0])},${f(s[1])}Q${f(p[0])},${f(p[1])} ${f(e[0])},${f(e[1])}`
  })
  return `${d}Z`
}

/**
 * One stage or segment, from `m0` to `m1` along the funnel, `a0`–`a1` across it at the start and `b0`–`b1` at the end
 */
export function funnelPath(m0: number, m1: number, a0: number, a1: number, b0: number, b1: number, o: { smooth?: boolean; vertical?: boolean; radius?: number } = {}): string {
  const at = (m: number, c: number): Point => (o.vertical ? [c, m] : [m, c])
  if (!o.smooth) return roundedPolygon([at(m0, a0), at(m1, b0), at(m1, b1), at(m0, a1)], o.radius ?? 0)
  const p = (m: number, c: number) => at(m, c).map(f).join(',')
  const mid = (m0 + m1) / 2
  return `M${p(m0, a0)}C${p(mid, a0)} ${p(mid, b0)} ${p(m1, b0)}L${p(m1, b1)}C${p(mid, b1)} ${p(mid, a1)} ${p(m0, a1)}Z`
}
