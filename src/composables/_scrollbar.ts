// M3's own scrollbars on any scroll container: a port of Compose's `Modifier.nonInteractiveScrollbar` (Scrollbar.kt,
// 'indicator') and `Modifier.interactiveScrollbar` (InteractiveScrollbar.kt, 'interactive'). Used by MScrollable and
// v-scrollbar. Plain DOM, no Vue: the track and thumb are spans appended to the container, absolutely positioned and
// moved back by the scroll offset (they live in the scrolled content), written imperatively once per change.
import { fastOutSlowIn } from './_useSpring'
import { isRtl } from './_rtl'

export type ScrollbarMode = 'indicator' | 'interactive'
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
  /** `indicator`: thin and visual only. `interactive`: drag the thumb, or press the track to jump. */
  mode?: ScrollbarMode
  /** The axes that get a scrollbar; `auto` (default) follows the element's `overflow-x`/`overflow-y`. */
  direction?: ScrollbarDirection
  /** Show it only while scrolling (and, interactive, while the pointer is over it), fading out after. Default true. */
  fade?: boolean
  /** Thickness in px (default 4 indicator, 8 interactive) */
  thickness?: number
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
  /** Gap between the track and the container's edge, px (default 0 indicator, 2 interactive) */
  crossAxisInset?: number
  /** Thumb color, any CSS color (default `var(--color-outline)`; M3's opacities are applied on top) */
  thumbColor?: string
  /** Track color, any CSS color (default transparent) */
  trackColor?: string
  /**
   * Per-state thumb colors and the track color (Compose's `InteractiveScrollbarColors`); win over the two above. A
   * string is the shorthand: the same as `thumbColor`, one color with M3's opacities per state
   */
  colors?: ScrollbarColors | string
  /**
   * Drives each thumb's look from outside, as a hoisted `thumbInteractionSource` does in Compose: an axis given here
   * is drawn in this state instead of its own (to preview the states, or to mirror `onThumbInteraction` back). Only
   * the look: it doesn't wake the scrollbar from its fade (turn `fade` off to preview)
   */
  thumbState?: ScrollbarThumbStates
  /** Called on each thumb interaction of the interactive scrollbar (Compose's `thumbInteractionSource` emissions) */
  onThumbInteraction?: (interaction: ScrollbarThumbInteraction) => void
}

// NonInteractiveScrollbarDefaults / InteractiveScrollbarDefaults
export const SCROLLBAR_DEFAULTS = {
  indicator: { thickness: 4, crossAxisInset: 0 },
  interactive: { thickness: 8, crossAxisInset: 2 },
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

const OVERFLOWS = ['auto', 'scroll', 'overlay']

export interface ScrollbarController {
  update(options: ScrollbarOptions): void
  draw(): void
  destroy(): void
}

export function createScrollbar(el: HTMLElement, initial: ScrollbarOptions = {}): ScrollbarController {
  type Loose = 'thumbColor' | 'trackColor' | 'colors' | 'thumbState' | 'onThumbInteraction'
  let o: Required<Omit<ScrollbarOptions, Loose>> & Pick<ScrollbarOptions, Exclude<Loose, 'colors'>> & { colors?: ScrollbarColors }
  const parts: Partial<Record<Axis, Part>> = {}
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
  const interactive = () => o.mode === 'interactive'

  // ── Options ──
  function resolve(options: ScrollbarOptions) {
    const mode = options.mode ?? 'indicator'
    const d = SCROLLBAR_DEFAULTS[mode]
    return {
      mode,
      direction: options.direction ?? 'auto',
      fade: options.fade ?? true,
      thickness: options.thickness ?? d.thickness,
      thumbMinLength: options.thumbMinLength ?? SCROLLBAR_DEFAULTS.thumbMinLength,
      thumbMaxLengthFraction: Math.min(Math.max(options.thumbMaxLengthFraction ?? SCROLLBAR_DEFAULTS.thumbMaxLengthFraction, 0), 1),
      fadeDelay: options.fadeDelay ?? SCROLLBAR_DEFAULTS.fadeDelay,
      fadeDuration: options.fadeDuration ?? SCROLLBAR_DEFAULTS.fadeDuration,
      mainAxisInset: options.mainAxisInset ?? SCROLLBAR_DEFAULTS.mainAxisInset,
      crossAxisInset: options.crossAxisInset ?? d.crossAxisInset,
      thumbColor: typeof options.colors === 'string' ? options.colors : options.thumbColor,
      trackColor: options.trackColor,
      colors: typeof options.colors === 'string' ? undefined : options.colors,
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
    track.appendChild(thumb)
    track.addEventListener('pointerdown', (e) => onDown(axis, e))
    track.addEventListener('pointermove', (e) => onMove(axis, e))
    track.addEventListener('pointerup', onUp)
    track.addEventListener('pointercancel', onUp)
    return { track, thumb }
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
    for (const axis of ['v', 'h'] as Axis[]) {
      const p = parts[axis]
      if (!p) continue
      // A text/v-html change of the element's content wipes it: put it back (last, so it paints over the content)
      if (p.track.parentNode !== el) el.appendChild(p.track)
      p.track.classList.toggle('m3-scrollable-track-interactive', interactive())
      p.track.style.setProperty('--m3-scrollbar-thumb', o.thumbColor ?? '')
      p.track.style.background = o.colors?.trackColor ?? o.trackColor ?? ''
    }
  }

  // Interactive: the track takes the pointer only while it's visible or hovered, so a touch on a faded-out
  // scrollbar reaches the content (and scrolls it) as in Compose, where a hidden scrollbar ignores touches
  function takesPointer() {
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
    thumb.style.background = color ?? ''
    if (!interactive()) thumb.style.removeProperty('--m3-thumb-alpha')
    else {
      const a = st.dragged || st.pressed ? THUMB_ALPHA.pressed : st.hovered ? THUMB_ALPHA.hovered : THUMB_ALPHA.idle
      thumb.style.setProperty('--m3-thumb-alpha', `${a}%`)
    }
  }

  function geometry(axis: Axis) {
    const { scrollTop, scrollHeight, clientHeight, clientWidth, scrollWidth } = el
    return axis === 'v'
      ? thumbGeometry(clientHeight, scrollHeight, scrollTop, o.thumbMinLength, o.thumbMaxLengthFraction, o.mainAxisInset)
      // scrollLeft is negative (or reversed) in RTL; work with the distance from the start
      : thumbGeometry(clientWidth, scrollWidth, Math.abs(el.scrollLeft), o.thumbMinLength, o.thumbMaxLengthFraction, o.mainAxisInset)
  }

  // The tracks live in the scrolled content at the current offset, so they reach (nearly) to the end of the visible
  // area, and their extent counts as scrollable overflow. When the content shrinks under an offset near its end,
  // they kept the old extent and the browser could only clamp the offset back by the inset (2px) per draw: a slow,
  // stuttering scroll back up instead of an instant clamp (issue #3). Near an end, hide them while the offset is
  // read, so it clamps to the content alone at once; elsewhere they can't hold the extent, so skip the extra layout.
  const END_SLACK = 64
  function clampOffset() {
    const shown = (['v', 'h'] as Axis[]).flatMap((a) => (parts[a] && parts[a]!.track.style.display !== 'none' ? [parts[a]!.track] : []))
    if (!shown.length) return
    const nearEnd =
      el.scrollHeight - el.clientHeight - el.scrollTop <= END_SLACK ||
      el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft) <= END_SLACK
    if (!nearEnd) return
    for (const t of shown) t.style.display = 'none'
    void el.scrollTop // forces the layout that clamps the offset
    for (const t of shown) t.style.display = ''
  }

  function draw() {
    if (destroyed) return
    // A :class binding on the element rewrites className: keep the native scrollbar hidden
    if (!el.classList.contains('m3-scrollable-hidden')) el.classList.add('m3-scrollable-hidden')
    clampOffset()
    const { scrollTop, clientHeight, clientWidth } = el
    const thick = o.thickness
    const cross = o.crossAxisInset
    const pointer = takesPointer()
    for (const axis of ['v', 'h'] as Axis[]) {
      const p = parts[axis]
      if (!p) continue
      if (p.track.parentNode !== el) el.appendChild(p.track)
      const t = geometry(axis)
      const s = p.track.style
      s.display = t ? '' : 'none'
      if (!t) continue
      s.opacity = String(alpha)
      s.pointerEvents = pointer ? 'auto' : 'none'
      s.touchAction = pointer ? 'none' : 'auto'
      if (axis === 'v') {
        // At the end edge (the left one in RTL)
        const x = el.scrollLeft + (rtl ? cross : clientWidth - cross - thick)
        s.width = `${thick}px`
        s.height = `${t.track}px`
        s.transform = `translate(${x}px, ${scrollTop + o.mainAxisInset}px)`
        p.thumb.style.height = `${t.length}px`
        p.thumb.style.width = ''
        p.thumb.style.transform = `translateY(${t.offset}px)`
      } else {
        s.width = `${t.track}px`
        s.height = `${thick}px`
        s.transform = `translate(${el.scrollLeft + o.mainAxisInset}px, ${scrollTop + clientHeight - cross - thick}px)`
        const start = rtl ? t.track - t.offset - t.length : t.offset
        p.thumb.style.width = `${t.length}px`
        p.thumb.style.height = ''
        p.thumb.style.transform = `translateX(${start}px)`
      }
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
    if (!o.fade || hovered || pressed) return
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

  function onScroll() {
    if (o.fade) {
      show()
      scheduleFade()
    }
    if (hovered && !pressed && lastHover) hoverAt(lastHover.x, lastHover.y)
    draw()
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
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom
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
      hovered = axis
      if (axis) show()
      else scheduleFade()
    }
    setThumbHover(axis && inThumb(axis, axisPos(axis, x, y)) ? axis : null)
    draw()
  }
  function onContainerMove(e: PointerEvent) {
    // Hover comes only from pointers that aren't pressed (no touch drags, no held mouse buttons)
    if (!interactive() || e.pointerType === 'touch' || e.buttons !== 0 || pressed) return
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
    if (!hovered && !thumbHover) return
    hovered = null
    setThumbHover(null)
    lastHover = null
    scheduleFade()
    draw()
  }

  function onDown(axis: Axis, e: PointerEvent) {
    if (!interactive() || e.button !== 0) return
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
    scheduleFade()
    draw()
  }

  // ── Lifecycle ──
  let restorePosition = false
  let hadClass = false
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => draw()) : undefined
  const mutationObserver = typeof MutationObserver === 'function' ? new MutationObserver(() => { observeChildren(); sync(); draw() }) : undefined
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
    sync()
    draw()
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
  observeChildren()
  mutationObserver?.observe(el, { childList: true })

  return {
    update: apply,
    draw,
    destroy() {
      destroyed = true
      clearTimeout(fadeTimer)
      cancelAnimationFrame(fadeRaf)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('pointermove', onContainerMove)
      el.removeEventListener('pointerleave', onContainerLeave)
      for (const axis of ['v', 'h'] as Axis[]) parts[axis]?.track.remove()
      if (!hadClass) el.classList.remove('m3-scrollable-hidden')
      if (restorePosition) el.style.position = ''
    },
  }
}
