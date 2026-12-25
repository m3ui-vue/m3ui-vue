<script lang="ts">
import type { MascotMood } from './MMascot.vue'
import type { TourRoute } from '../composables/_tourRouter'

export type { TourRoute }
/**
 * An element of the page: a CSS selector, `'@name'` for the one marked with `v-tour-step="'name'"` (or
 * `data-tour="name"`), or a function returning it. Of several matches, the first one laid out
 */
export type TourTarget = string | (() => Element | null | undefined)

/** What a step's functions get */
export interface TourContext {
  step: TourStep
  /** The step's index in `steps` */
  index: number
  /** Where the tour is heading */
  direction: 'forward' | 'back' | 'jump'
  /** What was picked in the steps with `choices`, by step id (or index) */
  answers: Record<string, unknown>
}

/**
 * What the user does to complete a step: a click on the target, typing in it (`'input'`: once they pause), another DOM
 * event, one on another element (`target`) or that passes a `filter`, or a condition (reactive, also checked a few
 * times a second)
 */
export type TourAdvance =
  | 'click'
  | 'input'
  | 'change'
  | 'submit'
  | { event: string; target?: TourTarget; filter?: (e: Event) => boolean }
  | ((ctx: TourContext) => boolean)

/** One of the answers a step offers in place of its Next button */
export interface TourChoice {
  label: string
  icon?: string
  /** Kept in `answers` (default the label) */
  value?: unknown
  /** The step it leads to: its id or index, `null` ends the tour. Default the following one */
  next?: string | number | null
}

export interface TourStep {
  /** A name for it, to go to it (`next`, `goTo`) and to key its answer */
  id?: string
  /**
   * The element to highlight and point at (see `TourTarget`). With several, the card points at the first one and all
   * are lit. None, or none found: the card sits in the viewport, on its `placement` side (centered without one)
   */
  target?: TourTarget | TourTarget[]
  title: string
  content?: string
  /** The card's side of the target; another one is used when it doesn't fit. `start`/`end` follow the reading direction */
  placement?: 'top' | 'bottom' | 'left' | 'right' | 'start' | 'end'

  /**
   * The page the step is on: the tour goes there first and waits for the target. A vue-router location, or anything
   * `navigate` takes; a function for one only known on the way (the order just created)
   */
  route?: TourRoute | ((ctx: TourContext) => TourRoute)
  /** Runs before the step shows, once on its page: open a drawer, switch a tab, load data. Awaited */
  beforeEnter?: (ctx: TourContext) => unknown
  /** Runs when the step is left, also by closing the tour. Awaited */
  afterLeave?: (ctx: TourContext) => unknown
  /** How long to wait for the target, in ms. Default the tour's `targetTimeout` after a `route` or `beforeEnter`, else 0 */
  timeout?: number
  /** The target didn't appear: show the step without it, pass over it, or end the tour. Default the tour's `missingTarget` */
  onMissing?: 'center' | 'skip' | 'stop'

  /** Leaves the step out (also of the count) while it returns false */
  when?: (ctx: TourContext) => boolean
  /** The step that follows: its id or index, `null` to end there, or a function deciding it. Default the next in the list */
  next?: string | number | null | ((ctx: TourContext) => string | number | null | undefined)
  /** Answers offered in place of the Next button, each leading where it says */
  choices?: TourChoice[]
  /** Moves on when the user does it, instead of with a Next button */
  advanceOn?: TourAdvance
  /**
   * With `advanceOn`: the user can't skip the step, as there's no "Skip step" button. The tour can still be closed or
   * go back, and your own `next()` and `goTo()` work. Coming back to it, only a condition (a function) can tell it's
   * already met and offer Next; an event has to happen again
   */
  required?: boolean
  /** More help, shown only when the step has been up for a while (`hintAfter`) */
  hint?: string

  /** An image over the text */
  image?: string
  /** The image's or video's alternative text */
  imageAlt?: string
  /** A muted, looping video over the text */
  video?: string
  /** The mascot's mood in this step (with `mascot`) */
  mood?: MascotMood
  /** Space between the target and the edge of the highlight, in px (default 4) */
  padding?: number
  /** The highlight's shape: the target's own corners (`auto`), or */
  shape?: 'auto' | 'rect' | 'pill' | 'circle'
  /** The target is only shown: clicks on it do nothing */
  blockTarget?: boolean
}

/** Why a tour was left before its end */
export type TourSkipReason = 'close' | 'scrim' | 'escape' | 'route' | 'missing' | 'api'
</script>

<script setup lang="ts">
/**
 * A guided walkthrough of the page, or of several pages: each step lights an element through a hole in the scrim and
 * explains it in a card beside it (docked to the screen's edge on phones); both glide from step to step. A step can go
 * to another route, wait for its target, run code first, offer choices that branch the tour, or be left out.
 *
 * `mode="tutorial"` teaches by doing instead: the page stays usable (as with `interactive`: no scrim, a pulsing ring),
 * steps with `advanceOn` move on when the user has done what they ask and those already done are passed over, a `hint`
 * comes up only for who gets stuck, and the card can be minimized. `v-model:step` lets the page drive the steps itself.
 *
 * To start tours from anywhere, remember them and have them survive page changes, use `useTour()` with `MTourHost`.
 *
 * @slot content Replaces a step's title and text. Scope: `{ step, index }`
 * @slot media Replaces a step's image or video. Scope: `{ step, index }`
 * @slot indicator Replaces the "2 / 5" over the step. Scope: `{ index, count }`
 * @slot progress Replaces the progress dots. Scope: `{ index, count }`
 * @slot actions Replaces the buttons. Scope: `{ step, index, isFirst, isLast, busy, done, waits, next, prev, close, choose }`;
 *   `waits`: the step has an `advanceOn` the user hasn't met yet, so there's no Next to offer
 * @slot paused Replaces the pill shown while paused. Scope: `{ step, index, count, resume, close }`
 * @event update:modelValue Emitted when the tour opens or closes (the X button, the scrim, Escape, a back button
 *   through `dismissTopSurface`, or finishing) — powers v-model
 * @event update:step Emitted when the current step changes (v-model:step)
 * @event update:paused Emitted when the tour is paused or resumed (v-model:paused)
 * @event finish Emitted when the user completes the last step (clicks the finish button)
 * @event skip Left before the end, with the step it was on and how. Payload: `{ step, index, reason }`
 * @event later "Not now" was clicked (with `snoozable`)
 * @event choose One of a step's `choices` was picked. Payload: `{ step, index, choice }`
 * @event missing A step's target didn't appear in time. Payload: `{ step, index }`
 */
import MPortal from './_MPortal.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import MButton from './MButton.vue'
import MIcon from './MIcon.vue'
import MMascot from './MMascot.vue'
import { useLocale } from '../composables/useLocale'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useFocusTrap } from '../composables/_useFocusTrap'
import { useModalLayer } from '../composables/_useModalLayer'
import { safeBounds } from '../composables/_popupPosition'
import { isRtl, logicalKey } from '../composables/_rtl'
import { sampleAt, sampleSpring, samplesDuration } from '../composables/_springAnimation'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'
import { announce } from '../composables/useAnnounce'
import { devWarn } from '../composables/_devWarn'
import { useTourRouter } from '../composables/_tourRouter'
import { visibleBounds, visibleHeight } from '../composables/_clipping'
import { clipBox, inView, pickSide, placeAlone, placeBeside, placeDocked, scrimClip, type Box, type Bounds, type TourSide } from '../composables/_tourLayout'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  /** Show/hide the tour (v-model) */
  modelValue: boolean
  /** Ordered list of steps; see `TourStep` */
  steps: TourStep[]
  /**
   * `tour` shows the app around, a step at a time over a scrim. `tutorial` has the user do things: it implies
   * `interactive`, scrolls to targets out of view, and its card can be minimized
   */
  mode?: 'tour' | 'tutorial'
  /** Label for the Previous button (defaults to the locale string, 'Previous') */
  prevLabel?: string
  /** Label for the Next button (defaults to the locale string, 'Next') */
  nextLabel?: string
  /** Label for the final step's button (defaults to the locale string, 'Finish') */
  finishLabel?: string
  /** The current step's index (v-model:step); without it the tour keeps its own */
  step?: number
  /** Put away, leaving a small pill to resume from (v-model:paused); without it the tour keeps its own */
  paused?: boolean
  /**
   * Leaves the page usable while the tour is open: no scrim, a ring drawn over the target, no scrolling to it (except
   * in a tutorial)
   */
  interactive?: boolean
  /** Goes to a step's `route`, resolving once there. Default the app's vue-router */
  navigate?: (route: TourRoute) => unknown
  /**
   * The user goes to another page in the middle of a step that belongs to this one: `pause` (a pill offers to resume;
   * coming back does too), `follow` (go to the step of the new page, or pause without one), `close`, or `stay`
   */
  onRouteLeave?: 'pause' | 'follow' | 'close' | 'stay'
  /** How long to wait for a target after a `route` or `beforeEnter`, in ms */
  targetTimeout?: number
  /** A target that doesn't appear: show the step without it, pass over it, or end the tour */
  missingTarget?: 'center' | 'skip' | 'stop'
  /** When a step's `hint` shows, in ms */
  hintAfter?: number
  /** Clicking the scrim closes the tour */
  dismissOnScrim?: boolean
  /** The first step offers "Not now" (the `later` event), for a tour the user didn't ask for */
  snoozable?: boolean
  /** On windows narrower than 600px: the card across the bottom (or top) of the screen, or beside the target as elsewhere */
  compactLayout?: 'docked' | 'anchored'
  /** A character (`MMascot`) beside the text that looks at the target and reacts; `color` is its color role */
  mascot?: boolean | { color?: 'primary' | 'secondary' | 'tertiary'; size?: number }
  /** Answers to start from, by step id */
  answers?: Record<string, unknown>
}>(), {
  mode: 'tour',
  paused: undefined,
  onRouteLeave: 'pause',
  targetTimeout: 5000,
  missingTarget: 'center',
  hintAfter: 8000,
  dismissOnScrim: true,
  compactLayout: 'docked',
})

const emit = defineEmits<{
  'update:modelValue': [boolean]
  'update:step': [number]
  'update:paused': [boolean]
  finish: []
  skip: [{ step: TourStep; index: number; reason: TourSkipReason }]
  later: []
  choose: [{ step: TourStep; index: number; choice: TourChoice }]
  missing: [{ step: TourStep; index: number }]
}>()

const locale = useLocale()
const router = useTourRouter()
const contentId = useId()

type Direction = TourContext['direction']

// ── State ───────────────────────────────────────────────────────────────────────────────────────
const live = computed(() => props.interactive || props.mode === 'tutorial')
const ownStep = ref(0)
const currentStep = computed({
  get: () => props.step ?? ownStep.value,
  set: (v: number) => {
    ownStep.value = v
    emit('update:step', v)
  },
})
const ownPaused = ref(false)
const isPaused = computed({
  get: () => props.paused ?? ownPaused.value,
  set: (v: boolean) => {
    ownPaused.value = v
    emit('update:paused', v)
  },
})
const answers = reactive<Record<string, unknown>>({ ...props.answers })
/** The step on screen: behind `currentStep` while the next one gets ready (its page, its target) */
const shown = ref(-1)
/** Getting a step ready */
const busy = ref(false)
/** ...for long enough to say so */
const slow = ref(false)
/** The step's `advanceOn` just happened: a tick for a moment, then on */
const done = ref(false)
/** Its `advanceOn` was already met when it came up (going back to it): it gets a Next button */
const metBefore = ref(false)
const hinting = ref(false)
const talking = ref(false)
const docked = ref(false)
const look = ref<[number, number]>([0, 0])

const step = computed(() => props.steps[shown.value])
const cardOpen = computed(() => props.modelValue && !!step.value && !isPaused.value)
/** The steps gone through, for Previous: with branches it isn't just the one before */
const trail = ref<number[]>([])
/** Bumped on every move, so `when` is asked again even if it isn't reactive */
const moves = ref(0)

let direction: Direction = 'forward'
const contextOf = (index: number): TourContext => ({ step: props.steps[index]!, index, direction, answers })
const isShown = (i: number) => {
  const w = props.steps[i]?.when
  return !w || w(contextOf(i)) !== false
}
const visible = computed(() => {
  void moves.value
  return props.steps.map((_, i) => i).filter((i) => i === shown.value || isShown(i))
})
const branches = computed(() => props.steps.some((s) => s.next !== undefined || s.choices?.some((c) => c.next !== undefined)))
const count = computed(() => visible.value.length)
const position = computed(() => (branches.value ? trail.value.length : Math.max(0, visible.value.indexOf(shown.value))))

const isFirst = computed(() => !trail.value.length && !visible.value.some((i) => i < shown.value))
const isLast = computed(() => {
  const n = step.value?.next
  if (n === null) return true
  return n === undefined && !visible.value.some((i) => i > shown.value)
})
/** Waits for the user to do something: no Next button, no focus trap (they have to reach the target) */
const waits = computed(() => step.value?.advanceOn !== undefined && !metBefore.value)
/** ...and there's no skipping it */
const held = computed(() => waits.value && !!step.value?.required)
const hasFooter = computed(() => !isFirst.value || props.snoozable || (!step.value?.choices && (!held.value || slow.value)))
const trapped = computed(() => cardOpen.value && !live.value && !waits.value)

// ── Moving ──────────────────────────────────────────────────────────────────────────────────────
function indexOf(ref: string | number): number {
  const i = typeof ref === 'number' ? ref : props.steps.findIndex((s) => s.id === ref)
  if (!props.steps[i]) devWarn('MTour', `there's no step ${JSON.stringify(ref)}`)
  return props.steps[i] ? i : -1
}
const following = (i: number) => {
  for (let j = i + 1; j < props.steps.length; j++) if (isShown(j)) return j
  return null
}
const preceding = (i: number) => {
  for (let j = i - 1; j >= 0; j--) if (isShown(j)) return j
  return null
}
/** The step after `i`, or null at the end */
function after(i: number, to?: string | number | null): number | null {
  const n = props.steps[i]?.next
  const want = to !== undefined ? to : typeof n === 'function' ? n(contextOf(i)) : n
  if (want === null) return null
  const j = want === undefined ? -1 : indexOf(want)
  return j < 0 ? following(i) : isShown(j) ? j : following(j)
}

/** The next change of step leaves no trace in the trail: the step it leaves was never seen */
let untracked = false
let heading: Direction | null = null
function move(to: number | null, dir: Direction) {
  moves.value++
  if (to === null) return finish()
  if (to === currentStep.value) return enter(to, dir)
  heading = dir
  currentStep.value = to
}
function goNext(to?: string | number | null) {
  if (busy.value || done.value) return
  move(after(currentStep.value, to), 'forward')
}
function goPrev() {
  if (busy.value || done.value) return
  const to = trail.value[trail.value.length - 1] ?? preceding(currentStep.value)
  if (to !== null) move(to, 'back')
}
function goTo(ref: string | number) {
  const i = indexOf(ref)
  if (i >= 0) move(i, 'jump')
}
function choose(choice: TourChoice) {
  const i = shown.value
  const st = step.value
  if (!st || busy.value) return
  answers[st.id ?? String(i)] = choice.value ?? choice.label
  emit('choose', { step: st, index: i, choice })
  goNext(choice.next)
}
function finish() {
  emit('update:modelValue', false)
  emit('finish')
}
function leave(reason: TourSkipReason = 'close') {
  const index = currentStep.value
  emit('update:modelValue', false)
  if (props.steps[index]) emit('skip', { step: props.steps[index]!, index, reason })
}
function later() {
  emit('update:modelValue', false)
  emit('later')
}

/** Going back to a step, by Previous or a jump, forgets what came after it: Previous there leads to what was before */
function retrace(to: number, from: number, dir: Direction) {
  const t = trail.value
  const at = dir === 'forward' ? (t[t.length - 1] === to ? t.length - 1 : -1) : t.lastIndexOf(to)
  if (at >= 0) trail.value = t.slice(0, at)
  else if (dir === 'jump' && to < from) {
    // Not gone through (passed over as already done, or before a reload): what's kept is what comes before it
    const later = t.findIndex((i) => i > to)
    if (later >= 0) trail.value = t.slice(0, later)
  } else if (dir !== 'back' && !untracked) t.push(from)
}
watch(currentStep, (to, from) => {
  if (!props.modelValue) return
  const dir = heading ?? (to < from ? 'back' : 'forward')
  heading = null
  retrace(to, from, dir)
  untracked = false
  moves.value++
  if (!isPaused.value) enter(to, dir)
})

// ── Getting a step ready ────────────────────────────────────────────────────────────────────────
/** A newer move makes the one getting ready stale */
let run = 0
let slowTimer: ReturnType<typeof setTimeout> | undefined
/** Where each step was shown, to go back there */
const places = new Map<number, string>()

const laidOut = (el: Element | null | undefined) => !!el && el.isConnected && el.getClientRects().length > 0
function find(t: TourTarget): Element | null {
  if (typeof t === 'function') {
    const el = t()
    return laidOut(el) ? el! : null
  }
  const selector = t.startsWith('@') ? `[data-tour="${t.slice(1).replace(/["\\]/g, '\\$&')}"]` : t
  // Not laid out (display: none, or a closed panel's leftover): as if it weren't there
  return Array.from(document.querySelectorAll(selector)).find(laidOut) ?? null
}
const targetsOf = (st: TourStep | undefined): TourTarget[] =>
  !st?.target ? [] : Array.isArray(st.target) ? st.target : [st.target]
const mainOf = (st: TourStep | undefined) => {
  const t = targetsOf(st)[0]
  return t === undefined ? null : find(t)
}

async function hook(fn: ((ctx: TourContext) => unknown) | undefined, index: number) {
  if (!fn) return
  // A hook that fails doesn't leave the user stuck in the tour
  try { await fn(contextOf(index)) } catch (e) { console.error('[m3ui] MTour: a step hook failed', e) }
}

/** The page to go to for a step, if it isn't this one */
function destination(index: number, dir: Direction | 'resume'): TourRoute | undefined {
  const own = (i: number) => {
    const r = props.steps[i]?.route
    return typeof r === 'function' ? r(contextOf(i)) : r
  }
  let to = own(index)
  if (to === undefined && (dir === 'back' || dir === 'resume')) {
    to = places.get(index)
    // Resumed in a new visit: the page of the step before it
    for (let i = index - 1; to === undefined && dir === 'resume' && i >= 0; i--) to = own(i)
  }
  return to === undefined || router.at(to) ? undefined : to
}
async function navigate(to: TourRoute) {
  try {
    if (props.navigate) await props.navigate(to)
    else if (!(await router.push(to))) devWarn('MTour', 'a step has a `route`, but the app has no vue-router: pass `navigate`')
  } catch (e) {
    console.error('[m3ui] MTour: could not go to the step\'s route', e)
  }
  await nextTick()
}

const met = (index: number) => {
  const a = props.steps[index]?.advanceOn
  return typeof a === 'function' && !!a(contextOf(index))
}
/** Passes over a step without showing it */
function pass(index: number, dir: Direction) {
  untracked = true
  const back = dir === 'back' ? preceding(index) : null
  const to = back ?? after(index)
  if (to === null && shown.value < 0 && !met(index)) return leave('missing')
  move(to, back === null ? 'forward' : 'back')
}

function enter(index: number, dir: Direction | 'resume') {
  const st = props.steps[index]
  const token = ++run
  noteFocus()
  direction = dir === 'resume' ? 'jump' : dir
  disarm()
  clearTimeout(slowTimer)
  busy.value = slow.value = done.value = false
  if (!st) return
  if (dir === 'forward' && met(index)) return pass(index, dir)

  const leaving = shown.value !== index ? props.steps[shown.value] : undefined
  const leavingIndex = shown.value
  const to = destination(index, dir)
  const timeout = st.timeout ?? (st.route || st.beforeEnter || to !== undefined ? props.targetTimeout : 0)
  const ready = () => !st.target || !!mainOf(st)
  if (!leaving?.afterLeave && !st.beforeEnter && to === undefined && (ready() || !timeout)) return arrive(index, dir)

  busy.value = true
  slowTimer = setTimeout(() => { slow.value = true }, 300)
  void (async () => {
    const stale = () => token !== run
    await hook(leaving?.afterLeave, leavingIndex)
    if (stale()) return
    if (to !== undefined) await navigate(to)
    if (stale()) return
    await hook(st.beforeEnter, index)
    await nextTick()
    const until = performance.now() + timeout
    while (!stale() && !ready() && performance.now() < until) await new Promise((r) => setTimeout(r, 50))
    if (stale()) return
    clearTimeout(slowTimer)
    busy.value = slow.value = false
    arrive(index, dir)
  })()
}

function arrive(index: number, dir: Direction | 'resume') {
  const st = props.steps[index]!
  if (st.target && !mainOf(st)) {
    const policy = st.onMissing ?? props.missingTarget
    emit('missing', { step: st, index })
    if (policy === 'stop') return leave('missing')
    if (policy === 'skip') return pass(index, dir === 'resume' ? 'forward' : dir)
  }
  const first = shown.value < 0
  if (!onTop.value) onTop.value = true
  else if (shown.value !== index) raise()
  shown.value = index
  places.set(index, router.fullPath())
  path = router.path()
  strayed = false
  main = null
  hinting.value = false
  arm(st, index)
  if (props.mascot) {
    talking.value = true
    talkTimer = setTimeout(() => { talking.value = false }, 1200)
  }
  void nextTick(() => {
    if (shown.value !== index || !cardOpen.value) return
    // On opening, a card that takes the focus is read by that
    if (!refocus() && (!first || !trapped.value)) announce([st.title, st.content].filter(Boolean).join('. '))
    begin()
  })
}

// ── Completing a step ───────────────────────────────────────────────────────────────────────────
let stops: (() => void)[] = []
let hintTimer: ReturnType<typeof setTimeout> | undefined
let doneTimer: ReturnType<typeof setTimeout> | undefined
let talkTimer: ReturnType<typeof setTimeout> | undefined

function disarm() {
  stops.splice(0).forEach((stop) => stop())
  clearTimeout(hintTimer)
  clearTimeout(doneTimer)
  clearTimeout(talkTimer)
  talking.value = false
}
function complete() {
  if (done.value || busy.value) return
  disarm()
  done.value = true
  doneTimer = setTimeout(() => {
    done.value = false
    goNext()
  }, 500)
}
function arm(st: TourStep, index: number) {
  metBefore.value = met(index)
  if (st.hint) hintTimer = setTimeout(() => { hinting.value = true }, props.hintAfter)
  const a = st.advanceOn
  if (!a) return
  if (typeof a === 'function') {
    // Met before it came up: it has to stop being so first
    let armed = !metBefore.value
    const check = (now: boolean) => {
      if (!now) {
        armed = true
        // Undone while its Next was offered: it can't be passed without doing it again
        if (st.required && metBefore.value) {
          noteFocus()
          metBefore.value = false
          void nextTick(refocus)
        }
      } else if (armed) complete()
    }
    const poll = setInterval(() => check(met(index)), 300)
    stops.push(() => clearInterval(poll), watch(() => met(index), check))
    return
  }
  const on = typeof a === 'string' ? { event: a } : a
  const targets = 'target' in on && on.target ? [on.target] : targetsOf(st)
  const hit = (e: Event) =>
    e.target instanceof Node && targets.some((t) => find(t)?.contains(e.target as Node)) && (!('filter' in on) || !on.filter || on.filter(e))
  const listen = (type: string, fn: (e: Event) => void) => {
    // Capture: the page may stop it, or take the target away while handling it
    document.addEventListener(type, fn, true)
    stops.push(() => document.removeEventListener(type, fn, true))
  }
  if (a === 'input') {
    let pause: ReturnType<typeof setTimeout> | undefined
    const filled = (e: Event) => !!(e.target as HTMLInputElement).value?.trim() || (e.target as HTMLElement).isContentEditable
    listen('input', (e) => {
      if (!hit(e)) return
      clearTimeout(pause)
      if (filled(e)) pause = setTimeout(complete, 900)
    })
    listen('change', (e) => hit(e) && filled(e) && complete())
    stops.push(() => clearTimeout(pause))
  } else listen(on.event, (e) => hit(e) && complete())
}

// ── The user goes elsewhere ─────────────────────────────────────────────────────────────────────
/** The page's path when the step came up */
let path = ''
/** On another page, with a step that doesn't say where it belongs: it does until its target is gone */
let strayed = false
let pausedByRoute = false

watch(() => router.path(), (now) => {
  if (!props.modelValue) return
  if (isPaused.value) {
    if (pausedByRoute && now === path) resume()
    return
  }
  if (busy.value || done.value || shown.value < 0) return
  strayed = now !== path
  if (strayed && step.value?.route !== undefined) strayAway()
}, { flush: 'post' })

function strayAway() {
  strayed = false
  if (props.onRouteLeave === 'stay') return
  if (props.onRouteLeave === 'close') return leave('route')
  if (props.onRouteLeave === 'follow') {
    const here = visible.value.filter((i) => {
      const r = props.steps[i]!.route
      return i !== shown.value && r !== undefined && router.at(typeof r === 'function' ? r(contextOf(i)) : r)
    })
    const to = here.find((i) => i > shown.value) ?? here[0]
    if (to !== undefined) return move(to, 'jump')
  }
  pausedByRoute = true
  isPaused.value = true
}
function pause() {
  if (props.modelValue) isPaused.value = true
}
function resume() {
  isPaused.value = false
}

// ── Drawing ─────────────────────────────────────────────────────────────────────────────────────
const cardEl = ref<HTMLElement | null>(null)
const scrimEl = ref<HTMLElement | null>(null)
const ringEl = ref<HTMLElement | null>(null)
const arrowEl = ref<HTMLElement | null>(null)

/** An offset that springs to zero: what's drawn is the real place plus it, so it follows a target that moves
 *  (a scroll, a panned canvas) without lag, and still glides from one step to the next */
function glide() {
  let from: number[] = []
  let samples = [0]
  let start = 0
  return {
    begin(offset: number[]) {
      from = offset
      start = performance.now()
      samples = shouldReduceMotion() ? [0] : sampleSpring(1, 0, 0, DEFAULT_SPATIAL, 0.002)
    },
    at: (i: number) => (from[i] ?? 0) * sampleAt(samples, performance.now() - start),
    /** Still on its way from somewhere else */
    moving: () => from.some((v) => v !== 0) && performance.now() - start < samplesDuration(samples),
  }
}
const holeGlide = glide()
const cardGlide = glide()
let raf = 0
let main: Element | null = null
let corners = 0
let lastHole: Box | null = null
let lastCard: { x: number; y: number } | null = null
let lastSide = ''

function radiusOf(el: Element, box: Box, st: TourStep, pad: number) {
  if (st.shape === 'pill' || st.shape === 'circle') return Math.min(box.width, box.height) / 2
  if (st.shape === 'rect') return 8
  const css = getComputedStyle(el).borderTopLeftRadius || ''
  const r = parseFloat(css) || 0
  return Math.max(8, (css.includes('%') ? (r / 100) * Math.min(box.width, box.height) : r) + pad)
}
function boxOf(el: Element, st: TourStep): Box {
  const pad = st.padding ?? 4
  const r = el.getBoundingClientRect()
  let box = { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 }
  if (st.shape === 'circle') {
    const d = Math.max(box.width, box.height)
    box = { left: box.left + (box.width - d) / 2, top: box.top + (box.height - d) / 2, width: d, height: d }
  }
  return box
}
/** The target's box, cut to the part its scroll containers and the window leave in sight, and whether any is */
function shownBox(el: Element, st: TourStep): { box: Box; seen: boolean } {
  const area = visibleBounds(el, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight })
  const r = el.getBoundingClientRect()
  const box = clipBox(boxOf(el, st), area)
  const seen = r.left < area.right && r.right > area.left && r.top < area.bottom && r.bottom > area.top
  return { box, seen: seen && box.width > 0 && box.height > 0 }
}
/** Where the card can be: clear of the system bars, and of the on-screen keyboard */
function bounds(): Bounds {
  const b = { ...safeBounds() }
  const vv = window.visualViewport
  if (vv && vv.height > 0 && Math.abs(vv.scale - 1) < 0.01) b.bottom = Math.min(b.bottom, vv.offsetTop + vv.height)
  return b
}
function scrollToTarget(el: Element) {
  if (props.interactive && props.mode !== 'tutorial') return
  const b = bounds()
  if (inView(el, b)) return
  // Taller than what shows it: centered, its start would be out of sight
  const block = el.getBoundingClientRect().height > visibleHeight(el, b) ? 'start' : 'center'
  el.scrollIntoView({ behavior: shouldReduceMotion() ? 'auto' : 'smooth', block, inline: 'nearest' })
}

function draw() {
  const st = step.value
  const card = cardEl.value
  if (!st || !cardOpen.value) return
  /** The step is over, or the next one is on its way: a target gone by now doesn't move the card */
  const holding = busy.value || done.value
  const targets = targetsOf(st)
  if (!laidOut(main) || typeof targets[0] === 'function') {
    const found = mainOf(st)
    if (!found && strayed && !holding) return strayAway()
    if (found && found !== main) {
      scrollToTarget(found)
      main = found
      corners = radiusOf(found, boxOf(found, st), st, st.padding ?? 4)
      const { box, seen } = shownBox(found, st)
      holeGlide.begin(
        lastHole
          ? [lastHole.left - box.left, lastHole.top - box.top, lastHole.width - box.width, lastHole.height - box.height]
          : seen ? [-16, -16, 32, 32] : [0, 0, 0, 0],
      )
      lastSide = ''
    } else if (!found) main = null
  }

  // The hole and the ring
  // Scrolled out of sight, there's none: `box` is then flat, on the edge the target went out through, and the card
  // stays there. On the way from another step it still glides to that edge, where the target is coming in from
  const target = main ? shownBox(main, st) : null
  const box = target?.box ?? null
  let hole: Box | null = box && (target!.seen || (lastHole && holeGlide.moving())) ? {
    left: box.left + holeGlide.at(0),
    top: box.top + holeGlide.at(1),
    width: Math.max(0, box.width + holeGlide.at(2)),
    height: Math.max(0, box.height + holeGlide.at(3)),
  } : null
  if (hole && (hole.width < 1 || hole.height < 1)) hole = null
  lastHole = hole
  if (scrimEl.value) {
    const holes = hole ? [{ box: hole, radius: corners }] : []
    for (const t of targets.slice(1)) {
      const el = find(t)
      if (!el) continue
      const { box: other, seen } = shownBox(el, st)
      if (seen) holes.push({ box: other, radius: radiusOf(el, boxOf(el, st), st, st.padding ?? 4) })
    }
    scrimEl.value.style.clipPath = scrimClip(holes, window.innerWidth, window.innerHeight)
  }
  if (ringEl.value) {
    const s = ringEl.value.style
    s.display = hole ? '' : 'none'
    if (hole) {
      s.left = `${hole.left}px`
      s.top = `${hole.top}px`
      s.width = `${hole.width}px`
      s.height = `${hole.height}px`
      // As in the scrim's hole: at most a pill, whatever is left of the target
      s.borderRadius = `${Math.min(corners, hole.width / 2, hole.height / 2)}px`
    }
  }

  // The card
  if (!card || (holding && !box && lastCard)) return
  const b = bounds()
  const compact = props.compactLayout === 'docked' && window.innerWidth < 600
  if (docked.value !== compact) docked.value = compact
  const width = Math.min(compact ? 560 : 320, b.right - b.left - 16)
  card.style.width = `${width}px`
  const size = { width, height: card.offsetHeight || 220 }
  const rtl = isRtl(card)
  const p = st.placement
  const preferred: TourSide | undefined = p === 'start' ? (rtl ? 'right' : 'left') : p === 'end' ? (rtl ? 'left' : 'right') : p
  let at: { x: number; y: number }
  let side = 'alone'
  let arrow: number | null = null
  if (compact) {
    at = placeDocked(size, b, box)
    side = at.y > b.top + 8 ? 'docked-bottom' : 'docked-top'
  } else if (box) {
    side = pickSide(box, size, b, preferred ?? 'bottom')
    const placed = placeBeside(box, size, b, side as TourSide)
    at = placed
    // Nothing to point at while the target is out of sight
    arrow = target!.seen ? placed.arrow : null
  } else at = placeAlone(size, b, preferred)

  if (side !== lastSide) {
    cardGlide.begin(lastCard ? [lastCard.x - at.x, lastCard.y - at.y] : [0, 0])
    lastSide = side
  }
  lastCard = { x: at.x + cardGlide.at(0), y: at.y + cardGlide.at(1) }
  card.style.transform = `translate(${lastCard.x}px, ${lastCard.y}px)`

  if (arrowEl.value) {
    const s = arrowEl.value.style
    s.display = arrow === null ? 'none' : ''
    if (arrow !== null) {
      const vertical = side === 'top' || side === 'bottom'
      s.left = vertical ? `${arrow - 6}px` : side === 'right' ? '-6px' : `${width - 6}px`
      s.top = vertical ? (side === 'bottom' ? '-6px' : `${size.height - 6}px`) : `${arrow - 6}px`
    }
  }
  if (props.mascot && box) {
    const dx = box.left + box.width / 2 - (at.x + 44)
    const dy = box.top + box.height / 2 - (at.y + 60)
    const d = Math.hypot(dx, dy) || 1
    const to: [number, number] = [Math.round((dx / d) * 4) / 4, Math.round((dy / d) * 4) / 4]
    if (to[0] !== look.value[0] || to[1] !== look.value[1]) look.value = to
  }
}
function frame() {
  draw()
  if (cardOpen.value) raf = requestAnimationFrame(frame)
}
function begin() {
  cancelAnimationFrame(raf)
  frame()
}
function end() {
  cancelAnimationFrame(raf)
  main = lastHole = lastCard = null
  lastSide = ''
}

// ── Opening and closing ─────────────────────────────────────────────────────────────────────────
// Its place among the modal surfaces, taken again on each step: one that opened a dialog and points inside it goes
// over that dialog
const onTop = ref(false)
const layer = useModalLayer(onTop)
function raise() {
  onTop.value = false
  void nextTick(() => { onTop.value = cardOpen.value })
}
// Escape, or a back button, leaves the tour like its X does. While the page is in use what the user opened in it
// closes first
useEscapeStack(() => props.modelValue && !isPaused.value && (live.value || onTop.value), () => leave('escape'))

const { focusFirst } = useFocusTrap(() => cardEl.value, () => trapped.value, {
  restoreFocus: false,
  initialFocus: () => cardEl.value?.querySelector<HTMLElement>('[data-tour-primary]'),
})
/** Focus was in the card when the step began to change: the button that had it may go with it */
let hadFocus = false
function noteFocus() {
  hadFocus ||= !!cardEl.value?.contains(document.activeElement)
}
/** Brings back a focus lost with its button. Returns whether it went to the card itself, which has it read */
function refocus(): boolean {
  const had = hadFocus
  hadFocus = false
  const card = cardEl.value
  if (!card || (document.activeElement && document.activeElement !== document.body)) return false
  if (trapped.value) focusFirst()
  else if (had) {
    // Without a main button, not to the first one there is: that's the X
    const primary = card.querySelector<HTMLElement>('[data-tour-primary]')
    if (!primary) card.setAttribute('tabindex', '-1')
    ;(primary ?? card).focus({ preventScroll: true })
    return !primary
  }
  return false
}
let opener: HTMLElement | null = null

function open() {
  opener = document.activeElement as HTMLElement | null
  trail.value = []
  untracked = false
  heading = null
  places.clear()
  for (const k of Object.keys(answers)) delete answers[k]
  Object.assign(answers, props.answers)
  if (props.step === undefined) ownStep.value = 0
  if (!isPaused.value) start('forward')
}
function start(dir: Direction | 'resume') {
  pausedByRoute = false
  moves.value++
  const i = currentStep.value
  // The first step may be left out
  if (dir === 'forward' && props.steps[i] && !isShown(i)) return pass(i, dir)
  enter(i, dir)
}
function shut() {
  run++
  disarm()
  clearTimeout(slowTimer)
  busy.value = slow.value = done.value = false
  onTop.value = false
  hadFocus = false
  end()
}
function close() {
  const last = shown.value
  const card = cardEl.value
  shut()
  void hook(props.steps[last]?.afterLeave, last)
  const back = opener
  opener = null
  void nextTick(() => {
    const now = document.activeElement
    if (back?.isConnected && (!now || now === document.body || card?.contains(now))) back.focus({ preventScroll: true })
  })
}

watch(() => props.modelValue, (v) => {
  if (v) {
    shown.value = -1
    open()
  } else close()
})
watch(isPaused, (p) => {
  if (!props.modelValue) return
  if (p) shut()
  else start(shown.value < 0 && !trail.value.length && currentStep.value === 0 ? 'forward' : 'resume')
})
watch(live, () => { if (cardOpen.value) void nextTick(begin) })
// Mounted already open: no watcher has run yet. The card is there from the first render (the server's too) unless
// the step has to be got ready
if (props.modelValue && !isPaused.value) {
  const st = props.steps[currentStep.value]
  if (st && !st.route && !st.beforeEnter && !st.when && !st.advanceOn && !st.timeout) {
    shown.value = currentStep.value
    onTop.value = true
  }
}
onMounted(() => { if (props.modelValue) open() })
onBeforeUnmount(() => {
  if (props.modelValue && shown.value >= 0) void hook(props.steps[shown.value]?.afterLeave, shown.value)
  shut()
})

function onKeydown(e: KeyboardEvent) {
  if (live.value || (e.target as Element).closest('input, textarea, select, [contenteditable], video')) return
  const key = logicalKey(e, cardEl.value)
  if (key === 'ArrowRight' && !waits.value && !step.value?.choices && !isLast.value) goNext()
  else if (key === 'ArrowLeft' && !isFirst.value) goPrev()
  else return
  e.preventDefault()
}

const pausedStep = computed(() => props.steps[currentStep.value])
const mascotProps = computed(() => (typeof props.mascot === 'object' ? props.mascot : {}))
const mood = computed<MascotMood>(() => (done.value ? 'happy' : (step.value?.mood ?? (hinting.value ? 'curious' : 'idle'))))

defineExpose({
  /** Goes to the next step (or finishes) */
  next: () => goNext(),
  /** Goes back to the step before */
  prev: goPrev,
  /** Goes to a step by its id or index */
  goTo,
  /** Puts the tour away, leaving a pill to resume from */
  pause,
  /** Brings a paused tour back, going to the step's page if needed */
  resume,
  /** Leaves the tour (the `skip` event) */
  close: () => leave('api'),
})
</script>

<template>
  <MPortal>
    <!-- Overlay, with a hole over the target -->
    <Transition name="m3-tour" appear>
      <div
        v-if="cardOpen && !live"
        ref="scrimEl"
        class="m3-tour-scrim fixed inset-0 bg-scrim/32"
        :style="{ zIndex: layer }"
        @click="dismissOnScrim && leave('scrim')"
      />
    </Transition>

    <!-- The ring around the target -->
    <div
      v-if="cardOpen"
      ref="ringEl"
      class="m3-tour-ring fixed"
      :class="[step!.blockTarget ? '' : 'pointer-events-none', (live || waits) && !done ? 'm3-tour-ring--pulse' : '']"
      :style="{ zIndex: layer }"
      aria-hidden="true"
    />

    <!-- Card -->
    <Transition name="m3-tour" appear>
      <div
        v-if="cardOpen"
        ref="cardEl"
        :role="live ? 'region' : 'dialog'"
        :aria-label="step!.title"
        :aria-describedby="step!.content && !$slots.content ? contentId : undefined"
        :aria-modal="trapped || undefined"
        v-bind="$attrs"
        class="m3-tour-card fixed left-0 top-0 max-w-[calc(100vw-1rem)] rounded-xl bg-surface-container-high shadow-elevation-3 outline-none"
        :style="{ zIndex: layer }"
        @keydown="onKeydown"
      >
        <div v-show="!docked" ref="arrowEl" class="absolute size-3 rotate-45 bg-surface-container-high" aria-hidden="true" />

        <div class="relative max-h-[calc(100dvh-2rem)] overflow-y-auto p-5">
          <!-- Step indicator -->
          <div class="mb-2 flex items-center justify-between gap-2">
            <slot name="indicator" :index="position" :count="count">
              <span
                v-if="count > 1 && !branches"
                class="text-label-small text-on-surface-variant"
                :aria-label="locale.tourStepOf.replace('{step}', String(position + 1)).replace('{total}', String(count))"
              >
                {{ position + 1 }} / {{ count }}
              </span>
              <span v-else />
            </slot>
            <div class="flex shrink-0 gap-1">
              <button
                v-if="mode === 'tutorial'"
                :aria-label="locale.tourMinimize"
                type="button"
                class="m3-tour-icon-button"
                @click="pause"
              >
                <MIcon name="keyboard_arrow_down" :size="18" />
              </button>
              <button :aria-label="locale.close" type="button" class="m3-tour-icon-button" @click="leave('close')">
                <MIcon name="close" :size="16" />
              </button>
            </div>
          </div>

          <div :key="shown" class="m3-tour-step">
            <slot name="media" :step="step!" :index="position">
              <video
                v-if="step!.video"
                :src="step!.video"
                :aria-label="step!.imageAlt"
                class="mb-3 w-full rounded-lg"
                autoplay
                muted
                loop
                playsinline
              />
              <img v-else-if="step!.image" :src="step!.image" :alt="step!.imageAlt ?? ''" class="mb-3 max-h-48 w-full rounded-lg object-cover" />
            </slot>

            <div class="flex gap-3">
              <MMascot
                v-if="mascot"
                :size="mascotProps.size ?? 56"
                :color="mascotProps.color ?? 'primary'"
                :mood="mood"
                :look="look"
                :talking="talking"
                class="shrink-0"
              />
              <div class="min-w-0 flex-1">
                <slot name="content" :step="step!" :index="position">
                  <h3 class="mb-1 flex items-center gap-2 text-title-medium font-medium text-on-surface">
                    <MIcon v-if="done" name="check_circle" filled :size="20" class="text-primary" />
                    {{ step!.title }}
                  </h3>
                  <p v-if="step!.content" :id="contentId" class="text-body-medium text-on-surface-variant">{{ step!.content }}</p>
                </slot>
              </div>
            </div>
            <p v-if="hinting && step!.hint" role="status" class="m3-tour-step mt-3 flex gap-2 rounded-lg bg-secondary-container p-3 text-body-small text-on-secondary-container">
              <MIcon name="lightbulb" :size="18" />
              <span class="min-w-0">{{ step!.hint }}</span>
            </p>
          </div>

          <!-- Progress dots -->
          <slot name="progress" :index="position" :count="count">
            <div v-if="count > 1 && !branches" class="mt-4 flex justify-center gap-1.5" aria-hidden="true">
              <div v-if="count > 12" class="h-1 w-full overflow-hidden rounded-full bg-outline-variant">
                <div class="h-full rounded-full bg-primary transition-all duration-200" :style="{ width: `${((position + 1) / count) * 100}%` }" />
              </div>
              <template v-else>
                <div
                  v-for="i in count"
                  :key="i"
                  class="h-1.5 rounded-full transition-all duration-200"
                  :class="i - 1 === position ? 'w-6 bg-primary' : 'w-1.5 bg-outline-variant'"
                />
              </template>
            </div>
          </slot>

          <!-- Actions -->
          <slot
            name="actions"
            :step="step!"
            :index="position"
            :is-first="isFirst"
            :is-last="isLast"
            :busy="busy"
            :done="done"
            :waits="waits"
            :next="() => goNext()"
            :prev="goPrev"
            :close="() => leave('close')"
            :choose="choose"
          >
            <div v-if="step!.choices" class="mt-4 flex flex-col gap-2">
              <MButton
                v-for="(c, i) in step!.choices"
                :key="i"
                variant="tonal"
                :icon="c.icon"
                :disabled="busy"
                :data-tour-primary="i === 0 ? '' : undefined"
                @click="choose(c)"
              >
                {{ c.label }}
              </MButton>
            </div>
            <div v-if="hasFooter" class="flex items-center justify-between gap-2" :class="step!.choices ? 'mt-2' : 'mt-4'">
              <MButton v-if="isFirst && snoozable" variant="text" @click="later">{{ locale.tourNotNow }}</MButton>
              <MButton v-else-if="!isFirst" variant="text" :disabled="busy || done" @click="goPrev">
                {{ prevLabel ?? locale.previous }}
              </MButton>
              <span v-else />
              <template v-if="!step!.choices">
                <MButton v-if="waits && !held" variant="text" :disabled="done" :loading="slow" @click="goNext()">{{ locale.tourSkipStep }}</MButton>
                <!-- A required step has none while it waits, only the spinner once it's done and the next one takes long -->
                <MButton v-else-if="!held || slow" :loading="slow" data-tour-primary="" @click="goNext()">
                  {{ isLast ? (finishLabel ?? locale.finish) : (nextLabel ?? locale.next) }}
                </MButton>
              </template>
            </div>
          </slot>
        </div>
      </div>
    </Transition>

    <!-- Paused -->
    <Transition name="m3-tour" appear>
      <div v-if="modelValue && isPaused && pausedStep" class="m3-tour-paused fixed inset-x-0 z-200 flex justify-center px-4">
        <slot name="paused" :step="pausedStep" :index="Math.max(0, visible.indexOf(currentStep))" :count="count" :resume="resume" :close="() => leave('close')">
          <div
            role="region"
            :aria-label="locale.tourPaused"
            class="pointer-events-auto flex min-w-0 items-center gap-2 rounded-full bg-inverse-surface py-1 ps-4 pe-2 text-inverse-on-surface shadow-elevation-3"
          >
            <span class="min-w-0 truncate text-body-medium">{{ pausedStep.title }}</span>
            <MButton variant="text" size="sm" content-color="inverse-primary" @click="resume">{{ locale.tourResume }}</MButton>
            <button :aria-label="locale.close" type="button" class="m3-tour-icon-button m3-tour-icon-button--inverse" @click="leave('close')">
              <MIcon name="close" :size="18" />
            </button>
          </div>
        </slot>
      </div>
    </Transition>
  </MPortal>
</template>

<style>
.m3-tour-ring {
  box-shadow: 0 0 0 3px var(--color-primary);
}
.m3-tour-ring--pulse {
  animation: m3-tour-ring 1.6s ease-in-out infinite;
}
@keyframes m3-tour-ring {
  0%, 100% { box-shadow: 0 0 0 3px var(--color-primary), 0 0 0 8px color-mix(in srgb, var(--color-primary) 24%, transparent); }
  50% { box-shadow: 0 0 0 3px var(--color-primary), 0 0 0 12px color-mix(in srgb, var(--color-primary) 0%, transparent); }
}
.m3-tour-step {
  animation: m3-tour-step 250ms cubic-bezier(0.05, 0.7, 0.1, 1);
}
@keyframes m3-tour-step {
  from { opacity: 0; }
}
.m3-tour-icon-button {
  position: relative;
  display: flex;
  width: 1.75rem;
  height: 1.75rem;
  flex-shrink: 0;
  cursor: pointer;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  color: var(--color-on-surface-variant);
  transition: background-color 150ms;
}
.m3-tour-icon-button--inverse { color: var(--color-inverse-on-surface); }
/* 44px to press */
.m3-tour-icon-button::after { content: ''; position: absolute; inset: -8px -2px; }
.m3-tour-icon-button:hover { background-color: color-mix(in srgb, currentColor 8%, transparent); }
.m3-tour-icon-button:focus-visible { outline: 3px solid var(--color-secondary); }
/* Clear of a navigation bar on phones; --m3-tour-paused-bottom moves it */
.m3-tour-paused {
  pointer-events: none;
  bottom: calc(var(--m3-tour-paused-bottom, 96px) + var(--m3-safe-bottom, 0px));
}
@media (min-width: 600px) {
  .m3-tour-paused { bottom: calc(var(--m3-tour-paused-bottom, 24px) + var(--m3-safe-bottom, 0px)); }
}
@media (prefers-reduced-motion: reduce) {
  .m3-tour-ring--pulse, .m3-tour-step { animation: none; }
}
/* createM3UI({ reducedMotion: 'always' }) */
:root[data-m3-motion='reduce'] :is(.m3-tour-ring--pulse, .m3-tour-step) { animation: none; }

.m3-tour-enter-active,
.m3-tour-leave-active {
  transition: opacity 0.2s ease;
}
.m3-tour-enter-from,
.m3-tour-leave-to {
  opacity: 0;
}
</style>
