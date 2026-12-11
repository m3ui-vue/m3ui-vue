import {
  computed,
  getCurrentInstance,
  getCurrentScope,
  onMounted,
  onScopeDispose,
  ref,
  shallowRef,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue'
import { shouldReduceMotion } from './motion'

/** A section to watch: its element, or its id */
export type ScrollSpyTarget = HTMLElement | string | null | undefined

export interface ScrollSpyOptions {
  /**
   * The sections, in document order: a CSS selector (`'article h2'`, looked up inside `root` when it's an element),
   * or an array of elements and/or ids. Refs and getters are followed; call `refresh()` after the DOM changes in a
   * way they can't see (sections added inside a selector's reach).
   */
  targets: MaybeRefOrGetter<string | readonly ScrollSpyTarget[] | null | undefined>
  /**
   * The scroll container. Defaults to the nearest scrolling ancestor of the first section, or the window when
   * there's none.
   */
  root?: MaybeRefOrGetter<HTMLElement | Window | null | undefined>
  /**
   * Distance in px from the top of the scroll area to the line a section's top has to pass to become active, e.g.
   * the height of a sticky header (default 0). A getter is read each time, so it can follow a header that resizes.
   * `scrollTo()` also stops a section this far below the top.
   */
  offset?: MaybeRefOrGetter<number>
  /**
   * Keep the URL's hash in step with the active section: `'replace'` rewrites the current history entry,
   * `'push'` adds an entry for each section picked with `scrollTo()` (scrolling by hand still replaces, so it
   * doesn't flood the history). Default `false`. On start, a hash naming one of the sections scrolls to it.
   */
  hash?: 'replace' | 'push' | false
}

export interface ScrollSpyScrollOptions {
  /** `'smooth'` (default) or `'auto'`/`'instant'`; always instant when the user asks for reduced motion */
  behavior?: ScrollBehavior
}

export interface ScrollSpyReturn {
  /** The id of the active section, `null` above the first one (or when it has no id) */
  activeId: ComputedRef<string | null>
  /** The index of the active section in `targets`, `-1` above the first one */
  activeIndex: Ref<number>
  /** The ids of the sections found, in order (`''` for an element without an id) */
  ids: Ref<string[]>
  /**
   * Scrolls a section (by id or index) to the offset line. Until that scroll ends, or the user scrolls themselves,
   * it stays active, without passing through the sections scrolled over.
   */
  scrollTo: (target: string | number, options?: ScrollSpyScrollOptions) => void
  /** Looks the sections up again and recomputes the active one (after content changed) */
  refresh: () => void
}

/**
 * Which section is active: the last one whose top has reached the line (`tops` relative to the scroll area's top),
 * `-1` when none has. At the very bottom of the scroll, the last section that has come into view wins even when
 * its top can't reach the line (a short last section). Exported for tests.
 */
export function pickActiveSection(tops: readonly number[], line: number, atBottom: boolean, viewHeight: number): number {
  if (atBottom) {
    for (let i = tops.length - 1; i >= 0; i--) if (tops[i]! < viewHeight) return i
  }
  let active = -1
  // 1px of slack: a scroll to the line can land a fraction short of it
  for (let i = 0; i < tops.length; i++) {
    if (tops[i]! <= line + 1) active = i
    else break
  }
  return active
}

/** The nearest ancestor that scrolls vertically, or the window */
export function scrollParent(el: HTMLElement | null | undefined): HTMLElement | Window {
  let node = el?.parentElement ?? null
  while (node && node !== document.body && node !== document.documentElement) {
    const { overflowY } = getComputedStyle(node)
    if (/(auto|scroll|overlay)/.test(overflowY)) return node
    node = node.parentElement
  }
  return window
}

const isWindow = (r: HTMLElement | Window): r is Window => typeof window !== 'undefined' && r === window

/**
 * Scroll spy: which of a set of sections is being read, for an "on this page" list or any custom markup.
 * `const { activeId, scrollTo } = useScrollSpy({ targets: '#article h2', offset: 64 })`.
 *
 * The active section is the last one whose top has passed `offset` from the top of the scroll area; at the bottom
 * of the scroll the last section wins even if it's too short to reach the line. Crossings are found with an
 * IntersectionObserver watching a one-pixel line at the offset; a passive scroll listener covers what that can't
 * see (reaching the bottom) and stands in for it where it doesn't exist. During `scrollTo()` the picked section
 * stays active. Safe under SSR: nothing runs until mounted. Not an M3 API (a plus).
 */
export function useScrollSpy(options: ScrollSpyOptions): ScrollSpyReturn {
  const activeIndex = ref(-1)
  const ids = shallowRef<string[]>([])
  const activeId = computed(() => ids.value[activeIndex.value] || null)

  let els: HTMLElement[] = []
  let root: HTMLElement | Window | null = null
  let io: IntersectionObserver | null = null
  let ro: ResizeObserver | null = null
  let frame = 0
  let atBottom = false
  let started = false
  // Programmatic scroll in flight: the picked index stays active until it ends or the user takes over
  let locked = false
  let lockTimer: ReturnType<typeof setTimeout> | undefined
  // After a programmatic scroll ends, the picked section stays until the scroll moves again
  let held = false
  let fromScrollTo = false

  const offsetPx = () => Math.max(0, Number(toValue(options.offset) ?? 0) || 0)
  const viewHeight = () => (root && !isWindow(root) ? root.clientHeight : window.innerHeight)
  const viewTop = () => (root && !isWindow(root) ? root.getBoundingClientRect().top : 0)

  function isAtBottom() {
    if (!root) return false
    if (isWindow(root)) {
      const doc = document.documentElement
      return doc.scrollHeight > window.innerHeight && window.scrollY + window.innerHeight >= doc.scrollHeight - 1
    }
    return root.scrollHeight > root.clientHeight && root.scrollTop + root.clientHeight >= root.scrollHeight - 1
  }

  function resolveTargets(): HTMLElement[] {
    const t = toValue(options.targets)
    if (!t) return []
    if (typeof t === 'string') {
      const r = toValue(options.root)
      const scope: ParentNode = r && !isWindow(r) ? r : document
      try {
        return Array.from(scope.querySelectorAll<HTMLElement>(t))
      } catch {
        return []
      }
    }
    const out: HTMLElement[] = []
    for (const item of t) {
      const el = typeof item === 'string' ? document.getElementById(item) : item
      if (el) out.push(el)
    }
    return out
  }

  function compute() {
    if (!root || locked || held || !els.length) {
      if (!els.length) activeIndex.value = -1
      return
    }
    atBottom = isAtBottom()
    const top = viewTop()
    const tops = els.map((el) => el.getBoundingClientRect().top - top)
    setActive(pickActiveSection(tops, offsetPx(), atBottom, viewHeight()))
  }

  function setActive(i: number) {
    if (i === activeIndex.value) return
    activeIndex.value = i
    writeHash(fromScrollTo && options.hash === 'push' ? 'push' : 'replace')
  }

  function writeHash(mode: 'push' | 'replace') {
    if (!options.hash || typeof history === 'undefined') return
    const id = ids.value[activeIndex.value]
    const url = id ? `#${encodeURIComponent(id)}` : location.pathname + location.search
    if (id ? location.hash === `#${encodeURIComponent(id)}` || location.hash === `#${id}` : !location.hash) return
    if (mode === 'push') history.pushState(history.state, '', url)
    else history.replaceState(history.state, '', url)
  }

  function schedule() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      compute()
    })
  }

  // The line: a strip of the scroll area from `offset` to `offset + 2px`. A section intersects it while its top
  // has passed the line and its bottom hasn't, so every crossing of a top or bottom fires the observer
  function observe() {
    io?.disconnect()
    io = null
    if (typeof IntersectionObserver === 'undefined' || !root || !els.length) return
    const off = offsetPx()
    const below = Math.max(0, viewHeight() - off - 2)
    io = new IntersectionObserver(() => schedule(), {
      root: isWindow(root) ? null : root,
      rootMargin: `-${off}px 0px -${below}px 0px`,
      threshold: 0,
    })
    for (const el of els) io.observe(el)
  }

  function onScroll() {
    if (locked) {
      // Scroll-idle fallback where `scrollend` doesn't exist: release shortly after the last scroll event
      clearTimeout(lockTimer)
      lockTimer = setTimeout(release, 150)
      return
    }
    if (held) {
      held = false
      schedule()
      return
    }
    // With the observer the crossings are covered: only reaching or leaving the bottom needs the scroll event
    if (!io || isAtBottom() !== atBottom) schedule()
  }

  function release() {
    if (!locked) return
    locked = false
    fromScrollTo = false
    clearTimeout(lockTimer)
    // Keep the picked section until the scroll moves again: at the bottom a short section can't reach the line,
    // and recomputing here would hand the highlight to the last one
    held = true
  }

  function onUserInput() {
    if (!locked) return
    locked = false
    fromScrollTo = false
    held = false
    clearTimeout(lockTimer)
    schedule()
  }

  function onKey(e: KeyboardEvent) {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) onUserInput()
  }

  function bind(r: HTMLElement | Window) {
    r.addEventListener('scroll', onScroll, { passive: true })
    r.addEventListener('scrollend', release)
    for (const t of ['wheel', 'touchstart', 'pointerdown'] as const) r.addEventListener(t, onUserInput, { passive: true })
    if (isWindow(r)) r.addEventListener('resize', onResize, { passive: true })
    else {
      ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null
      ro?.observe(r)
    }
  }

  function unbind(r: HTMLElement | Window) {
    r.removeEventListener('scroll', onScroll)
    r.removeEventListener('scrollend', release)
    for (const t of ['wheel', 'touchstart', 'pointerdown'] as const) r.removeEventListener(t, onUserInput)
    if (isWindow(r)) r.removeEventListener('resize', onResize)
    ro?.disconnect()
    ro = null
  }

  function onResize() {
    held = false
    observe()
    schedule()
  }

  function refresh() {
    if (!started) return
    els = resolveTargets()
    ids.value = els.map((el) => el.id)
    const nextRoot = toValue(options.root) ?? scrollParent(els[0])
    if (nextRoot !== root) {
      if (root) unbind(root)
      root = nextRoot
      bind(root)
    }
    observe()
    if (activeIndex.value >= els.length) activeIndex.value = -1
    compute()
  }

  function scrollTo(target: string | number, opts: ScrollSpyScrollOptions = {}) {
    if (!started || !root) return
    const index = typeof target === 'number' ? target : ids.value.indexOf(target)
    const el = els[index]
    if (!el) return
    const rect = el.getBoundingClientRect()
    const current = isWindow(root) ? window.scrollY : root.scrollTop
    const top = Math.max(0, current + rect.top - viewTop() - offsetPx())
    const behavior: ScrollBehavior = shouldReduceMotion() ? 'auto' : (opts.behavior ?? 'smooth')
    locked = true
    held = false
    fromScrollTo = true
    setActive(index)
    fromScrollTo = false
    clearTimeout(lockTimer)
    // Released by scrollend, by the scroll going idle, or right away when there's nowhere to go
    lockTimer = setTimeout(release, behavior === 'smooth' ? 300 : 50)
    root.scrollTo({ top, behavior })
  }

  function start() {
    if (started || typeof window === 'undefined') return
    started = true
    window.addEventListener('keydown', onKey, { passive: true })
    // Read before the first pass, which would rewrite the hash
    const initial = options.hash ? decodeURIComponent(location.hash.slice(1)) : ''
    if (initial) held = true
    refresh()
    held = false
    if (initial && ids.value.includes(initial)) scrollTo(initial, { behavior: 'auto' })
    else if (initial) compute()
  }

  function stop() {
    started = false
    io?.disconnect()
    io = null
    if (root) unbind(root)
    root = null
    cancelAnimationFrame(frame)
    frame = 0
    clearTimeout(lockTimer)
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey)
  }

  watch(
    () => {
      const t = toValue(options.targets)
      return [typeof t === 'string' ? t : t ? [...t] : t, toValue(options.root)]
    },
    () => refresh(),
    { flush: 'post', deep: false },
  )
  watch(() => toValue(options.offset), () => {
    if (!started) return
    observe()
    schedule()
  })

  if (getCurrentInstance()) onMounted(start)
  else if (typeof window !== 'undefined') queueMicrotask(start)
  if (getCurrentScope()) onScopeDispose(stop)

  return { activeId, activeIndex, ids, scrollTo, refresh }
}
