<script setup lang="ts">
/**
 * Cuts a text, or any content, to a number of lines (or a height) and offers Show more only when something is really
 * cut: it's measured, and again when the width, the content or the fonts change. The height animates. The toggle goes
 * below, or `inline` at the end of the last line. `ellipsis="middle"` is for file names and ids: one line cut in the
 * middle, its end (the extension) always in sight. The whole text stays in the page, so screen readers read it all,
 * and selecting and copying take it all. Not an M3 component.
 *
 * @slot default The content, instead of `text`
 * @slot toggle Your own toggle: `{ expanded, toggle }`. Placed where the built-in one goes, and only while it's needed
 * @event update:expanded It opened or closed — powers v-model:expanded
 * @event clamp Whether the text is really cut (or would be, while expanded): on mount if it is, then at each change
 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, useId, useSlots, watch } from 'vue'
import { shouldReduceMotion } from '../composables/motion'
import { splitMiddle } from '../composables/_middleEllipsis'
import { TOUCH_TARGET } from '../composables/_touchTarget'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /** The text (or use the default slot). Its line breaks are kept */
    text?: string
    /** Lines shown while closed */
    lines?: number
    /** Cut at this height instead of a number of lines: px, or any CSS length (`12rem`). For content that isn't just text */
    maxHeight?: number | string
    /** Whether all of it is shown (v-model:expanded) */
    expanded?: boolean
    /** `end`: "…" after the last line. `middle`: a single line cut in the middle (only with `text`) */
    ellipsis?: 'end' | 'middle'
    /** `ellipsis="middle"`: how many characters of the end are always shown. By default the extension and the 4 before it, or the last 6 */
    keepEnd?: number
    /** Where the toggle goes: `below` the text, `inline` at the end of its last line, or `none` (default with `ellipsis="middle"`) */
    toggle?: 'below' | 'inline' | 'none'
    /** The toggle's text while closed. Defaults to the app language's "Show more" */
    moreLabel?: string
    /** The toggle's text while open. Defaults to the app language's "Show less" */
    lessLabel?: string
    /** Offer to close it again once open */
    collapsible?: boolean
    /** Fade the cut end out instead of the "…". On by default with `maxHeight` */
    fade?: boolean
    /** The animation's length, in ms (0: none) */
    duration?: number
  }>(),
  { lines: 3, expanded: undefined, ellipsis: 'end', collapsible: true, fade: undefined, duration: 300 },
)

const emit = defineEmits<{ 'update:expanded': [expanded: boolean]; clamp: [clamped: boolean] }>()

defineSlots<{ default?(): unknown; toggle?(scope: { expanded: boolean; toggle: () => void }): unknown }>()
const slots = useSlots()
const locale = useLocale()
const contentId = useId()

const root = ref<HTMLElement | null>(null)
const box = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const toggleEl = ref<HTMLElement | null>(null)
const headEl = ref<HTMLElement | null>(null)
const tailEl = ref<HTMLElement | null>(null)

const open = ref(!!props.expanded)
/** The clamp is applied. Not simply `!open`: closing keeps the whole text on screen while the height shrinks */
const clamped = ref(!open.value)
/** The content is longer than the clamp lets through */
const cut = ref(false)

const isMiddle = computed(() => props.ellipsis === 'middle' && props.text !== undefined)
const placement = computed(() => props.toggle ?? (isMiddle.value ? 'none' : 'below'))
const lineCount = computed(() => Math.max(1, Math.floor(props.lines) || 1))
const height = computed(() => (props.maxHeight === undefined ? undefined : typeof props.maxHeight === 'number' ? `${props.maxHeight}px` : props.maxHeight))
const showToggle = computed(() => placement.value !== 'none' && cut.value && (!open.value || props.collapsible))
const fades = computed(() => (props.fade ?? height.value !== undefined) && !isMiddle.value)
const middle = computed(() => (isMiddle.value ? splitMiddle(props.text!, props.keepEnd) : ['', '']))

const CLAMPED = 'm3-text-clamp__box--clamped'
const boxClass = computed(() => ({
  [CLAMPED]: clamped.value,
  'm3-text-clamp__box--lines': height.value === undefined && !isMiddle.value,
  'm3-text-clamp__box--text': !isMiddle.value && !slots.default,
  'm3-text-clamp__box--middle': isMiddle.value,
  // Only what's really cut fades: a text that fits must not lose its last line
  'm3-text-clamp__box--fade': cut.value && fades.value && !(placement.value === 'inline' && showToggle.value),
  'm3-text-clamp__box--fade-line': cut.value && fades.value && height.value === undefined && lineCount.value === 1,
  'm3-text-clamp__box--inline': placement.value === 'inline' && showToggle.value,
}))
const boxStyle = computed(() => ({
  '--m3-clamp-lines': String(lineCount.value),
  ...(height.value === undefined ? {} : { '--m3-clamp-height': height.value }),
}))

// ── Measuring ─────────────────────────────────────────────────────────────────────────────────────────
/** Runs `read` with the clamp on, whatever the current state, without a paint in between */
function whileClamped<T>(read: () => T): T {
  const el = box.value!
  if (el.classList.contains(CLAMPED)) return read()
  el.classList.add(CLAMPED)
  const value = read()
  el.classList.remove(CLAMPED)
  return value
}

function measure() {
  const el = content.value
  if (!el || !box.value || animation) return
  let now: boolean
  if (isMiddle.value) {
    now = whileClamped(() => {
      // The end's width is what the start has to leave free (offsetWidth rounds: one more, or it could fall short)
      box.value!.style.setProperty('--m3-clamp-tail', `${(tailEl.value?.offsetWidth ?? 0) + 1}px`)
      const head = headEl.value
      return !!head && head.scrollWidth > head.clientWidth + 1
    })
  } else {
    now = whileClamped(() => el.scrollHeight > el.clientHeight + 1)
  }
  if (now !== cut.value) {
    cut.value = now
    emit('clamp', now)
  }
  measureToggle()
}
/** The inline toggle lies over the end of the last line: the text fades out just before it */
function measureToggle() {
  if (placement.value !== 'inline') return
  nextTick(() => {
    const w = toggleEl.value?.offsetWidth
    if (w && box.value) box.value.style.setProperty('--m3-clamp-toggle', `${w}px`)
  })
}

let resizes: ResizeObserver | undefined
let changes: MutationObserver | undefined
let lastWidth = -1
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    // Only the width rewraps the text; reacting to our own height changes would loop
    resizes = new ResizeObserver(([entry]) => {
      const w = entry!.contentRect.width
      if (w === lastWidth) return
      lastWidth = w
      measure()
    })
    resizes.observe(root.value!)
  }
  // Slot content that changes on its own (a component inside it that loads something)
  if (typeof MutationObserver !== 'undefined') {
    changes = new MutationObserver(measure)
    changes.observe(content.value!, { childList: true, characterData: true, subtree: true })
  }
  // The app's font arriving rewraps everything
  document.fonts?.addEventListener?.('loadingdone', measure)
})
onUpdated(measure)
onBeforeUnmount(() => {
  resizes?.disconnect()
  changes?.disconnect()
  document.fonts?.removeEventListener?.('loadingdone', measure)
  animation?.cancel()
})

// ── Opening and closing ───────────────────────────────────────────────────────────────────────────────
let animation: Animation | null = null

async function setOpen(on: boolean) {
  if (open.value === on) return
  const el = box.value
  // Mid-animation this is the height on screen: a change of mind continues from there
  const from = el?.offsetHeight ?? 0
  animation?.cancel()
  animation = null
  if (el) el.style.overflow = ''
  open.value = on
  if (!el || props.duration <= 0 || shouldReduceMotion() || typeof el.animate !== 'function') {
    clamped.value = !on
    if (!on) keepInView()
    return
  }
  clamped.value = false
  await nextTick()
  if (open.value !== on || !box.value) return
  const to = on ? el.offsetHeight : whileClamped(() => el.offsetHeight)
  const end = () => {
    animation = null
    el.style.overflow = ''
    clamped.value = !open.value
    if (!on) keepInView()
    nextTick(measure)
  }
  if (from === to) return end()
  el.style.overflow = 'hidden'
  const run = el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: props.duration, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
  animation = run
  // Runs before the frame the animation lets go is painted, so the full height never flashes
  run.finished.then(() => { if (animation === run) end() }, () => {})
}

/** Closing a long text from its end can leave the reader below it, looking at something else */
function keepInView() {
  nextTick(() => {
    const el = root.value
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView?.({ block: 'nearest' })
  })
}

watch(() => props.expanded, (on) => { if (on !== undefined) void setOpen(on) })

function toggle() {
  const on = !open.value
  // The toggle is about to go: its focus moves to the text it opened, not to the top of the page
  if (on && !props.collapsible && document.activeElement !== document.body) content.value?.focus({ preventScroll: true })
  void setOpen(on)
  emit('update:expanded', on)
}

/** Tab reached a link in the hidden part: show it, rather than let the browser scroll the cut box */
function onFocusIn(e: FocusEvent) {
  if (!clamped.value || !cut.value || !content.value || e.target === content.value) return
  const bottom = content.value.getBoundingClientRect().bottom
  if ((e.target as Element).getBoundingClientRect().bottom > bottom + 1) {
    content.value.scrollTop = 0
    toggle()
  }
}
// Selecting past the cut scrolls it too
function onScroll() {
  if (clamped.value && content.value) content.value.scrollTop = 0
}

defineExpose({
  /** Opens or closes it */
  toggle,
  /** Measures again, for a change it can't see (a style applied from outside) */
  update: measure,
  /** Whether the text is really cut (or would be, while expanded) */
  clamped: cut,
})
</script>

<template>
  <div ref="root" class="m3-text-clamp">
    <div ref="box" class="m3-text-clamp__box" :class="boxClass" :style="boxStyle">
      <!-- The direction comes from the text: a Latin file name reads left to right in an Arabic page too -->
      <div
        :id="contentId"
        ref="content"
        class="m3-text-clamp__content"
        :tabindex="collapsible ? undefined : -1"
        :dir="isMiddle ? 'auto' : undefined"
        :title="isMiddle && cut && !open ? text : undefined"
        @focusin="onFocusIn"
        @scroll="onScroll"
        @load.capture="measure"
      ><template v-if="isMiddle"><span ref="headEl" class="m3-text-clamp__head">{{ middle[0] }}</span><span ref="tailEl" class="m3-text-clamp__tail">{{ middle[1] }}</span></template><slot v-else>{{ text }}</slot></div>
      <span v-if="showToggle && placement === 'inline'" ref="toggleEl" class="m3-text-clamp__inline">
        <slot name="toggle" :expanded="open" :toggle="toggle">
          <button type="button" class="m3-text-clamp__toggle outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary" :class="TOUCH_TARGET" :aria-expanded="open" :aria-controls="contentId" @click="toggle">{{ open ? (lessLabel ?? locale.textClampLess) : (moreLabel ?? locale.textClampMore) }}</button>
        </slot>
      </span>
    </div>
    <div v-if="showToggle && placement === 'below'" class="m3-text-clamp__below">
      <slot name="toggle" :expanded="open" :toggle="toggle">
        <button type="button" class="m3-text-clamp__toggle text-label-large outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary" :class="TOUCH_TARGET" :aria-expanded="open" :aria-controls="contentId" @click="toggle">{{ open ? (lessLabel ?? locale.textClampLess) : (moreLabel ?? locale.textClampMore) }}</button>
      </slot>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-text-clamp {
    min-width: 0;
    max-width: 100%;
  }
}
.m3-text-clamp__box {
  position: relative;
}
.m3-text-clamp__content {
  outline: none;
  overflow-wrap: break-word;
}
.m3-text-clamp__box--text > .m3-text-clamp__content {
  white-space: pre-line;
}
.m3-text-clamp__box--clamped > .m3-text-clamp__content {
  overflow: hidden;
  max-height: var(--m3-clamp-height, none);
}
.m3-text-clamp__box--clamped.m3-text-clamp__box--lines > .m3-text-clamp__content {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--m3-clamp-lines);
}

/* Fades are masks, so they work over any background */
.m3-text-clamp__box--clamped.m3-text-clamp__box--fade > .m3-text-clamp__content {
  -webkit-mask-image: linear-gradient(#000 max(0%, 100% - 3em), transparent);
  mask-image: linear-gradient(#000 max(0%, 100% - 3em), transparent);
}
.m3-text-clamp__box--clamped.m3-text-clamp__box--fade-line > .m3-text-clamp__content {
  -webkit-mask-image: linear-gradient(calc(-90deg * var(--m3-dir, 1)), transparent, #000 4em);
  mask-image: linear-gradient(calc(-90deg * var(--m3-dir, 1)), transparent, #000 4em);
}

/* The inline toggle lies on the end of the last line, whose text fades out before it: a first mask layer covers the
   lines above, a second one the last line */
.m3-text-clamp__box--clamped.m3-text-clamp__box--inline > .m3-text-clamp__content {
  --m3-clamp-mask:
    linear-gradient(#000 0 0) top / 100% calc(100% - 1lh) no-repeat,
    linear-gradient(calc(-90deg * var(--m3-dir, 1)), transparent var(--m3-clamp-toggle, 6em), #000 calc(var(--m3-clamp-toggle, 6em) + 2.5em)) bottom / 100% 1lh no-repeat;
  -webkit-mask: var(--m3-clamp-mask);
  mask: var(--m3-clamp-mask);
}
.m3-text-clamp__box--clamped > .m3-text-clamp__inline {
  position: absolute;
  bottom: 0;
  inset-inline-end: 0;
}
.m3-text-clamp__box--inline:not(.m3-text-clamp__box--clamped) > .m3-text-clamp__content {
  display: inline;
}
.m3-text-clamp__box--inline:not(.m3-text-clamp__box--clamped) > .m3-text-clamp__inline {
  margin-inline-start: 0.5em;
}

.m3-text-clamp__box--middle > .m3-text-clamp__content {
  /* Its own direction, but on the side the page aligns text to */
  text-align: -webkit-match-parent;
  text-align: match-parent;
}
/* Two inline boxes, not flex items: copying across flex items would put a line break in the middle of the name */
.m3-text-clamp__box--middle.m3-text-clamp__box--clamped > .m3-text-clamp__content {
  white-space: pre;
}
.m3-text-clamp__box--middle:not(.m3-text-clamp__box--clamped) > .m3-text-clamp__content {
  overflow-wrap: anywhere;
}
.m3-text-clamp__box--middle.m3-text-clamp__box--clamped .m3-text-clamp__head {
  display: inline-block;
  overflow: hidden;
  max-width: calc(100% - var(--m3-clamp-tail, 5em));
  text-overflow: ellipsis;
  vertical-align: bottom;
}
.m3-text-clamp__box--middle.m3-text-clamp__box--clamped .m3-text-clamp__tail {
  display: inline-block;
  overflow: hidden;
  max-width: 100%;
  vertical-align: bottom;
}

.m3-text-clamp__below {
  margin-top: 4px;
}
.m3-text-clamp__toggle {
  position: relative;
  border-radius: 2px;
  color: var(--color-primary);
  cursor: pointer;
}
.m3-text-clamp__inline .m3-text-clamp__toggle {
  font: inherit;
  font-weight: 500;
}
.m3-text-clamp__toggle:hover {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
@media print {
  .m3-text-clamp__below,
  .m3-text-clamp__inline {
    display: none;
  }
}
</style>
