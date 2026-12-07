/*
 * Syntax highlighting as data, for MDiffViewer: a highlighter's output as lines of tokens (`SyntaxToken[][]`), so the
 * viewer can lay the word-diff marks over them by character ranges. `htmlToTokens()` turns the HTML that
 * highlight.js, Prism or Shiki produce into that shape; shiki's `codeToTokens()` maps to it directly.
 */

/** A run of highlighted text: its class names (hljs-keyword, token keyword) and/or inline style (color: #...). */
export interface SyntaxToken {
  text: string
  class?: string
  style?: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}
const attr = (attrs: string, name: string) => attrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))?.slice(1).find((v) => v !== undefined)

/**
 * Highlighted HTML (`<span class="hljs-keyword">`, `<span class="token string">`, `<span style="color:#...">`, nested
 * or spanning lines) as one array of tokens per line. Nested spans add up their classes and styles; other tags are
 * dropped, their text kept. No DOM needed, so it works on the server too.
 */
export function htmlToTokens(html: string): SyntaxToken[][] {
  const lines: SyntaxToken[][] = [[]]
  const stack: { class?: string; style?: string }[] = []
  const push = (text: string) => {
    const cls = stack.map((s) => s.class).filter(Boolean).join(' ') || undefined
    const style = stack.map((s) => s.style).filter(Boolean).join(';') || undefined
    text.split(/\r\n?|\n/).forEach((piece, i) => {
      if (i > 0) lines.push([])
      if (!piece) return
      const line = lines[lines.length - 1]!
      const last = line[line.length - 1]
      if (last && last.class === cls && last.style === style) last.text += piece
      else line.push({ text: piece, ...(cls && { class: cls }), ...(style && { style }) })
    })
  }
  const re = /<(\/?)([a-z][\w-]*)([^>]*)>|([^<]+)/gi
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[4] !== undefined) push(decode(m[4]))
    else if (m[2]!.toLowerCase() !== 'span') {
      if (m[2]!.toLowerCase() === 'br') lines.push([])
    } else if (m[1]) stack.pop()
    else if (!/\/\s*$/.test(m[3]!)) stack.push({ class: attr(m[3]!, 'class'), style: attr(m[3]!, 'style')?.replace(/;\s*$/, '') })
  }
  return lines
}

/** A piece of a rendered line: one token's text, cut where a word-diff mark starts or ends. */
export interface SyntaxSegment extends SyntaxToken {
  mark?: 'add' | 'remove'
}

/**
 * Lays word-diff parts (marked runs) over a line's tokens: the result has a boundary wherever either has one. Null
 * when the tokens don't spell the same text (a highlighter that changed it), so the caller shows the line plain.
 */
export function mergeTokens(tokens: SyntaxToken[], parts: { op: 'equal' | 'add' | 'remove'; text: string }[]): SyntaxSegment[] | null {
  const text = parts.map((p) => p.text).join('')
  if (tokens.map((t) => t.text).join('') !== text) return null
  const out: SyntaxSegment[] = []
  let ti = 0
  let tOff = 0
  for (const p of parts) {
    let left = p.text.length
    while (left > 0) {
      const t = tokens[ti]!
      const take = Math.min(left, t.text.length - tOff)
      if (take > 0) out.push({
        text: t.text.slice(tOff, tOff + take),
        ...(t.class && { class: t.class }),
        ...(t.style && { style: t.style }),
        ...(p.op !== 'equal' && { mark: p.op }),
      })
      left -= take
      tOff += take
      if (tOff === t.text.length) { ti++; tOff = 0 }
    }
  }
  return out
}
