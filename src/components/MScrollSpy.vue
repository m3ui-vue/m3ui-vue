<script lang="ts">
/** A section listed by `MScrollSpy`. */
export interface ScrollSpyItem {
  /** Id of the section's element in the page */
  id: string
  /** Text shown in the list */
  label: string
  /** Nesting depth from 1 (default), indented in the vertical list */
  level?: number
  /** Icon name (Material Symbols) before the label */
  icon?: string
}
</script>

<script setup lang="ts">
/**
 * An "on this page" table of contents: lists a page's sections, marks the one being read and scrolls to a section
 * when its link is picked. Not an M3 component (a plus), built from M3 pieces: the `pill` variant is a navigation
 * drawer item's secondary-container indicator, the `line` variant a tab indicator on the start edge, and the
 * indicator slides between items on M3's DefaultSpatial spring. Takes `items`, or builds them from the headings
 * inside `source` (giving an id to each heading that has none, never changing one). Horizontal, it's a scrollable
 * row of chips (for narrow screens) that keeps the active one in view.
 *
 * It's a `<nav>` holding a list of ordinary `href="#id"` links (`aria-current="location"` on the active one), so
 * the keyboard and assistive tech treat it as plain links. The spying itself is `useScrollSpy`, exported for
 * custom markup.
 *
 * @slot item Custom content for each link instead of its icon and label, inside the link (which keeps its click,
 *   state layer and focus ring). Receives `{ item, index, active }`.
 * @event update:active Emitted with the id of the section that became active (`null` above the first one).
 */
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useScrollSpy } from '../composables/useScrollSpy'
import { useSpring, DEFAULT_SPATIAL } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'
import { useLocale } from '../composables/useLocale'
import { TOUCH_TARGET } from '../composables/_touchTarget'
import { vStateLayer } from '../directives/vStateLayer'
import { vFocusRing } from '../directives/vFocusRing'
import MIcon from './MIcon.vue'

const props = withDefaults(defineProps<{
  /** The sections to list (see `ScrollSpyItem`). Leave out to build them from the headings inside `source`. */
  items?: ScrollSpyItem[]
  /** Element (or CSS selector) whose headings make the list when `items` isn't given */
  source?: HTMLElement | string | null
  /** Which headings inside `source` become items (default `'h2, h3'`); their level sets the indent */
  headings?: string
  /** The id of the active section (`v-model:active`); setting it scrolls there */
  active?: string | null
  /** `line` (default): a sliding line on the start edge. `pill`: a secondary-container pill behind the active item, as M3 drawer items. */
  variant?: 'line' | 'pill'
  /** `vertical` (default) list, or `horizontal`: a scrollable row of chips for narrow screens */
  orientation?: 'vertical' | 'horizontal'
  /** Scroll container of the sections (default: their nearest scrolling ancestor, or the window) */
  root?: HTMLElement | Window | null
  /** Top offset in px for a sticky header: where a section counts as reached and where a click stops it (default 0) */
  offset?: number | (() => number)
  /** Keep the URL hash in step: `'replace'`, `'push'` (a history entry per click) or `false` (default) */
  hash?: 'replace' | 'push' | false
  /** Scroll behavior on click (default `'smooth'`; instant anyway under reduced motion) */
  behavior?: ScrollBehavior
  /** Accessible name of the `<nav>` (default: the locale's "On this page") */
  label?: string
}>(), {
  items: undefined,
  source: null,
  headings: 'h2, h3',
  active: undefined,
  variant: 'line',
  orientation: 'vertical',
  root: null,
  offset: 0,
  hash: false,
  behavior: 'smooth',
  label: undefined,
})

const emit = defineEmits<{
  'update:active': [id: string | null]
}>()

const t = useLocale()

// --- Items: given, or collected from the headings in `source`
const collected = shallowRef<ScrollSpyItem[]>([])
const list = computed<ScrollSpyItem[]>(() => props.items ?? collected.value)

function slugify(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
}

function sourceEl(): HTMLElement | null {
  const s = props.source
  if (!s || typeof document === 'undefined') return null
  return typeof s === 'string' ? document.querySelector<HTMLElement>(s) : s
}

function collect() {
  if (props.items) return
  const el = sourceEl()
  if (!el) {
    collected.value = []
    return
  }
  const found = Array.from(el.querySelectorAll<HTMLElement>(props.headings))
  const levels = found.map((h) => (/^H([1-6])$/.test(h.tagName) ? Number(h.tagName[1]) : Number(h.getAttribute('aria-level')) || 2))
  const top = Math.min(...levels)
  const used = new Set<string>()
  const out: ScrollSpyItem[] = []
  found.forEach((h, i) => {
    const label = (h.textContent ?? '').trim()
    if (!label && !h.id) return
    // Only ever add an id: one the page already gave a heading is someone's link target
    if (!h.id) {
      const base = slugify(label) || 'section'
      let id = base
      for (let n = 2; used.has(id) || document.getElementById(id); n++) id = `${base}-${n}`
      h.id = id
    }
    used.add(h.id)
    out.push({ id: h.id, label: label || h.id, level: levels[i]! - top + 1 })
  })
  collected.value = out
}

// --- Spying
const ids = computed(() => list.value.map((i) => i.id))
const spy = useScrollSpy({
  targets: () => ids.value,
  root: () => props.root,
  offset: () => (typeof props.offset === 'function' ? props.offset() : props.offset),
  hash: props.hash,
})
const current = spy.activeId

watch(current, (id) => {
  if (id !== props.active) emit('update:active', id)
})
watch(() => props.active, (id) => {
  if (id && id !== current.value) spy.scrollTo(id, { behavior: props.behavior })
})

function go(e: MouseEvent, item: ScrollSpyItem) {
  // A modified click opens the link as the browser would (new tab…)
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  spy.scrollTo(item.id, { behavior: props.behavior })
}

// --- Indicator: slides to the active link on a spring, written imperatively
const horizontal = computed(() => props.orientation === 'horizontal')
const scroller = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const indicator = ref<HTMLElement | null>(null)
const links = new Map<string, HTMLElement>()
const setLink = (id: string) => (el: unknown) => {
  if (el instanceof HTMLElement) links.set(id, el)
  else links.delete(id)
}

// [position, size] along the list's axis, in px from the track's start
const target = ref<[number, number]>([0, 0])
const { snap } = useSpring(() => target.value, ([pos, size]) => {
  const el = indicator.value
  if (!el) return
  if (horizontal.value) {
    el.style.transform = `translateX(${pos}px)`
    el.style.width = `${size}px`
    el.style.height = ''
  } else {
    el.style.transform = `translateY(${pos}px)`
    el.style.height = `${size}px`
    el.style.width = ''
  }
}, DEFAULT_SPATIAL)

let shown = false
function measure(animate = true) {
  const el = current.value ? links.get(current.value) : undefined
  const ind = indicator.value
  if (!ind) return
  if (!el) {
    ind.style.opacity = '0'
    shown = false
    return
  }
  // offsetLeft/Top ignore transforms and are relative to the positioned track
  target.value = horizontal.value ? [el.offsetLeft, el.offsetWidth] : [el.offsetTop, el.offsetHeight]
  ind.style.opacity = '1'
  // Appearing: in place, no slide in from the last spot or from 0
  if (!animate || !shown) snap()
  shown = true
}

// Horizontal: keep the active chip in view by scrolling the row itself (scrollIntoView would also scroll the page)
function reveal(animate: boolean) {
  const row = scroller.value
  const el = current.value ? links.get(current.value) : undefined
  if (!horizontal.value || !row || !el) return
  const r = row.getBoundingClientRect()
  const e = el.getBoundingClientRect()
  const pad = 16
  if (e.left >= r.left + pad && e.right <= r.right - pad) return
  // Out of view (or at the edge): center it, so its neighbors show too
  const delta = e.left + e.width / 2 - (r.left + r.width / 2)
  row.scrollBy({ left: delta, behavior: animate && !shouldReduceMotion() ? 'smooth' : 'auto' })
}

watch([current, list, () => props.orientation, () => props.variant], async (_n, old) => {
  await nextTick()
  const layoutChanged = !old || old[2] !== props.orientation || old[3] !== props.variant
  measure(!layoutChanged)
  reveal(!layoutChanged)
}, { flush: 'post' })

let ro: ResizeObserver | null = null
let mo: MutationObserver | null = null
let moFrame = 0

watch(() => [props.source, props.headings, props.items] as const, () => {
  collect()
  observeSource()
})

function observeSource() {
  mo?.disconnect()
  mo = null
  const el = sourceEl()
  if (props.items || !el || typeof MutationObserver === 'undefined') return
  // Content arriving later (async, v-if) adds headings; attributes are left out so our own ids don't loop
  mo = new MutationObserver(() => {
    if (moFrame) return
    moFrame = requestAnimationFrame(() => {
      moFrame = 0
      collect()
    })
  })
  mo.observe(el, { childList: true, subtree: true, characterData: true })
}

onMounted(() => {
  collect()
  observeSource()
  nextTick(() => {
    measure(false)
    reveal(false)
  })
  if (typeof ResizeObserver !== 'undefined' && track.value) {
    ro = new ResizeObserver(() => measure(false))
    ro.observe(track.value)
  }
})

onUnmounted(() => {
  ro?.disconnect()
  mo?.disconnect()
  cancelAnimationFrame(moFrame)
})

defineExpose({
  /** Scrolls to a section by id or index */
  scrollTo: spy.scrollTo,
  /** Collects the headings and looks the sections up again (after the content changed) */
  refresh: () => {
    collect()
    spy.refresh()
  },
})

const linkClass = (active: boolean) => {
  const pill = props.variant === 'pill'
  if (horizontal.value) {
    return [
      'h-8 rounded-full px-4 text-label-large font-medium',
      TOUCH_TARGET,
      pill
        ? ['border', active ? 'border-transparent text-on-secondary-container' : 'border-outline-variant text-on-surface-variant']
        : ['rounded-b-none', active ? 'text-primary' : 'text-on-surface-variant'],
    ]
  }
  return [
    'min-h-10 py-2 pointer-coarse:min-h-12 text-body-medium',
    pill ? 'rounded-full px-4' : 'rounded-e-full pe-4',
    pill
      ? (active ? 'font-medium text-on-secondary-container' : 'text-on-surface-variant')
      : (active ? 'font-medium text-primary' : 'text-on-surface-variant hover:text-on-surface'),
  ]
}

const indent = (item: ScrollSpyItem) => {
  if (horizontal.value) return undefined
  const level = Math.max(1, item.level ?? 1)
  return { paddingInlineStart: `${16 + (level - 1) * 12}px` }
}
</script>

<template>
  <nav
    :aria-label="label ?? t.scrollSpyLabel"
    class="m3-scroll-spy"
    :class="horizontal ? 'm3-scroll-spy-horizontal' : 'm3-scroll-spy-vertical'"
  >
    <div
      ref="scroller"
      :class="horizontal ? 'm3-scroll-spy-row overflow-x-auto overscroll-x-contain py-2' : ''"
    >
      <div
        ref="track"
        class="relative"
        :class="horizontal
          ? ['w-max', variant === 'line' ? 'border-b border-outline-variant' : '']
          : [variant === 'line' ? 'border-s border-outline-variant' : '']"
      >
        <!-- Horizontal: placed from the physical left, as offsetLeft is (RTL included) -->
        <span
          ref="indicator"
          aria-hidden="true"
          class="pointer-events-none absolute opacity-0"
          :class="variant === 'pill'
            ? ['top-0 rounded-full bg-secondary-container', horizontal ? 'left-0 h-8' : 'start-0 w-full']
            : horizontal
              ? 'bottom-0 left-0 h-[3px] rounded-t-full bg-primary'
              : 'top-0 -start-px w-[3px] rounded-full bg-primary'"
        />
        <ul class="relative m-0 flex list-none p-0" :class="horizontal ? 'flex-row gap-2' : 'flex-col'">
          <li v-for="(item, index) in list" :key="item.id" class="flex">
            <a
              :ref="setLink(item.id)"
              v-state-layer
              v-focus-ring="{ inset: true }"
              :href="`#${item.id}`"
              :aria-current="current === item.id ? 'location' : undefined"
              :data-level="item.level ?? 1"
              class="relative flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap no-underline outline-none transition-colors"
              :class="linkClass(current === item.id)"
              :style="indent(item)"
              @click="go($event, item)"
            >
              <slot name="item" :item="item" :index="index" :active="current === item.id">
                <MIcon v-if="item.icon" :name="item.icon" :size="18" class="shrink-0" />
                <span :class="horizontal ? '' : 'min-w-0 truncate'">{{ item.label }}</span>
              </slot>
            </a>
          </li>
        </ul>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.m3-scroll-spy-row {
  scrollbar-width: none;
}
.m3-scroll-spy-row::-webkit-scrollbar {
  display: none;
}
</style>
