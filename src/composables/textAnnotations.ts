/*
 * The ranges behind MTextAnnotator, usable on their own: `reanchorAnnotations` keeps them on their words after the
 * text changes, `snapTextRange` turns a rough selection into whole words, and `annotationsToCodePoints` /
 * `annotationsFromCodePoints` translate offsets for languages that count differently.
 *
 * Offsets are JavaScript's (UTF-16 units), so `text.slice(start, end)` is always the annotated text. An emoji counts
 * as two or more there and as one in Python, whose offsets are code points.
 */
import { diffLines, diffWords } from './textDiff'

/** A labeled range of a text. */
export interface TextAnnotation {
  id: string
  /** Where it starts: `text.slice(start, end)` is what it covers */
  start: number
  /** Where it ends, exclusive */
  end: number
  /** The `id` of its label */
  label: string
  /** A comment about it */
  note?: string
  /** How sure a model is, 0 to 1: shown on suggestions */
  score?: number
}

type Range = Pick<TextAnnotation, 'start' | 'end'>

const isLow = (text: string, i: number) => /[\uDC00-\uDFFF]/.test(text[i] ?? '')
/** Not in the middle of a surrogate pair */
const whole = (text: string, i: number) => (i > 0 && isLow(text, i) ? i - 1 : i)

// ── Words and characters ───────────────────────────────────────────────────────────────────────

function segments(text: string, granularity: 'word' | 'grapheme', lang?: string): { start: number; end: number; word: boolean }[] {
  const out: { start: number; end: number; word: boolean }[] = []
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    for (const s of new Intl.Segmenter(lang, { granularity }).segment(text)) {
      out.push({ start: s.index, end: s.index + s.segment.length, word: !!s.isWordLike })
    }
    return out
  }
  const re = granularity === 'word' ? /[\p{L}\p{M}\p{N}_]+/gu : /\P{M}\p{M}*/gu
  for (const m of (text as string).matchAll(re)) out.push({ start: m.index!, end: m.index! + m[0].length, word: true })
  return out
}

/** The words (or characters as people see them) near a range: segmenting a whole book for one selection would take a while */
function near(text: string, from: number, to: number, granularity: 'word' | 'grapheme', lang?: string, reach = granularity === 'word' ? 300 : 32) {
  let a = Math.max(0, from - reach)
  // Started inside a run of joined emoji or flags, the pieces would come out wrong: go back to a plain character
  while (a > 0 && from - a < 1000 && text.charCodeAt(a - 1) > 127) a--
  a = whole(text, a)
  const b = Math.min(text.length, to + reach)
  return segments(text.slice(a, b), granularity, lang).map((s) => ({ ...s, start: s.start + a, end: s.end + a }))
}

/** The next character boundary after (`1`) or before (`-1`) an offset: an emoji with its skin tone is one step */
export function stepCharacter(text: string, offset: number, dir: 1 | -1): number {
  const chars = near(text, offset, offset, 'grapheme')
  if (dir > 0) return chars.find((c) => c.end > offset)?.end ?? text.length
  return chars.filter((c) => c.start < offset).pop()?.start ?? 0
}

/** The next word start or end after (`1`) or before (`-1`) an offset */
export function stepWord(text: string, offset: number, dir: 1 | -1, edge: 'start' | 'end', lang?: string): number {
  const words = near(text, offset, offset, 'word', lang).filter((w) => w.word)
  const at = words.map((w) => w[edge]).filter((o) => (dir > 0 ? o > offset : o < offset))
  return (dir > 0 ? at[0] : at[at.length - 1]) ?? (dir > 0 ? text.length : 0)
}

/**
 * A rough selection made into a range worth annotating: without the spaces around it, never splitting a character
 * made of several (an emoji with a skin tone), and with `word`, grown to whole words. Null when nothing is left.
 */
export function snapTextRange(text: string, start: number, end: number, snap: 'word' | 'character' = 'word', lang?: string): Range | null {
  let a = Math.max(0, Math.min(start, end))
  let b = Math.min(text.length, Math.max(start, end))
  while (a < b && /\s/.test(text[a]!)) a++
  while (b > a && /\s/.test(text[b - 1]!)) b--
  if (a >= b) return null
  for (const kind of snap === 'word' ? (['grapheme', 'word'] as const) : (['grapheme'] as const)) {
    for (const s of near(text, a, b, kind, lang)) {
      if (kind === 'word' && !s.word) continue
      if (s.start < a && a < s.end) a = s.start
      if (s.start < b && b < s.end) b = s.end
    }
  }
  return { start: a, end: b }
}

const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
/** Whether the paragraph around an offset reads right to left (its first letter decides, as `unicode-bidi: plaintext`); null with no letters */
export function paragraphRtl(text: string, offset: number): boolean | null {
  const a = text.lastIndexOf('\n', offset - 1) + 1
  const b = text.indexOf('\n', offset)
  const first = /\p{L}/u.exec(text.slice(a, b < 0 ? text.length : b))?.[0]
  return first ? RTL.test(first) : null
}

// ── After the text changes ─────────────────────────────────────────────────────────────────────

/** Past this many characters a changed block counts as rewritten: finding what stayed in it would take too long */
const WORD_DIFF_LIMIT = 4000

/** The stretches both texts share, in order: `[start in a, start in b, length]` */
function sharedRuns(a: string, b: string): [number, number, number][] {
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  // Two emoji can share their first half
  head = Math.min(whole(a, head), whole(b, head))
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  while (tail > 0 && (isLow(a, a.length - tail) || isLow(b, b.length - tail))) tail--

  const runs: [number, number, number][] = head ? [[0, 0, head]] : []
  // diffLines reads \r\n as one line break, which would shift every offset after it: a stand-in of the same length
  const midA = a.slice(head, a.length - tail).replace(/\r/g, '\u0001')
  const midB = b.slice(head, b.length - tail).replace(/\r/g, '\u0001')
  if (midA && midB) {
    let i = head
    let j = head
    let removed = ''
    let added = ''
    const block = () => {
      if (removed && added && removed.length + added.length <= WORD_DIFF_LIMIT) {
        for (const p of diffWords(removed, added)) {
          if (p.op === 'equal') runs.push([i, j, p.text.length])
          if (p.op !== 'add') i += p.text.length
          if (p.op !== 'remove') j += p.text.length
        }
      } else {
        i += removed.length
        j += added.length
      }
      removed = added = ''
    }
    const lines = diffLines(midA, midB)
    const lastA = lines.map((l) => l.op !== 'add').lastIndexOf(true)
    const lastB = lines.map((l) => l.op !== 'remove').lastIndexOf(true)
    lines.forEach((line, n) => {
      const inA = line.text + (n === lastA ? '' : '\n')
      const inB = line.text + (n === lastB ? '' : '\n')
      if (line.op === 'remove') removed += inA
      else if (line.op === 'add') added += inB
      else {
        block()
        runs.push([i, j, line.text.length + (n === lastA || n === lastB ? 0 : 1)])
        i += inA.length
        j += inB.length
      }
    })
    block()
  }
  if (tail) runs.push([a.length - tail, b.length - tail, tail])
  return runs
}

/**
 * Moves annotations to where their words are after the text was edited (or a new version of it arrived). Text added or
 * removed around one shifts it, inside it stretches or shrinks it; one whose words are all gone is in `lost`.
 */
export function reanchorAnnotations<T extends Range>(oldText: string, newText: string, annotations: readonly T[]): { annotations: T[]; lost: T[] } {
  if (oldText === newText) return { annotations: [...annotations], lost: [] }
  const runs = sharedRuns(oldText, newText)
  const kept: T[] = []
  const lost: T[] = []
  for (const x of annotations) {
    // Its first and last characters that are still there
    const inside = runs.filter(([a, , len]) => a < x.end && a + len > x.start)
    const first = inside[0]
    const last = inside[inside.length - 1]
    if (!first || !last) { lost.push(x); continue }
    const start = first[1] + Math.max(0, x.start - first[0])
    const end = last[1] + Math.min(last[2], x.end - last[0])
    // Only spaces or punctuation of it are left: the words it was about aren't
    const words = /[\p{L}\p{N}]/u
    const survives = inside.some(([a, , len]) => words.test(oldText.slice(Math.max(a, x.start), Math.min(a + len, x.end))))
    if (end <= start || (!survives && words.test(oldText.slice(x.start, x.end)))) lost.push(x)
    else kept.push(start === x.start && end === x.end ? x : { ...x, start, end })
  }
  return { annotations: kept, lost }
}

// ── Offsets in code points ─────────────────────────────────────────────────────────────────────

function convert<T extends Range>(text: string, annotations: readonly T[], from: 'units' | 'points'): T[] {
  // One pass over the text for all of them
  const wanted = [...new Set(annotations.flatMap((a) => [a.start, a.end]))].sort((a, b) => a - b)
  const map = new Map<number, number>()
  let units = 0
  let points = 0
  let k = 0
  const reach = () => {
    while (k < wanted.length && wanted[k]! <= (from === 'units' ? units : points)) map.set(wanted[k++]!, from === 'units' ? points : units)
  }
  reach()
  for (const c of text) {
    if (k >= wanted.length) break
    units += c.length
    points++
    reach()
  }
  const last = from === 'units' ? points : units
  return annotations.map((a) => ({ ...a, start: map.get(a.start) ?? last, end: map.get(a.end) ?? last }))
}

/** The same annotations with offsets in code points, as Python counts (`text[start:end]`) */
export const annotationsToCodePoints = <T extends Range>(text: string, annotations: readonly T[]): T[] => convert(text, annotations, 'units')
/** Annotations whose offsets count code points (from Python), as JavaScript counts */
export const annotationsFromCodePoints = <T extends Range>(text: string, annotations: readonly T[]): T[] => convert(text, annotations, 'points')

// ── Drawing (MTextAnnotator) ───────────────────────────────────────────────────────────────────

/** A stretch of text with the same annotations all along; `items` are indexes, the shortest first */
export interface AnnotationSegment {
  start: number
  end: number
  items: number[]
}

/**
 * Cuts a text where annotations start and end, and gives each a lane for its line, so overlapping ones never share
 * one: the shortest get the lanes nearest to the text.
 */
export function layoutAnnotations(length: number, ranges: readonly Range[]): { segments: AnnotationSegment[]; lanes: number[]; overlapping: boolean[] } {
  const size = (i: number) => ranges[i]!.end - ranges[i]!.start
  const order = ranges.map((_, i) => i).filter((i) => size(i) > 0 && ranges[i]!.start >= 0 && ranges[i]!.end <= length)
  const bySize = [...order].sort((a, b) => size(a) - size(b) || a - b)

  const lanes = ranges.map(() => 0)
  const used: Range[][] = []
  for (const i of bySize) {
    const r = ranges[i]!
    let lane = used.findIndex((l) => !l.some((o) => o.start < r.end && o.end > r.start))
    if (lane < 0) lane = used.push([]) - 1
    used[lane]!.push(r)
    lanes[i] = lane
  }

  const rank = new Map(bySize.map((i, n) => [i, n]))
  const opens = new Map<number, number[]>()
  const closes = new Map<number, number[]>()
  const put = (m: Map<number, number[]>, at: number, i: number) => { const l = m.get(at); if (l) l.push(i); else m.set(at, [i]) }
  for (const i of order) { put(opens, ranges[i]!.start, i); put(closes, ranges[i]!.end, i) }
  const cuts = [...new Set([0, length, ...opens.keys(), ...closes.keys()])].sort((a, b) => a - b)

  const overlapping = ranges.map(() => false)
  const out: AnnotationSegment[] = []
  const active = new Set<number>()
  cuts.forEach((at, n) => {
    for (const i of closes.get(at) ?? []) active.delete(i)
    for (const i of opens.get(at) ?? []) active.add(i)
    const next = cuts[n + 1]
    if (next === undefined) return
    const items = [...active].sort((a, b) => rank.get(a)! - rank.get(b)!)
    if (items.length > 1) for (const i of items) overlapping[i] = true
    out.push({ start: at, end: next, items })
  })
  return { segments: out, lanes, overlapping }
}
