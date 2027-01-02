// M3's own scrollbars on any scroll container: a port of Compose's `Modifier.nonInteractiveScrollbar` (Scrollbar.kt,
// 'indicator') and `Modifier.interactiveScrollbar` (InteractiveScrollbar.kt, 'interactive'), plus one of our own,
// 'expressive' (not M3): thin like the first, widening into the second under the mouse. Used by MScrollable and
// v-scrollbar. Plain DOM, no Vue: the track and thumb are spans appended to the container, inside a zero-size
// `position: sticky` anchor that keeps them on the visible area (they live in the scrolled content). Never move the
// track by the scroll offset from JS instead: the browser scrolls off the main thread, so that write lands a frame
// late and the whole scrollbar shakes on a fast scroll (issue #6). Only the thumb's place in its track is written.
import { createSpring, fastOutSlowIn } from './_useSpring'
import { isRtl, onDirChange } from './_rtl'
import { THEME_TRANSITION_MS } from './_themeTransition'

export type ScrollbarMode = 'indicator' | 'interactive' | 'expressive'
export type ScrollbarDirection = 'vertical' | 'horizontal' | 'both' | 'auto'
export type ScrollbarAxis = 'vertical' | 'horizontal'

/**
 * Compose's `InteractiveScrollbarColors`: the thumb's color in each state and the track's, any CSS color, used as
 * given (no opacity on top). Any left out falls back to the default: `thumbColor` (the option, or outline) at M3's
 * 70% idle, 80% hovered, 95% pressed and dragged; a transparent track. The indicator only uses `thumbColor` and
 * `trackColor`.
 */
export interface ScrollbarColors {
  thumbColor?: string
  hoveredThumbColor?: string
  pressedThumbColor?: string
  draggedThumbColor?: string
  trackColor?: string
}

/** A stretch of the content with its own scrollbar colors (the `bands` option) */
export interface ScrollbarBand {
  /** Where it starts, in px from the start of the content along the scrollbar's axis (the right edge, horizontal in RTL) */
  start: number
  /** Where it ends; the next one starting at the same px leaves no gap */
  end: number
  /** Thumb color over it, any CSS color; M3's opacities per state go on top (70%, 80% hovered, 95% pressed or dragged) */
  thumbColor: string
  /** Track color over it, used as given (default: the scrollbar's own track) */
  trackColor?: string
}

/** The bands, or a function that measures them on the scroll container */
export type ScrollbarBands = ScrollbarBand[] | ((el: HTMLElement, axis: ScrollbarAxis) => ScrollbarBand[])

/** The interactive thumb's interaction state, as Compose's InteractionSource collects it (hover, press, drag) */
export interface ScrollbarThumbState {
  hovered: boolean
  pressed: boolean
  dragged: boolean
}

/** Each thumb's state, by axis (Compose: one `thumbInteractionSource` per scrollbar) */
export type ScrollbarThumbStates = Partial<Record<ScrollbarAxis, Partial<ScrollbarThumbState>>>

/**
 * One of the interactions Compose emits into `thumbInteractionSource`: HoverInteraction Enter/Exit,
 * PressInteraction Press/Release/Cancel, DragInteraction Start/Stop/Cancel. Thumb only: a press on the track isn't
 * one (it becomes a drag once the jump puts the thumb under the pointer and it moves)
 */
export interface ScrollbarThumbInteraction {
  axis: ScrollbarAxis
  type: 'hover-enter' | 'hover-exit' | 'press' | 'release' | 'press-cancel' | 'drag-start' | 'drag-stop' | 'drag-cancel'
  /** The thumb's state after it */
  state: ScrollbarThumbState
}

export interface ScrollbarOptions {
  /**
   * `indicator`: thin and visual only. `interactive`: drag the thumb, or press the track to jump. `expressive` (not
   * an M3 scrollbar): thin while scrolling, and with the mouse near the edge it widens and shows its track, to drag
   * and press like the interactive one; touch never widens it and scrolls the content through it.
   */
  mode?: ScrollbarMode
  /** The axes that get a scrollbar; `auto` (default) follows the element's `overflow-x`/`overflow-y`. */
  direction?: ScrollbarDirection
  /** Show it only while scrolling (and, interactive, while the pointer is over it), fading out after. Default true. */
  fade?: boolean
  /** Thickness in px (default 4 indicator and expressive, 8 interactive) */
  thickness?: number
  /** `expressive`: thickness with the mouse on it or while dragging, px (default 10) */
  expandedThickness?: number
  /** `expressive`: how close to the edge the mouse wakes and widens it, px (default 16; at least the widened scrollbar) */
  hoverArea?: number
  /** `expressive`: ms after the mouse leaves before it gets thin again, and then fades (default 400) */
  collapseDelay?: number
  /** Shortest the thumb gets, px (default 24) */
  thumbMinLength?: number
  /** Longest the thumb gets, as a fraction of the track (default 0.9) */
  thumbMaxLengthFraction?: number
  /** ms after the last scroll before it fades out (default 400) */
  fadeDelay?: number
  /** ms the fade out lasts (default 250) */
  fadeDuration?: number
  /** Gap at both ends of the track, px (default 2) */
  mainAxisInset?: number
  /** Gap between the track and the container's edge, px (default 0 indicator, 2 interactive and expressive) */
  crossAxisInset?: number
  /** Thumb color, any CSS color (default `var(--color-outline)`; M3's opacities are applied on top) */
  thumbColor?: string
  /** Track color, any CSS color (default transparent; expressive, on-surface at 10%, shown only while wide) */
  trackColor?: string
  /**
   * Per-state thumb colors and the track color (Compose's `InteractiveScrollbarColors`); win over the two above. A
   * string is the shorthand: the same as `thumbColor`, one color with M3's opacities per state
   */
  colors?: ScrollbarColors | string
  /**
   * Stretches of the content with their own colors: each part of the thumb and the track takes the color of the band
   * beside it, so it contrasts on a page of differently colored sections; more than one can show at once. Outside
   * them, the usual colors. A function is called with the element on mount, when the container or its content changes
   * size, when the page's theme or palette changes (and once its transition ends) or an MScheme's colors do, and whenever the options are set
   * again, which is how to ask for another measure. Never while scrolling.
   */
  bands?: ScrollbarBands
  /**
   * Drives each thumb's look from outside, as a hoisted `thumbInteractionSource` does in Compose: an axis given here
   * is drawn in this state instead of its own (to preview the states, or to mirror `onThumbInteraction` back). Only
   * the look: it doesn't wake the scrollbar from its fade (turn `fade` off to preview)
   */
  thumbState?: ScrollbarThumbStates
  /** Called on each thumb interaction of the interactive and expressive scrollbars (Compose's `thumbInteractionSource` emissions) */
  onThumbInteraction?: (interaction: ScrollbarThumbInteraction) => void
}

// NonInteractiveScrollbarDefaults / InteractiveScrollbarDefaults
export const SCROLLBAR_DEFAULTS = {
  indicator: { thickness: 4, crossAxisInset: 0 },
  interactive: { thickness: 8, crossAxisInset: 2 },
  expressive: { thickness: 4, crossAxisInset: 2 },
  expandedThickness: 10,
  hoverArea: 16,
  collapseDelay: 400,
  thumbMinLength: 24,
  thumbMaxLengthFraction: 0.9,
  mainAxisInset: 2,
  fadeDelay: 400,
  fadeDuration: 250,
}
// Outline at ThumbOpacity 70%; interactive: HoveredThumbOpacity 80%, Pressed/Dragged 95%
const THUMB_ALPHA = { idle: 70, hovered: 80, pressed: 95 }

type Axis = 'v' | 'h'

interface Part {
  track: HTMLSpanElement
  thumb: HTMLSpanElement
  /** expressive: the visible track (`track` is the area that takes the pointer) */
  rail?: HTMLSpanElement
}

/** Thumb geometry on one axis (Scrollbar.kt's draw()): null when nothing is drawn */
export function thumbGeometry(viewport: number, content: number, offset: number, minLength: number, maxFraction: number, inset: number) {
  if (content <= viewport || viewport === 0 || content === 0) return null
  const track = viewport - 2 * inset
  if (track <= 0 || track < minLength) return null
  const max = Math.max(track * maxFraction, minLength)
  const length = Math.min(Math.max(track * (viewport / content), minLength), max)
  const range = content - viewport
  return { track, length, offset: range > 0 ? (Math.min(Math.max(offset, 0), range) / range) * (track - length) : 0 }
}

/**
 * A hard-stop gradient over the content's length, `base` outside the bands. Cuts snap to device pixels, and a band
 * ending within a pixel of the next one's start ends exactly there, or a hairline of `base` would show between them
 */
export function bandGradient(bands: readonly ScrollbarBand[], side: string, base: string, color: (b: ScrollbarBand) => string, dpr = 1) {
  const snap = (n: number) => Math.round(n * dpr) / dpr
  const sorted = bands.filter((b) => b.end > b.start).sort((a, b) => a.start - b.start)
  const stops: string[] = []
  let at = 0
  sorted.forEach((b, i) => {
    const next = sorted[i + 1]
    const start = Math.max(at, snap(b.start))
    const end = snap(next && Math.abs(next.start - b.end) < 1 ? next.start : b.end)
    if (end <= start) return
    if (start > at) stops.push(`${base} ${at}px ${start}px`)
    stops.push(`${color(b)} ${start}px ${end}px`)
    at = end
  })
  stops.push(`${base} ${at}px 100%`)
  return `linear-gradient(to ${side}, ${stops.join(', ')})`
}

const OVERFLOWS = ['auto', 'scroll', 'overlay']

export interface ScrollbarController {
  update(options: ScrollbarOptions): void
  draw(): void
  /** Calls the `bands` function again */
  measureBands(): void
  destroy(): void
}

export function createScrollbar(el: HTMLElement, initial: ScrollbarOptions = {}): ScrollbarController {
  type Loose = 'thumbColor' | 'trackColor' | 'colors' | 'bands' | 'thumbState' | 'onThumbInteraction'
  let o: Required<Omit<ScrollbarOptions, Loose>> & Pick<ScrollbarOptions, Exclude<Loose, 'colors'>> & { colors?: ScrollbarColors }
  const parts: Partial<Record<Axis, Part>> = {}
  // `layer` is as big as the scroll range, the room its sticky `anchor` has to follow the offset
  const layer = document.createElement('span')
  layer.className = 'm3-scrollable-layer'
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.m3Scrollbar = 'layer'
  layer.style.display = 'none'
  const anchor = document.createElement('span')
  anchor.className = 'm3-scrollable-anchor'
  layer.appendChild(anchor)
  let alpha = 1
  let fadeTimer = 0
  let fadeRaf = 0
  let rtl = false
  let hovered: Axis | null = null
  let thumbHover: Axis | null = null
  let pressed: Axis | null = null
  // A press that landed on the thumb (PressInteraction), and a thumb being dragged (DragInteraction)
  let thumbPress: Axis | null = null
  let thumbDrag: Axis | null = null
  let grab = 0
  let pressAt = 0
  let dragging = false
  let destroyed = false
  const interactive = () => o.mode !== 'indicator'
  const expressive = () => o.mode === 'expressive'
  // expressive: the axes drawn wide, each until `collapseDelay` after the mouse leaves it
  const wide: Record<Axis, boolean> = { v: false, h: false }
  const collapseTimers: Record<Axis, number> = { v: 0, h: 0 }
  let penHover = false
  // The axes painted by bands now
  const banded: Record<Axis, boolean> = { v: false, h: false }

  // ── Options ──
  function resolve(options: ScrollbarOptions) {
    const mode = options.mode ?? 'indicator'
    const d = SCROLLBAR_DEFAULTS[mode]
    return {
      mode,
      direction: options.direction ?? 'auto',
      fade: options.fade ?? true,
      thickness: options.thickness ?? d.thickness,
      expandedThickness: options.expandedThickness ?? SCROLLBAR_DEFAULTS.expandedThickness,
      hoverArea: options.hoverArea ?? SCROLLBAR_DEFAULTS.hoverArea,
      collapseDelay: options.collapseDelay ?? SCROLLBAR_DEFAULTS.collapseDelay,
      thumbMinLength: options.thumbMinLength ?? SCROLLBAR_DEFAULTS.thumbMinLength,
      thumbMaxLengthFraction: Math.min(Math.max(options.thumbMaxLengthFraction ?? SCROLLBAR_DEFAULTS.thumbMaxLengthFraction, 0), 1),
      fadeDelay: options.fadeDelay ?? SCROLLBAR_DEFAULTS.fadeDelay,
      fadeDuration: options.fadeDuration ?? SCROLLBAR_DEFAULTS.fadeDuration,
      mainAxisInset: options.mainAxisInset ?? SCROLLBAR_DEFAULTS.mainAxisInset,
      crossAxisInset: options.crossAxisInset ?? d.crossAxisInset,
      thumbColor: typeof options.colors === 'string' ? options.colors : options.thumbColor,
      trackColor: options.trackColor,
      colors: typeof options.colors === 'string' ? undefined : options.colors,
      bands: options.bands,
      thumbState: options.thumbState,
      onThumbInteraction: options.onThumbInteraction,
    }
  }

  function axes(): Axis[] {
    const dir = o.direction
    if (dir === 'vertical') return ['v']
    if (dir === 'horizontal') return ['h']
    if (dir === 'both') return ['v', 'h']
    const cs = getComputedStyle(el)
    const list: Axis[] = []
    if (OVERFLOWS.includes(cs.overflowY)) list.push('v')
    if (OVERFLOWS.includes(cs.overflowX)) list.push('h')
    return list
  }

  // ── DOM ──
  function makePart(axis: Axis): Part {
    const track = document.createElement('span')
    track.className = 'm3-scrollable-track'
    track.setAttribute('aria-hidden', 'true')
    track.dataset.m3Scrollbar = axis === 'v' ? 'vertical' : 'horizontal'
    const thumb = document.createElement('span')
    thumb.className = 'm3-scrollable-thumb'
    let rail: HTMLSpanElement | undefined
    if (expressive()) {
      rail = document.createElement('span')
      rail.className = 'm3-scrollable-rail'
      track.appendChild(rail)
    }
    track.appendChild(thumb)
    track.addEventListener('pointerdown', (e) => onDown(axis, e))
    track.addEventListener('pointermove', (e) => onMove(axis, e))
    track.addEventListener('pointerup', onUp)
    track.addEventListener('pointercancel', onUp)
    return { track, thumb, rail }
  }

  function sync() {
    const want = axes()
    for (const axis of ['v', 'h'] as Axis[]) {
      if (want.includes(axis) && !parts[axis]) parts[axis] = makePart(axis)
      if (!want.includes(axis) && parts[axis]) {
        parts[axis]!.track.remove()
        delete parts[axis]
      }
    }
    // A text/v-html change of the element's content wipes it: put it back (last, so it paints over the content)
    if (layer.parentNode !== el) el.appendChild(layer)
    for (const axis of ['v', 'h'] as Axis[]) {
      const p = parts[axis]
      if (!p) continue
      if (p.track.parentNode !== anchor) anchor.appendChild(p.track)
      p.track.classList.toggle('m3-scrollable-track-interactive', interactive())
      p.track.style.setProperty('--m3-scrollbar-thumb', o.thumbColor ?? '')
      if (!banded[axis]) (p.rail ?? p.track).style.background = trackColor()
    }
  }

  // Interactive: the track takes the pointer only while it's visible or hovered, so a touch on a faded-out
  // scrollbar reaches the content (and scrolls it) as in Compose, where a hidden scrollbar ignores touches
  function takesPointer(axis: Axis) {
    // expressive: only while wide, which takes a mouse; thin, everything goes through to the content
    if (expressive()) return wide[axis]
    return interactive() && (alpha > 0 || hovered !== null || pressed !== null)
  }

  const AXIS_NAME = { v: 'vertical', h: 'horizontal' } as const
  function ownState(axis: Axis): ScrollbarThumbState {
    return { hovered: thumbHover === axis, pressed: thumbPress === axis, dragged: thumbDrag === axis }
  }
  // InteractiveScrollbarNode.draw(): a hoisted source's state replaces the node's own
  function thumbState(axis: Axis): ScrollbarThumbState {
    if (!interactive()) return { hovered: false, pressed: false, dragged: false }
    const given = o.thumbState?.[AXIS_NAME[axis]]
    return given ? { hovered: !!given.hovered, pressed: !!given.pressed, dragged: !!given.dragged } : ownState(axis)
  }
  function emit(axis: Axis, type: ScrollbarThumbInteraction['type']) {
    if (interactive()) o.onThumbInteraction?.({ axis: AXIS_NAME[axis], type, state: ownState(axis) })
  }
  // InteractiveScrollbarColors.thumbColor(): dragged, then pressed, then hovered
  function paintThumb(axis: Axis, thumb: HTMLSpanElement) {
    const st = thumbState(axis)
    const key = st.dragged ? 'draggedThumbColor' : st.pressed ? 'pressedThumbColor' : st.hovered ? 'hoveredThumbColor' : 'thumbColor'
    const color = o.colors?.[key]
    if (banded[axis]) thumb.style.setProperty('--m3-thumb-base', color ?? `color-mix(in srgb, ${o.thumbColor ?? 'var(--color-outline)'} var(--m3-thumb-alpha, ${THUMB_ALPHA.idle}%), transparent)`)
    else thumb.style.background = color ?? ''
    if (!interactive()) thumb.style.removeProperty('--m3-thumb-alpha')
    else {
      const a = st.dragged || st.pressed ? THUMB_ALPHA.pressed : st.hovered ? THUMB_ALPHA.hovered : THUMB_ALPHA.idle
      thumb.style.setProperty('--m3-thumb-alpha', `${a}%`)
    }
  }

  // ── Expressive: thin ↔ wide ──
  // The track is the area that takes the pointer: as thick as the widened scrollbar, up to the container's edge (a
  // mouse pushed against it still hits). The rail and thumb inside grow inward from `crossAxisInset`, on a spring of
  // their own: a scroll never writes their thickness
  const hitThickness = () => o.crossAxisInset + Math.max(o.expandedThickness, o.thickness)
  const spring = createSpring(
    () => (['v', 'h'] as Axis[]).map((a) => (!o ? 0 : wide[a] ? o.expandedThickness : o.thickness)),
    (sizes) => {
      if (!expressive()) return
      ;(['v', 'h'] as Axis[]).forEach((axis, i) => {
        const p = parts[axis]
        if (!p?.rail) return
        const size = Math.max(0, sizes[i]!)
        const grown = o.expandedThickness - o.thickness
        const shown = grown > 0 ? (size - o.thickness) / grown : Number(wide[axis])
        // The outer edge stays put: bottom, or the end side (left in RTL)
        const start = axis === 'v' && rtl ? o.crossAxisInset : hitThickness() - o.crossAxisInset - size
        p.rail.style.opacity = String(Math.min(1, Math.max(0, shown)))
        for (const s of [p.rail.style, p.thumb.style]) {
          if (axis === 'v') { s.width = `${size}px`; s.left = `${start}px` }
          else { s.height = `${size}px`; s.top = `${start}px` }
        }
      })
    },
  )
  function widen(axis: Axis) {
    clearTimeout(collapseTimers[axis])
    collapseTimers[axis] = 0
    if (wide[axis]) return
    wide[axis] = true
    spring.start()
  }
  function scheduleCollapse(axis: Axis) {
    if (!wide[axis] || collapseTimers[axis]) return
    collapseTimers[axis] = window.setTimeout(() => {
      collapseTimers[axis] = 0
      wide[axis] = false
      spring.start()
      scheduleFade()
      draw()
    }, o.collapseDelay)
  }

  // ── Bands ──
  const trackColor = () => o.colors?.trackColor ?? o.trackColor ?? ''
  const TRANSPARENT = 'transparent'
  // Painted once per measure, as an image as long as the content that a scroll only moves (`placeBands`). On the
  // thumb and the track themselves: a custom property on the container would restyle everything inside it
  function measureBands() {
    if (destroyed) return
    watchSchemes()
    for (const axis of ['v', 'h'] as Axis[]) {
      const p = parts[axis]
      if (!p) { banded[axis] = false; continue }
      const bands = typeof o.bands === 'function' ? o.bands(el, AXIS_NAME[axis]) : o.bands
      const rail = (p.rail ?? p.track).style
      const thumb = p.thumb.style
      const had = banded[axis]
      banded[axis] = !!bands?.length
      if (!bands?.length) {
        if (had) {
          // The shorthand resets the image, its size and its position too
          rail.background = trackColor()
          thumb.background = ''
          thumb.removeProperty('--m3-thumb-base')
        }
        continue
      }
      const side = axis === 'v' ? 'bottom' : rtl ? 'left' : 'right'
      const dpr = window.devicePixelRatio || 1
      const base = trackColor() || (expressive() ? 'color-mix(in srgb, var(--color-on-surface) 10%, transparent)' : TRANSPARENT)
      // A viewport longer than the content: what's past its end keeps the base color
      const size = axis === 'v' ? `100% ${el.scrollHeight + el.clientHeight}px` : `${el.scrollWidth + el.clientWidth}px 100%`
      const paint = (s: CSSStyleDeclaration, image: string) => {
        s.background = 'none'
        s.setProperty('background-image', image)
        s.backgroundSize = size
        s.backgroundRepeat = 'no-repeat'
      }
      paint(rail, bandGradient(bands, side, base, (b) => b.trackColor ?? base, dpr))
      // The state's opacity comes in through its variable, so a hover or a press doesn't build the gradient again
      paint(thumb, bandGradient(bands, side, 'var(--m3-thumb-base)', (b) => `color-mix(in srgb, ${b.thumbColor} var(--m3-thumb-alpha, ${THUMB_ALPHA.idle}%), transparent)`, dpr))
    }
  }
  function placeBands(axis: Axis, p: Part, thumbOffset: number) {
    const range = axis === 'v' ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth
    const scrolled = Math.min(Math.max(axis === 'v' ? el.scrollTop : Math.abs(el.scrollLeft), 0), range)
    // The content px at the start of each: both begin `mainAxisInset` into the visible area
    const track = scrolled + o.mainAxisInset
    const at = (px: number) => (axis === 'v' ? `0px ${-px}px` : `${rtl ? 'right' : 'left'} ${-px}px top 0px`)
    ;(p.rail ?? p.track).style.backgroundPosition = at(track)
    p.thumb.style.backgroundPosition = at(track + thumbOffset)
  }

  function geometry(axis: Axis) {
    const { scrollTop, scrollHeight, clientHeight, clientWidth, scrollWidth } = el
    return axis === 'v'
      ? thumbGeometry(clientHeight, scrollHeight, scrollTop, o.thumbMinLength, o.thumbMaxLengthFraction, o.mainAxisInset)
      // scrollLeft is negative (or reversed) in RTL; work with the distance from the start
      : thumbGeometry(clientWidth, scrollWidth, Math.abs(el.scrollLeft), o.thumbMinLength, o.thumbMaxLengthFraction, o.mainAxisInset)
  }

  // The layer spans the scroll range and the tracks reach (nearly) to the end of the visible area, so their extent
  // counts as scrollable overflow. When the content shrinks under an offset near its end, they kept the old extent
  // and the browser could only clamp the offset back by the inset (2px) per draw: a slow, stuttering scroll back up
  // instead of an instant clamp (issue #3). Hide the layer while the offset is read, so it clamps to the content
  // alone at once. That costs a layout, so while scrolling only do it near an end; `remeasure` asks for it anywhere,
  // when the content may have changed size (the layer would hold the old range). It stays hidden for draw() to read the
  // sizes: in a container that got narrower, the vertical track, still at its old place, would count as overflow and
  // bring up a horizontal scrollbar with nothing to scroll.
  const END_SLACK = 64
  function clampOffset(remeasure: boolean) {
    if (layer.style.display === 'none') return
    const nearEnd =
      el.scrollHeight - el.clientHeight - el.scrollTop <= END_SLACK ||
      el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft) <= END_SLACK
    if (!nearEnd && !remeasure) return
    layer.style.display = 'none'
    void el.scrollTop // forces the layout that clamps the offset
  }
  function sizeLayer(rangeX: number, rangeY: number) {
    const s = layer.style
    s.width = `${rangeX}px`
    s.height = `${rangeY}px`
    // RTL scrolls toward negative offsets: the range is at the left of the initial view
    s.left = rtl ? `${-rangeX}px` : '0px'
  }

  // Browsers stick to the scrollport minus the container's padding: cancel it, the track goes at the real edges
  function stickToEdges() {
    const cs = getComputedStyle(el)
    anchor.style.top = `${-(parseFloat(cs.paddingTop) || 0)}px`
    anchor.style.left = `${-(parseFloat(cs.paddingLeft) || 0)}px`
  }

  function draw(remeasure = false) {
    if (destroyed) return
    if (remeasure) stickToEdges()
    // A :class binding on the element rewrites className: keep the native scrollbar hidden
    if (!el.classList.contains('m3-scrollable-hidden')) el.classList.add('m3-scrollable-hidden')
    if (layer.parentNode !== el) el.appendChild(layer)
    clampOffset(remeasure)
    const { clientHeight, clientWidth } = el
    const geo = { v: parts.v && geometry('v'), h: parts.h && geometry('h') }
    if (geo.v || geo.h) {
      sizeLayer(Math.max(0, el.scrollWidth - clientWidth), Math.max(0, el.scrollHeight - clientHeight))
      layer.style.display = ''
    } else layer.style.display = 'none'
    const own = expressive()
    const thick = own ? hitThickness() : o.thickness
    const cross = own ? 0 : o.crossAxisInset
    for (const axis of ['v', 'h'] as Axis[]) {
      const p = parts[axis]
      if (!p) continue
      const t = geo[axis]
      const s = p.track.style
      s.display = t ? '' : 'none'
      if (!t) continue
      const pointer = takesPointer(axis)
      s.opacity = String(alpha)
      s.pointerEvents = pointer ? 'auto' : 'none'
      // expressive: a finger scrolls through it even while the mouse has it wide
      s.touchAction = pointer && (!own || penHover) ? 'none' : 'auto'
      if (axis === 'v') {
        // At the end edge (the left one in RTL)
        const x = rtl ? cross : clientWidth - cross - thick
        s.width = `${thick}px`
        s.height = `${t.track}px`
        s.transform = `translate(${x}px, ${o.mainAxisInset}px)`
        p.thumb.style.height = `${t.length}px`
        if (!own) p.thumb.style.width = ''
        p.thumb.style.transform = `translateY(${t.offset}px)`
      } else {
        s.width = `${t.track}px`
        s.height = `${thick}px`
        s.transform = `translate(${o.mainAxisInset}px, ${clientHeight - cross - thick}px)`
        const start = rtl ? t.track - t.offset - t.length : t.offset
        p.thumb.style.width = `${t.length}px`
        if (!own) p.thumb.style.height = ''
        p.thumb.style.transform = `translateX(${start}px)`
      }
      if (banded[axis]) placeBands(axis, p, t.offset)
      paintThumb(axis, p.thumb)
    }
  }

  // ── Fade (AbstractScrollbarNode): snap to 1, wait fadeDelay after the last scroll, then tween(fadeDuration) ──
  function show() {
    cancelAnimationFrame(fadeRaf)
    clearTimeout(fadeTimer)
    alpha = 1
  }
  function scheduleFade() {
    // Wide, it gets thin first (scheduleCollapse calls this again)
    if (!o.fade || hovered || pressed || wide.v || wide.h) return
    clearTimeout(fadeTimer)
    fadeTimer = window.setTimeout(fadeOut, o.fadeDelay)
  }
  function fadeOut() {
    const start = performance.now()
    const step = (now: number) => {
      const t = o.fadeDuration > 0 ? Math.min(1, (now - start) / o.fadeDuration) : 1
      // tween()'s default easing
      alpha = 1 - fastOutSlowIn(t)
      draw()
      if (t < 1) fadeRaf = requestAnimationFrame(step)
    }
    fadeRaf = requestAnimationFrame(step)
  }

  let lastScroll = -Infinity
  function onScroll() {
    // The first event of a scroll also catches size changes the observers can't see (a grandchild's overflow)
    const now = performance.now()
    const starts = now - lastScroll > 200
    lastScroll = now
    if (o.fade) {
      show()
      scheduleFade()
    }
    if (hovered && !pressed && lastHover) hoverAt(lastHover.x, lastHover.y)
    draw(starts)
  }

  // ── Interactive pointer handling (InteractiveScrollbarNode.onPointerEvent) ──
  function axisPos(axis: Axis, clientX: number, clientY: number) {
    const r = parts[axis]!.track.getBoundingClientRect()
    const p = axis === 'v' ? clientY - r.top : clientX - r.left
    return axis === 'h' && rtl ? r.width - p : p
  }
  function inTrack(axis: Axis, x: number, y: number) {
    const p = parts[axis]
    if (!p || p.track.style.display === 'none') return false
    const r = p.track.getBoundingClientRect()
    let { left, top } = r
    let right = r.right
    if (expressive()) {
      // The mouse wakes it from `hoverArea` in, past the track's own thickness
      const more = Math.max(0, o.hoverArea / hitThickness() - 1)
      if (axis === 'h') top -= r.height * more
      else if (rtl) right += r.width * more
      else left -= r.width * more
    }
    return x >= left && x < right && y >= top && y < r.bottom
  }
  function inThumb(axis: Axis, pos: number) {
    const t = geometry(axis)
    return !!t && pos >= t.offset && pos <= t.offset + t.length
  }
  function scrollToFraction(axis: Axis, f: number) {
    if (axis === 'v') el.scrollTop = f * (el.scrollHeight - el.clientHeight)
    else el.scrollLeft = (rtl ? -1 : 1) * f * (el.scrollWidth - el.clientWidth)
  }

  // Hover is hit-tested on the whole container, as Compose does (its node spans the list), so a faded-out
  // track can stay pointer-events: none and still wake up when a mouse comes over it
  let lastHover: { x: number; y: number } | null = null
  function hoverAt(x: number, y: number) {
    const axis = (['v', 'h'] as Axis[]).find((a) => inTrack(a, x, y)) ?? null
    lastHover = axis ? { x, y } : null
    if (axis !== hovered) {
      const left = hovered
      hovered = axis
      if (expressive()) {
        if (left) scheduleCollapse(left)
        if (axis) widen(axis)
      }
      if (axis) show()
      else scheduleFade()
    }
    setThumbHover(axis && inThumb(axis, axisPos(axis, x, y)) ? axis : null)
    draw()
  }
  function onContainerMove(e: PointerEvent) {
    // Hover comes only from pointers that aren't pressed (no touch drags, no held mouse buttons)
    if (!interactive() || e.pointerType === 'touch' || e.buttons !== 0 || pressed) return
    penHover = e.pointerType === 'pen'
    hoverAt(e.clientX, e.clientY)
  }
  function setThumbHover(axis: Axis | null) {
    if (axis === thumbHover) return
    const prev = thumbHover
    thumbHover = axis
    if (prev) emit(prev, 'hover-exit')
    if (axis) emit(axis, 'hover-enter')
  }
  function onContainerLeave() {
    // Dragging captures the pointer: the release decides
    if ((!hovered && !thumbHover) || (expressive() && pressed)) return
    if (hovered && expressive()) scheduleCollapse(hovered)
    hovered = null
    setThumbHover(null)
    lastHover = null
    scheduleFade()
    draw()
  }

  function onDown(axis: Axis, e: PointerEvent) {
    if (!interactive() || e.button !== 0 || (expressive() && e.pointerType === 'touch')) return
    // A faded-out scrollbar ignores touches (non-touch pointers wake it by hovering first)
    if (alpha === 0 && !hovered) return
    const t = geometry(axis)
    if (!t) return
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    show()
    pressed = axis
    dragging = false
    const pos = axisPos(axis, e.clientX, e.clientY)
    if (inThumb(axis, pos)) {
      grab = Math.min(Math.max(pos - t.offset, 0), t.length)
      dragging = true
      thumbPress = axis
      emit(axis, 'press')
    } else {
      // Jump so the thumb centers on the press
      pressAt = pos
      const span = t.track - t.length
      const start = Math.min(Math.max(pos - t.length / 2, 0), span)
      scrollToFraction(axis, span > 0 ? start / span : 0)
    }
    draw()
  }
  function onMove(axis: Axis, e: PointerEvent) {
    if (pressed !== axis) return
    const t = geometry(axis)
    if (!t) return
    if (!dragging) {
      // A track press drags only once the jump put the thumb under the press point
      if (!inThumb(axis, pressAt)) return
      grab = Math.min(Math.max(pressAt - t.offset, 0), t.length)
      dragging = true
    }
    if (thumbDrag !== axis) {
      thumbDrag = axis
      emit(axis, 'drag-start')
      draw()
    }
    const span = t.track - t.length
    const start = Math.min(Math.max(axisPos(axis, e.clientX, e.clientY) - grab, 0), span)
    scrollToFraction(axis, span > 0 ? start / span : 0)
  }
  function onUp(e: PointerEvent) {
    if (!pressed) return
    const axis = pressed
    const cancelled = e.type === 'pointercancel'
    pressed = null
    dragging = false
    // releaseDragAndPress: the drag ends first, then the press
    if (thumbDrag) {
      thumbDrag = null
      emit(axis, cancelled ? 'drag-cancel' : 'drag-stop')
    }
    if (thumbPress) {
      thumbPress = null
      emit(axis, cancelled ? 'press-cancel' : 'release')
    }
    if (cancelled || e.pointerType === 'touch') {
      hovered = null
      setThumbHover(null)
    }
    // Released away from it: nothing else says the pointer left until it moves again
    if (expressive()) {
      if (cancelled) scheduleCollapse(axis)
      else hoverAt(e.clientX, e.clientY)
    }
    scheduleFade()
    draw()
  }

  // ── Lifecycle ──
  let restorePosition = false
  let hadClass = false
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { measureBands(); draw(true) }) : undefined
  const mutationObserver = typeof MutationObserver === 'function' ? new MutationObserver(() => { observeChildren(); sync(); measureBands(); draw(true) }) : undefined
  // A theme, palette or contrast change is a class or an attribute of <html>, and so is the end of its transition
  // (`theme-switching` goes away): colors a `bands` function read are old after the first, and final after the second.
  // An app that flips the class itself has no end to see, and its colors may be easing: measure once more after it
  let themeObserver: MutationObserver | undefined
  let themeTimer = 0
  function watchTheme() {
    const want = typeof o.bands === 'function' && typeof MutationObserver === 'function'
    if (want === !!themeObserver) return
    themeObserver?.disconnect()
    themeObserver = undefined
    clearTimeout(themeTimer)
    if (!want) return
    const measure = () => { measureBands(); draw() }
    themeObserver = new MutationObserver(() => {
      measure()
      clearTimeout(themeTimer)
      themeTimer = window.setTimeout(measure, THEME_TRANSITION_MS + 100)
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-palette', 'data-contrast', 'data-theme'] })
  }
  // An MScheme in the content (or around the element) takes some colors a moment after its props change, as it builds
  // them from a seed: its attributes tell when they are in. Only those elements: watching every style in the content
  // would measure on each frame of anything animated there
  let schemeObserver: MutationObserver | undefined
  function watchSchemes() {
    schemeObserver?.disconnect()
    if (typeof o.bands !== 'function' || typeof MutationObserver !== 'function') return
    schemeObserver ??= new MutationObserver(() => { measureBands(); draw() })
    const schemes = Array.from(el.getElementsByClassName('m3-scheme'))
    for (let s = el.closest('.m3-scheme'); s; s = s.parentElement?.closest('.m3-scheme') ?? null) schemes.push(s)
    for (const s of schemes) schemeObserver.observe(s, { attributes: true, attributeFilter: ['class', 'style', 'data-palette'] })
  }
  function observeChildren() {
    if (!resizeObserver) return
    resizeObserver.disconnect()
    resizeObserver.observe(el)
    for (const child of Array.from(el.children)) {
      if (!(child as HTMLElement).dataset?.m3Scrollbar) resizeObserver.observe(child)
    }
  }

  function apply(options: ScrollbarOptions) {
    const prev = o
    o = resolve(options)
    rtl = isRtl(el)
    if (!prev || prev.fade !== o.fade || prev.mode !== o.mode) {
      cancelAnimationFrame(fadeRaf)
      clearTimeout(fadeTimer)
      alpha = o.fade ? 0 : 1
    }
    if (prev && prev.mode !== o.mode && (prev.mode === 'expressive' || expressive())) {
      // The expressive scrollbar is built differently: start over
      for (const axis of ['v', 'h'] as Axis[]) {
        parts[axis]?.track.remove()
        delete parts[axis]
        clearTimeout(collapseTimers[axis])
        collapseTimers[axis] = 0
        wide[axis] = false
      }
      hovered = thumbHover = pressed = thumbPress = thumbDrag = null
    }
    sync()
    watchTheme()
    measureBands()
    if (expressive()) spring.snap()
    draw(true)
  }

  hadClass = el.classList.contains('m3-scrollable-hidden')
  el.classList.add('m3-scrollable-hidden')
  const position = getComputedStyle(el).position
  if ((!position || position === 'static') && !el.style.position) {
    el.style.position = 'relative'
    restorePosition = true
  }
  o = undefined as unknown as typeof o
  apply(initial)
  el.addEventListener('scroll', onScroll, { passive: true })
  el.addEventListener('pointermove', onContainerMove)
  el.addEventListener('pointerleave', onContainerLeave)
  // The direction can flip live (the vertical track changes sides, the horizontal one its start)
  const stopDir = onDirChange(() => {
    if (isRtl(el) === rtl) return
    rtl = !rtl
    measureBands()
    if (expressive()) spring.draw()
    draw(true)
  })
  observeChildren()
  mutationObserver?.observe(el, { childList: true })

  return {
    update: apply,
    draw: () => draw(true),
    measureBands() {
      measureBands()
      draw()
    },
    destroy() {
      destroyed = true
      stopDir()
      spring.stop()
      themeObserver?.disconnect()
      schemeObserver?.disconnect()
      clearTimeout(themeTimer)
      clearTimeout(collapseTimers.v)
      clearTimeout(collapseTimers.h)
      clearTimeout(fadeTimer)
      cancelAnimationFrame(fadeRaf)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('pointermove', onContainerMove)
      el.removeEventListener('pointerleave', onContainerLeave)
      layer.remove()
      if (!hadClass) el.classList.remove('m3-scrollable-hidden')
      if (restorePosition) el.style.position = ''
    },
  }
}
