// @m3ui-vue/m3ui-vue/testing — helpers for testing an app built on the library, under a DOM without layout or
// animation clock (happy-dom, jsdom) with @vue/test-utils. They are what the library's own tests use: the plugin
// installed, Web Animations finished on demand, element boxes mocked, and gestures dispatched as real
// PointerEvents (and TouchEvents where a component needs them). Not tied to a test runner: anything that needs a
// clock takes an `advance(ms)` (e.g. vitest's `vi.advanceTimersByTime`, jest's `jest.advanceTimersByTime`).

import { mount, type ComponentMountingOptions } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createM3UI, type M3UIOptions } from '../plugin'
import type { M3Locale } from './useLocale'

// ── Mounting ────────────────────────────────────────────────────────────────────────────────────

export interface M3MountOptions {
  /** Every `createM3UI()` option; `palette`, `locale`, `expressive` below are shortcuts that win over these */
  m3?: M3UIOptions
  /** Built-in palette id (sets `data-palette` on `<html>` like the app would) */
  palette?: string
  /** Locale strings, e.g. `esLocale` from `@m3ui-vue/m3ui-vue/locales` */
  locale?: Partial<M3Locale>
  /** `createM3UI({ expressive })` */
  expressive?: boolean
  /** Page direction: `dir` on `<html>` */
  dir?: 'ltr' | 'rtl'
  /** Dark scheme: the `dark` class on `<html>` */
  dark?: boolean
  /**
   * Let `<Transition>` run its hooks instead of the test-utils stub (default `false`, the stub). Needed to test a
   * component's own enter/leave (sheets, drawers, menus); then `finishAnimations()` ends them.
   */
  transitions?: boolean
  /** Attach to `document.body` (default `true`): focus, teleports and outside clicks need a connected element */
  attach?: boolean
}

/**
 * `mount()` with the library's plugin installed and the page set up the way the options say. Same return as
 * `mount()`; call `resetM3()` after each test so the next one starts from a clean `<html>`.
 */
export function mountM3<T>(
  component: T,
  options: M3MountOptions & ComponentMountingOptions<T> = {} as M3MountOptions & ComponentMountingOptions<T>,
): ReturnType<typeof mount<T>> {
  const { m3, palette, locale, expressive, dir, dark, transitions = false, attach = true, ...rest } = options
  const root = document.documentElement
  if (dir) root.setAttribute('dir', dir)
  if (dark !== undefined) root.classList.toggle('dark', dark)
  if (palette && palette !== 'purple') root.setAttribute('data-palette', palette)
  const plugin = createM3UI({
    ...m3,
    ...(palette !== undefined && { palette }),
    ...(locale !== undefined && { locale }),
    ...(expressive !== undefined && { expressive }),
  })
  const global = (rest as { global?: Record<string, unknown> }).global ?? {}
  const mountOptions = {
    ...rest,
    ...(attach && !(rest as { attachTo?: unknown }).attachTo && { attachTo: document.body }),
    global: {
      ...global,
      plugins: [...((global.plugins as unknown[] | undefined) ?? []), plugin],
      stubs: { ...(transitions && { transition: false, 'transition-group': false }), ...(global.stubs as object | undefined) },
    },
  }
  return mount(component, mountOptions as ComponentMountingOptions<T>) as ReturnType<typeof mount<T>>
}

/**
 * Undoes what `mountM3` and the library leave on the page: `dir`, `dark`, `data-palette`, `data-contrast`,
 * `data-m3-color-scheme` on `<html>`, the library's localStorage keys (`m3-*`, any prefix) and teleported overlays
 * left in `<body>` by components that weren't unmounted.
 */
export function resetM3() {
  const root = document.documentElement
  root.removeAttribute('dir')
  root.classList.remove('dark')
  for (const a of ['data-palette', 'data-contrast', 'data-m3-color-scheme']) root.removeAttribute(a)
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && /(^|-)m3-/.test(k)) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
  } catch { /* no storage */ }
  document.body.style.overflow = ''
  document.body.style.userSelect = ''
}

// ── Animations and frames ───────────────────────────────────────────────────────────────────────

/**
 * Ends every running Web Animation under `root` (default: the whole document, so teleported panels count). The
 * library plays enter/exit motion (sheets, drawers, menus, MTransition) as Web Animations, which a test DOM never
 * advances on its own: finishing them runs their `onfinish`, so a closed panel unmounts. Returns how many it ended.
 */
export function finishAnimations(root: Element | Document = document): number {
  const els: Element[] = root instanceof Document
    ? [root.documentElement, ...root.documentElement.querySelectorAll('*')]
    : [root, ...root.querySelectorAll('*')]
  let count = 0
  for (const el of els) {
    if (typeof el.getAnimations !== 'function') continue
    for (const a of el.getAnimations()) {
      if (a.playState === 'running' || a.playState === 'paused') {
        a.finish()
        count++
      }
    }
  }
  return count
}

/** Waits for the next animation frame, then Vue's next tick. With fake timers, advance the clock instead. */
export function nextFrame(): Promise<void> {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve())).then(() => nextTick())
}

/**
 * Lets the library's spring loops (rAF) run for `ms` of their time. With fake timers pass `advance` (they drive
 * `requestAnimationFrame` too); without, it waits for frames in real time.
 */
export async function runFrames(ms: number, advance?: (ms: number) => unknown): Promise<void> {
  if (advance) {
    for (let t = 0; t < ms; t += 16) await advance(16)
    await nextTick()
    return
  }
  const end = performance.now() + ms
  while (performance.now() < end) await nextFrame()
}

// ── Layout ──────────────────────────────────────────────────────────────────────────────────────

export interface MockBox { left?: number; top?: number; width?: number; height?: number }

/**
 * Gives an element a box, since a test DOM has no layout: `getBoundingClientRect()` and the `offset*`/`client*`
 * sizes (offsets relative to the parent are `left`/`top`). Returns a function that removes the mock.
 */
export function mockRect(el: Element, box: MockBox): () => void {
  const { left = 0, top = 0, width = 0, height = 0 } = box
  const target = el as HTMLElement
  const rect = () => ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON() { return this } }) as DOMRect
  const original = target.getBoundingClientRect
  target.getBoundingClientRect = rect
  const props: Record<string, number> = {
    offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height, clientWidth: width, clientHeight: height,
  }
  for (const [k, v] of Object.entries(props)) Object.defineProperty(target, k, { value: v, configurable: true })
  return () => {
    target.getBoundingClientRect = original
    for (const k of Object.keys(props)) delete (target as unknown as Record<string, unknown>)[k]
  }
}

/**
 * Mocks a row of elements laid out one after another, `size` px each along `axis` (lists, tabs, kanban cards…).
 * Returns a function that removes the mocks.
 */
export function mockStack(els: ArrayLike<Element>, size: number, { axis = 'y', cross = 300, gap = 0, start = 0 }: {
  axis?: 'x' | 'y'
  /** The other dimension of every element */
  cross?: number
  gap?: number
  start?: number
} = {}): () => void {
  const undo = Array.from(els, (el, i) => {
    const pos = start + i * (size + gap)
    return mockRect(el, axis === 'y' ? { top: pos, height: size, width: cross } : { left: pos, width: size, height: cross })
  })
  return () => undo.forEach((u) => u())
}

/** Sets the window's size (`innerWidth`/`innerHeight`) and fires `resize`, for breakpoint-driven components. */
export function mockViewport(width: number, height = 800) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true })
  window.dispatchEvent(new Event('resize'))
}

// ── Gestures ────────────────────────────────────────────────────────────────────────────────────

export type PointerKind = 'mouse' | 'touch' | 'pen'
export interface Point { x: number; y: number }

let clock = 1000

function pointerEvent(type: string, p: Point, pointerType: PointerKind, time: number) {
  const e = new PointerEvent(type, {
    pointerId: 1, pointerType, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true,
    clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, composed: true,
  })
  // A test DOM stamps events with its own clock: pin it so velocities are what the gesture says
  Object.defineProperty(e, 'timeStamp', { value: time })
  return e
}

function touchEvent(type: string, target: Element, p: Point, time: number) {
  const t = { identifier: 1, target, clientX: p.x, clientY: p.y, pageX: p.x, pageY: p.y, screenX: p.x, screenY: p.y }
  const e = new Event(type, { bubbles: true, cancelable: true, composed: true }) as Event & Record<string, unknown>
  Object.assign(e, { touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t] })
  Object.defineProperty(e, 'timeStamp', { value: time })
  return e
}

/** The center of an element's (mocked) box */
function centerOf(el: Element): Point {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

export interface GestureOptions {
  /** `mouse` (default for drags), `touch` or `pen` */
  pointerType?: PointerKind
  /**
   * Which events to send: `pointer` (default), `touch` (TouchEvents only, for components that read touches) or
   * `both`, interleaved the way a phone fires them (pointerdown, touchstart, pointermove, touchmove…)
   */
  events?: 'pointer' | 'touch' | 'both'
  /** Moves the clock between steps (fake timers); without it the gesture is dispatched at once */
  advance?: (ms: number) => unknown
}

export interface DragOptions extends GestureOptions {
  /** Start point (default: the element's center) */
  from?: Point
  /** End point… */
  to?: Point
  /** …or a distance from the start */
  by?: { dx?: number; dy?: number }
  /** Move events between down and up (default 6) */
  steps?: number
  /** Time between move events (default 16), which sets the release velocity */
  stepMs?: number
  /** Hold still after pressing for this long before moving (a long-press drag on touch) */
  hold?: number
  /** Don't lift at the end (check the in-between state, then call the returned `release()`) */
  keepDown?: boolean
}

export interface DragResult {
  /** The events dispatched, in order (check `defaultPrevented` on a move, say) */
  events: Event[]
  /** Lifts the pointer, when `keepDown` was set */
  release: () => Promise<void>
}

/**
 * A press, moves and release: `pointerdown` on the element, `pointermove`/`pointerup` on `window` (where the
 * library listens once a drag starts), and/or TouchEvents on the element. Ends with Vue's next tick.
 */
export async function drag(el: Element, options: DragOptions = {}): Promise<DragResult> {
  const { pointerType = 'mouse', events = 'pointer', advance, steps = 6, stepMs = 16, hold = 0, keepDown = false } = options
  const from = options.from ?? centerOf(el)
  const to = options.to ?? { x: from.x + (options.by?.dx ?? 0), y: from.y + (options.by?.dy ?? 0) }
  const sent: Event[] = []
  const pointer = events !== 'touch'
  const touch = events !== 'pointer'
  const send = (target: EventTarget, e: Event) => { target.dispatchEvent(e); sent.push(e) }

  if (pointer) send(el, pointerEvent('pointerdown', from, pointerType, clock))
  if (touch) send(el, touchEvent('touchstart', el, from, clock))
  if (hold) {
    clock += hold
    if (advance) await advance(hold)
    else await new Promise((r) => setTimeout(r, hold))
  }
  for (let i = 1; i <= steps; i++) {
    clock += stepMs
    if (advance) await advance(stepMs)
    const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }
    if (pointer) send(window, pointerEvent('pointermove', p, pointerType, clock))
    if (touch) send(el, touchEvent('touchmove', el, p, clock))
  }
  const release = async () => {
    if (pointer) send(window, pointerEvent('pointerup', to, pointerType, clock))
    if (touch) send(el, touchEvent('touchend', el, to, clock))
    clock += stepMs
    await nextTick()
  }
  if (!keepDown) await release()
  else await nextTick()
  return { events: sent, release }
}

/** A tap or click without movement, at the element's center (or `at`). */
export async function tap(el: Element, { at, pointerType = 'mouse', events = 'pointer' }: GestureOptions & { at?: Point } = {}) {
  await drag(el, { from: at, steps: 0, pointerType, events })
  if (events !== 'touch') el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: at?.x, clientY: at?.y }))
  await nextTick()
}

/**
 * Presses and holds (touch by default) for `duration` ms (default 600, past the library's long-press times), then
 * lifts unless `keepDown`. With fake timers pass `advance`; without, it waits in real time.
 */
export async function longPress(el: Element, options: GestureOptions & { duration?: number; at?: Point; keepDown?: boolean } = {}) {
  const { duration = 600, pointerType = 'touch', ...rest } = options
  return drag(el, { ...rest, from: options.at, steps: 0, hold: duration, pointerType })
}

export type SwipeDirection = 'left' | 'right' | 'up' | 'down'

/**
 * A quick flick (touch by default): `distance` px (default 120) in `duration` ms (default 80). Use `drag()` with a
 * large `stepMs` for a slow drag that shouldn't count as a fling.
 */
export async function swipe(el: Element, direction: SwipeDirection, options: GestureOptions & { distance?: number; duration?: number; from?: Point } = {}) {
  const { distance = 120, duration = 80, pointerType = 'touch', ...rest } = options
  const steps = 5
  const sign = direction === 'left' || direction === 'up' ? -1 : 1
  const by = direction === 'left' || direction === 'right' ? { dx: sign * distance } : { dy: sign * distance }
  return drag(el, { ...rest, by, steps, stepMs: duration / steps, pointerType })
}

/** Dispatches a key on the element (default: the focused one), `keydown` then `keyup`. `key` like `'Enter'`, `'ArrowDown'`. */
export async function press(key: string, { target, ctrl = false, shift = false, alt = false, meta = false }: {
  target?: Element
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  meta?: boolean
} = {}) {
  const el = target ?? document.activeElement ?? document.body
  const init = { key, bubbles: true, cancelable: true, ctrlKey: ctrl, shiftKey: shift, altKey: alt, metaKey: meta }
  const down = new KeyboardEvent('keydown', init)
  el.dispatchEvent(down)
  el.dispatchEvent(new KeyboardEvent('keyup', init))
  await nextTick()
  return down
}
