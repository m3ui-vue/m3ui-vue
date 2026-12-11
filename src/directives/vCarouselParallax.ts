import type { Directive } from 'vue'
import { isRtl } from '../composables/_rtl'

/** Options for `v-carousel-parallax`. */
export interface CarouselParallaxOptions {
  /** Corner radius of the clip (Compose's `shape`): px, or any CSS length. Default 0 */
  radius?: number | string
  /**
   * What scrolls (the viewport the item enters and leaves): an element, a CSS selector for it (looked up among the
   * item's ancestors first), or `window`. Default: the nearest scrollable ancestor, else the window.
   */
  scroller?: HTMLElement | Window | string | null
  /** No effect while true (the item is drawn whole) */
  disabled?: boolean
}

/** `v-carousel-parallax` value: nothing (no rounding), a corner radius, `false` (off), or an options object. */
export type CarouselParallaxValue = number | string | boolean | CarouselParallaxOptions | null | undefined

interface Rect { left: number; top: number; right: number; bottom: number }
interface Size { width: number; height: number }
interface Offset { x: number; y: number }

// Pure port of androidx compose/material3/carousel/CarouselParallaxScrollEffect.kt (calculateMaskRect,
// calculateTranslation, calculateSignedMaskProgress, getEffectIntensity), kept close to upstream to diff it.
// itemOffset: from the viewport's start (left in LTR, right in RTL) / top edge to the item's start / top edge;
// null = Offset.Unspecified (no effect).

const lerp = (outMin: number, outMax: number, inMin: number, inMax: number, v: number) =>
  outMin + (outMax - outMin) * ((v - inMin) / (inMax - inMin))
const coerceIn = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const isEmpty = (s: Size) => s.width <= 0 || s.height <= 0

/** Signed mask progress in [-1, 1] along one axis: positive past the start/top edge, negative past the end/bottom */
function signedMaskProgress(itemOffset: number, itemSize: number, viewportSize: number): number {
  const startThreshold = Math.min(0, viewportSize - itemSize)
  const endThreshold = Math.max(0, viewportSize - itemSize)
  const effectiveSize = Math.min(itemSize, viewportSize)
  if (itemOffset < startThreshold) return coerceIn((startThreshold - itemOffset) / effectiveSize, 0, 1)
  if (itemOffset > endThreshold) return -coerceIn((itemOffset - endThreshold) / effectiveSize, 0, 1)
  return 0
}

/** 1/4 to 1/2 by the item's aspect ratio along the axis: the share of the overflow that becomes translation */
function effectIntensity(mainAxisSize: number, crossAxisSize: number): number {
  const ar = mainAxisSize / crossAxisSize
  if (ar >= 16 / 9) return 1 / 2
  if (ar >= 1) return lerp(1 / 3, 1 / 2, 1, 16 / 9, ar)
  if (ar >= 9 / 16) return lerp(1 / 4, 1 / 3, 9 / 16, 1, ar)
  return 1 / 4
}

/** @internal The visible part of the item, in its own (untranslated) coordinates */
export function calculateMaskRect(itemOffset: Offset | null, itemSize: Size, viewportSize: Size, rtl: boolean): Rect {
  if (!itemOffset || isEmpty(itemSize) || isEmpty(viewportSize)) {
    return { left: 0, top: 0, right: itemSize.width, bottom: itemSize.height }
  }
  const hIntensity = effectIntensity(itemSize.width, itemSize.height)
  const hProgress = signedMaskProgress(itemOffset.x, itemSize.width, viewportSize.width)
  const maxHInset = Math.min(itemSize.width, viewportSize.width) * (1 - hIntensity)
  const insetStart = hProgress > 0 ? maxHInset * hProgress : 0
  const insetEnd = hProgress < 0 ? maxHInset * -hProgress : 0

  const vIntensity = effectIntensity(itemSize.height, itemSize.width)
  const vProgress = signedMaskProgress(itemOffset.y, itemSize.height, viewportSize.height)
  const maxVInset = Math.min(itemSize.height, viewportSize.height) * (1 - vIntensity)
  const insetTop = vProgress > 0 ? maxVInset * vProgress : 0
  const insetBottom = vProgress < 0 ? maxVInset * -vProgress : 0

  const insetLeft = rtl ? insetEnd : insetStart
  const insetRight = rtl ? insetStart : insetEnd
  return {
    left: insetLeft,
    top: insetTop,
    right: Math.max(itemSize.width - insetRight, insetLeft),
    bottom: Math.max(itemSize.height - insetBottom, insetTop),
  }
}

/** @internal How far the item's content is drawn from its place (physical x) */
export function calculateTranslation(itemOffset: Offset | null, itemSize: Size, viewportSize: Size, rtl: boolean): Offset {
  if (!itemOffset || isEmpty(itemSize) || isEmpty(viewportSize)) return { x: 0, y: 0 }
  const hIntensity = effectIntensity(itemSize.width, itemSize.height)
  const hProgress = signedMaskProgress(itemOffset.x, itemSize.width, viewportSize.width)
  const startEnd = Math.min(itemSize.width, viewportSize.width) * hIntensity * hProgress
  const vIntensity = effectIntensity(itemSize.height, itemSize.width)
  const vProgress = signedMaskProgress(itemOffset.y, itemSize.height, viewportSize.height)
  const y = Math.min(itemSize.height, viewportSize.height) * vIntensity * vProgress
  return { x: rtl ? -startEnd : startEnd, y }
}

interface ParallaxState {
  options: CarouselParallaxOptions
  scroller: HTMLElement | Window | null
  tx: number
  ty: number
  frame: number
  resize: ResizeObserver | null
  schedule: () => void
}

const states = new WeakMap<HTMLElement, ParallaxState>()

function normalize(value: CarouselParallaxValue): CarouselParallaxOptions {
  if (value === false) return { disabled: true }
  if (typeof value === 'number' || typeof value === 'string') return { radius: value }
  if (value === true || value == null) return {}
  return value
}

const SCROLLS = /(auto|scroll|overlay)/
function nearestScroller(el: HTMLElement): HTMLElement | Window {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p)
    if (SCROLLS.test(s.overflowX) || SCROLLS.test(s.overflowY) || SCROLLS.test(s.overflow)) return p
  }
  return window
}

function resolve(el: HTMLElement, options: CarouselParallaxOptions): HTMLElement | Window | null {
  if (options.disabled) return null
  const { scroller } = options
  if (scroller == null) return 'scroller' in options && scroller === null ? null : nearestScroller(el)
  if (typeof scroller === 'string') return el.parentElement?.closest<HTMLElement>(scroller) ?? document.querySelector<HTMLElement>(scroller)
  return scroller
}

function clear(el: HTMLElement) {
  el.style.clipPath = ''
  el.style.translate = ''
}

function update(el: HTMLElement, state: ParallaxState) {
  state.frame = 0
  const scroller = state.scroller
  if (!scroller) return
  const rtl = isRtl(el)
  // The item's layout box: its rect without the translation this directive draws it with
  const r = el.getBoundingClientRect()
  const itemLeft = r.left - state.tx
  const itemTop = r.top - state.ty
  const itemSize = { width: el.offsetWidth, height: el.offsetHeight }
  let vLeft: number, vTop: number, viewport: Size, scrollsX: boolean, scrollsY: boolean
  if (scroller instanceof Window) {
    vLeft = 0
    vTop = 0
    viewport = { width: document.documentElement.clientWidth || window.innerWidth, height: document.documentElement.clientHeight || window.innerHeight }
    scrollsX = document.documentElement.scrollWidth > viewport.width
    scrollsY = document.documentElement.scrollHeight > viewport.height
  } else {
    // The viewport includes the content padding (the padding box), as Compose's does
    const sr = scroller.getBoundingClientRect()
    vLeft = sr.left + scroller.clientLeft
    vTop = sr.top + scroller.clientTop
    viewport = { width: scroller.clientWidth, height: scroller.clientHeight }
    scrollsX = scroller.scrollWidth > scroller.clientWidth
    scrollsY = scroller.scrollHeight > scroller.clientHeight
  }
  // Like the lazy layouts' providers, only the axes that scroll take part (the cross axis offset is 0)
  const x = !scrollsX ? 0 : rtl ? vLeft + viewport.width - (itemLeft + itemSize.width) : itemLeft - vLeft
  const y = !scrollsY ? 0 : itemTop - vTop
  const offset = { x, y }
  const mask = calculateMaskRect(offset, itemSize, viewport, rtl)
  const t = calculateTranslation(offset, itemSize, viewport, rtl)
  state.tx = t.x
  state.ty = t.y
  // Content drawn at +t inside a clip that stays on the mask: translating the element moves its clip with it, so
  // the inset is the mask's rect minus t (never negative: the translation is at most the inset's share)
  const top = mask.top - t.y
  const left = mask.left - t.x
  const right = itemSize.width - mask.right + t.x
  const bottom = itemSize.height - mask.bottom + t.y
  const { radius } = state.options
  const round = radius == null || radius === 0 ? '' : ` round ${typeof radius === 'number' ? `${radius}px` : radius}`
  el.style.translate = t.x || t.y ? `${t.x}px ${t.y}px` : ''
  el.style.clipPath = `inset(${top}px ${right}px ${bottom}px ${left}px${round})`
}

function attach(el: HTMLElement, state: ParallaxState) {
  const scroller = resolve(el, state.options)
  if (scroller !== state.scroller) {
    state.scroller?.removeEventListener('scroll', state.schedule)
    if (state.scroller && !(state.scroller instanceof Window)) state.resize?.unobserve(state.scroller)
    state.scroller = scroller
    if (scroller) {
      scroller.addEventListener('scroll', state.schedule, { passive: true })
      if (!(scroller instanceof Window)) state.resize?.observe(scroller)
    }
  }
  if (!scroller) {
    state.tx = 0
    state.ty = 0
    clear(el)
    return
  }
  update(el, state)
}

/**
 * M3's uncontained multi-aspect carousel effect (Compose's `Modifier.carouselParallaxScrollEffect`): put it on each
 * item of any scrolling row, column or grid (items may differ in size). As an item enters or leaves the scroller's
 * viewport, it is clipped from the edge it crosses and its content slides the other way, a parallax of 1/4 to 1/2 of
 * the overflow by the item's aspect ratio. `v-carousel-parallax="16"` rounds the clip (Compose's `shape`), or
 * `{ radius, scroller, disabled }`. Registered globally by `createM3UI()`; import `vCarouselParallax` without it.
 */
export const vCarouselParallax: Directive<HTMLElement, CarouselParallaxValue> = {
  mounted(el, binding) {
    const state: ParallaxState = {
      options: normalize(binding.value),
      scroller: null,
      tx: 0,
      ty: 0,
      frame: 0,
      resize: null,
      schedule: () => {
        if (state.frame) return
        state.frame = requestAnimationFrame(() => update(el, state))
      },
    }
    if (typeof ResizeObserver !== 'undefined') {
      state.resize = new ResizeObserver(() => state.schedule())
      state.resize.observe(el)
    }
    window.addEventListener('resize', state.schedule, { passive: true })
    states.set(el, state)
    attach(el, state)
  },
  updated(el, binding) {
    const state = states.get(el)
    if (!state) return
    state.options = normalize(binding.value)
    attach(el, state)
  },
  beforeUnmount(el) {
    const state = states.get(el)
    if (!state) return
    if (state.frame) cancelAnimationFrame(state.frame)
    state.scroller?.removeEventListener('scroll', state.schedule)
    window.removeEventListener('resize', state.schedule)
    state.resize?.disconnect()
    clear(el)
    states.delete(el)
  },
}
