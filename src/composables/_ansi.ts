/**
 * Internal: ANSI escape parsing for text shown as spans (MLogViewer). Only SGR (`ESC [ … m`) styling is kept: the 16
 * basic colors (30–37, 90–97 and their backgrounds, plus `38;5;n`/`48;5;n` below 16), bold, dim, italic, underline
 * and their resets. Every other escape (cursor moves, erase, OSC titles and links, 256-color above 15, truecolor) is
 * dropped. The output is plain text plus style data: it is rendered as text, never as HTML.
 */

export interface AnsiSegment {
  text: string
  /** Foreground color, 0–15 (8–15 bright) */
  fg?: number
  /** Background color, 0–15 */
  bg?: number
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}

interface AnsiState {
  fg?: number
  bg?: number
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}

// CSI (ESC [ params intermediates final), OSC (ESC ] … BEL or ESC \), and any other two-byte escape
// eslint-disable-next-line no-control-regex
const ESCAPE = /\x1b\[([0-9;:?]*)[ -/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[@-Z\\-_]?|\x9b([0-9;]*)([@-~])/g

function applySgr(state: AnsiState, params: string) {
  const codes = params === '' ? [0] : params.split(/[;:]/).map((p) => (p === '' ? 0 : Number(p)))
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i]!
    if (c === 0) {
      delete state.fg; delete state.bg
      state.bold = state.dim = state.italic = state.underline = false
    } else if (c === 1) state.bold = true
    else if (c === 2) state.dim = true
    else if (c === 3) state.italic = true
    else if (c === 4) state.underline = true
    else if (c === 22) state.bold = state.dim = false
    else if (c === 23) state.italic = false
    else if (c === 24) state.underline = false
    else if (c >= 30 && c <= 37) state.fg = c - 30
    else if (c >= 90 && c <= 97) state.fg = c - 90 + 8
    else if (c === 39) delete state.fg
    else if (c >= 40 && c <= 47) state.bg = c - 40
    else if (c >= 100 && c <= 107) state.bg = c - 100 + 8
    else if (c === 49) delete state.bg
    else if (c === 38 || c === 48) {
      // 38;5;n (256 colors: only the basic 16 kept) or 38;2;r;g;b (truecolor: dropped)
      const mode = codes[i + 1]
      if (mode === 5) {
        const n = codes[i + 2]
        if (n !== undefined && n < 16) {
          if (c === 38) state.fg = n
          else state.bg = n
        }
        i += 2
      } else if (mode === 2) i += 4
    }
  }
}

function segmentOf(text: string, s: AnsiState): AnsiSegment {
  const seg: AnsiSegment = { text }
  if (s.fg !== undefined) seg.fg = s.fg
  if (s.bg !== undefined) seg.bg = s.bg
  if (s.bold) seg.bold = true
  if (s.dim) seg.dim = true
  if (s.italic) seg.italic = true
  if (s.underline) seg.underline = true
  return seg
}

/** Splits `input` into styled runs; their texts joined are the input without its escape sequences */
export function parseAnsi(input: string): AnsiSegment[] {
  if (!input.includes('\x1b') && !input.includes('\x9b')) return input ? [{ text: input }] : []
  const out: AnsiSegment[] = []
  const state: AnsiState = {}
  let last = 0
  ESCAPE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ESCAPE.exec(input))) {
    if (m.index > last) out.push(segmentOf(input.slice(last, m.index), state))
    if (m[2] === 'm') applySgr(state, m[1] ?? '')
    else if (m[4] === 'm') applySgr(state, m[3] ?? '')
    last = ESCAPE.lastIndex
  }
  if (last < input.length) out.push(segmentOf(input.slice(last), state))
  return out
}

/** `input` without its escape sequences */
export function stripAnsi(input: string): string {
  return parseAnsi(input).map((s) => s.text).join('')
}

export interface MarkedSegment extends AnsiSegment {
  /** Inside a search match; `current` for the one being shown */
  mark?: 'match' | 'current'
}

/**
 * Cuts `segs` at the edges of `ranges` (sorted, non-overlapping `[start, end)` offsets into the joined text) and marks
 * the pieces inside them; the range at index `current` gets `'current'`
 */
export function markSegments(segs: AnsiSegment[], ranges: readonly (readonly [number, number])[] | undefined, current = -1): MarkedSegment[] {
  if (!ranges?.length) return segs
  const out: MarkedSegment[] = []
  let pos = 0
  let r = 0
  for (const seg of segs) {
    const end = pos + seg.text.length
    let at = pos
    while (at < end) {
      while (r < ranges.length && ranges[r]![1] <= at) r++
      const range = ranges[r]
      if (!range || range[0] >= end) {
        out.push({ ...seg, text: seg.text.slice(at - pos) })
        at = end
      } else if (range[0] > at) {
        out.push({ ...seg, text: seg.text.slice(at - pos, range[0] - pos) })
        at = range[0]
      } else {
        const stop = Math.min(end, range[1])
        out.push({ ...seg, text: seg.text.slice(at - pos, stop - pos), mark: r === current ? 'current' : 'match' })
        at = stop
      }
    }
    pos = end
  }
  return out
}
