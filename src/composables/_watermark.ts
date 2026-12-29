// Internal: MWatermark's drawing, an SVG pattern as text, and the guard that puts it back when it's tampered with.
// An SVG in the page rather than a canvas: it stays sharp at any pixel density and on paper, uses the page's fonts,
// and takes theme colors from CSS, so a palette or dark mode change needs no redraw. A server can render it too.

export interface WatermarkTile {
  /** Unique in the page: other SVGs refer to theirs the same way */
  id: string
  lines: string[]
  /** Measured width of the longest line, px */
  textWidth: number
  fontSize: number
  lineHeight: number
  image?: string
  imageWidth: number
  imageHeight: number
  gap: [x: number, y: number]
  offset: [x: number, y: number]
  rotate: number
  /** Shift every other row by half a tile */
  stagger: boolean
}

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const n = (v: number) => String(Math.round((Number.isFinite(v) ? v : 0) * 100) / 100)

/** A width for text that can't be measured yet (on the server, before mount): wide characters count double */
export function estimateTextWidth(line: string, fontSize: number): number {
  let em = 0
  for (const ch of line) em += /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/.test(ch) ? 1 : 0.6
  return em * fontSize
}

/** The `<svg>` that fills its box with the repeated mark; '' with nothing to draw */
export function watermarkSvg(t: WatermarkTile): string {
  const lines = t.lines.filter((l) => l.trim())
  if (!lines.length && !t.image) return ''
  const between = t.image && lines.length ? t.fontSize / 2 : 0
  const w = Math.max(1, lines.length ? t.textWidth : 0, t.image ? t.imageWidth : 0)
  const h = Math.max(1, lines.length * t.lineHeight + between + (t.image ? t.imageHeight : 0))
  const tileW = w + Math.max(0, t.gap[0])
  const tileH = h + Math.max(0, t.gap[1])

  const mark = (cx: number, cy: number) => {
    let y = cy - h / 2
    let out = ''
    if (t.image) {
      out += `<image href="${escapeXml(t.image)}" x="${n(cx - t.imageWidth / 2)}" y="${n(y)}" width="${n(t.imageWidth)}" height="${n(t.imageHeight)}" preserveAspectRatio="xMidYMid meet"/>`
      y += t.imageHeight + between
    }
    lines.forEach((line, i) => {
      out += `<text x="${n(cx)}" y="${n(y + (i + 0.5) * t.lineHeight)}">${escapeXml(line)}</text>`
    })
    return out
  }
  // Staggered, the pattern is two rows: the second one's mark is cut by the tile's side, so it's drawn on both
  const marks = t.stagger
    ? mark(tileW / 2, tileH / 2) + mark(0, tileH * 1.5) + mark(tileW, tileH * 1.5)
    : mark(tileW / 2, tileH / 2)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true" focusable="false" style="display:block">' +
    `<defs><pattern id="${escapeXml(t.id)}" width="${n(tileW)}" height="${n(tileH * (t.stagger ? 2 : 1))}" patternUnits="userSpaceOnUse" ` +
    `patternTransform="translate(${n(t.offset[0])} ${n(t.offset[1])}) rotate(${n(t.rotate)})">` +
    `<g text-anchor="middle" dominant-baseline="central" fill="currentColor" font-size="${n(t.fontSize)}">${marks}</g></pattern></defs>` +
    `<rect width="100%" height="100%" fill="url(#${escapeXml(t.id)})"/></svg>`
  )
}

/** Restores within a second before the guard waits: something else in the page is at it too, and neither would stop */
const MAX_RESTORES = 20

/**
 * Watches `el` (the watermark's layer) and puts back what's changed: its place in the page up to `top`, its
 * attributes, its drawing. Works on the same element, which Vue keeps owning. Call `sync()` after each legitimate
 * change. It undoes edits to these elements, no more: whoever controls the page's scripts can still get rid of it
 */
export function guardWatermark(el: HTMLElement, top: Element, markup: () => string, onTamper: () => void) {
  let attributes: [string, string][] = []
  let places: [node: Element, parent: Element][] = []
  let restores = 0
  let windowStart = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const observer = new MutationObserver(check)

  function observe() {
    observer.observe(el, { attributes: true, childList: true, characterData: true, subtree: true })
    for (const [, parent] of places) observer.observe(parent, { childList: true })
  }

  function sync() {
    attributes = Array.from(el.attributes, (a) => [a.name, a.value])
    places = []
    for (let node: Element = el; node !== top && node.parentElement; node = node.parentElement) places.push([node, node.parentElement])
    // Read after Vue wrote it: a browser may serialize the markup its own way
    drawn = el.innerHTML
    observer.disconnect()
    observe()
  }
  let drawn = ''

  function check() {
    const detached = places.filter(([node, parent]) => node.parentElement !== parent)
    const names = new Set(attributes.map(([name]) => name))
    const extra = Array.from(el.attributes).filter((a) => !names.has(a.name))
    const altered = attributes.filter(([name, value]) => el.getAttribute(name) !== value)
    const redraw = el.innerHTML !== drawn
    // Other children of the same parents coming and going
    if (!detached.length && !extra.length && !altered.length && !redraw) return
    const now = Date.now()
    if (now - windowStart > 1000) { windowStart = now; restores = 0 }
    if (++restores > MAX_RESTORES) {
      timer ??= setTimeout(() => { timer = undefined; check() }, 1000)
      return
    }
    for (const a of extra) el.removeAttribute(a.name)
    for (const [name, value] of altered) el.setAttribute(name, value)
    if (redraw) {
      el.innerHTML = markup()
      drawn = el.innerHTML
    }
    for (const [node, parent] of detached) parent.appendChild(node)
    // Our own changes aren't tampering
    observer.takeRecords()
    onTamper()
  }

  sync()
  return {
    sync,
    stop() {
      observer.disconnect()
      clearTimeout(timer)
    },
  }
}
