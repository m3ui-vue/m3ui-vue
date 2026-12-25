<script setup lang="ts">
/**
 * Shows the tours started with `useTour()`. Put one in App.vue, outside the router view, so a tour goes on while the
 * pages change. It also resumes a tour cut by a page reload, and starts the ones defined with `auto` when they won't
 * interrupt: nothing open, nobody typing, a pause in the activity, one per visit.
 *
 * Any other attribute is a prop of `MTour`, for every tour (`compact-layout`, `mascot`, `navigate`…); a tour's own
 * `props` win. Its slots are MTour's.
 *
 * @slot content Replaces a step's title and text. Scope: `{ step, index }`
 * @slot media Replaces a step's image or video. Scope: `{ step, index }`
 * @slot indicator Replaces the "2 / 5" over the step. Scope: `{ index, count }`
 * @slot progress Replaces the progress dots. Scope: `{ index, count }`
 * @slot actions Replaces the buttons. Scope: `{ step, index, isFirst, isLast, busy, done, waits, next, prev, close, choose }`;
 *   `waits`: the step has an `advanceOn` the user hasn't met yet, so there's no Next to offer
 * @slot paused Replaces the pill shown while paused. Scope: `{ step, index, count, resume, close }`
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MTour, { type TourSkipReason, type TourStep } from './MTour.vue'
import { hasOpenSurface } from '../composables/_useEscapeStack'
import { storageKey } from '../composables/_storageKeys'
import { useTourRouter } from '../composables/_tourRouter'
import {
  __addTourHost, __autoTour, __endTour, __loadTours, __removeTourHost, __resumeTour, __setTourInstance, __startAuto,
  __tourMissing, __tourState, __tourStep,
} from '../composables/useTour'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  /** Start the tours defined with `auto` on their own. Turn it off while the app shouldn't be interrupted (a kiosk, a sale in progress) */
  autoStart?: boolean
}>(), { autoStart: true })

// Handed on by name to MTour: typed from it, or neither the editor nor the API reference would know them
defineSlots<InstanceType<typeof MTour>['$slots']>()

const { active, index, paused } = __tourState
const router = useTourRouter()
const tour = ref<InstanceType<typeof MTour> | null>(null)
const main = ref(false)

watch(tour, (t) => { if (main.value) __setTourInstance(t) })
// Which step is on, once the tour has settled on its page
let reported: unknown = null
watch([active, index, paused], async () => {
  const a = active.value
  if (!main.value || !a || paused.value) return
  await nextTick()
  if (active.value !== a || paused.value) return
  const key = `${a.definition.id}:${index.value}`
  if (reported === key + router.fullPath()) return
  reported = key + router.fullPath()
  __tourStep(index.value, router.path())
}, { flush: 'post' })
watch(active, () => { reported = null }, { flush: 'sync' })
// A step may take the tour to another page: that's the one to resume on
watch(() => router.path(), (path) => { if (main.value && active.value && !paused.value) __tourStep(index.value, path) })

// ── Starting on its own ─────────────────────────────────────────────────────────────────────────
const IDLE = 1200
const AUTO_KEY = 'm3-tour-auto'
let lastActivity = 0
let since = 0
let timer: ReturnType<typeof setInterval> | undefined
const active_ = () => { lastActivity = Date.now() }
function usedUp(): boolean {
  try { return sessionStorage.getItem(storageKey(AUTO_KEY)) !== null } catch { return false }
}
function typing(): boolean {
  return !!document.activeElement?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
}
function consider() {
  if (!props.autoStart || document.hidden || hasOpenSurface() || typing() || Date.now() - lastActivity < IDLE) return
  if (usedUp()) return clearInterval(timer)
  const id = __autoTour(Date.now() - since, router.at)
  if (!id) return
  try { sessionStorage.setItem(storageKey(AUTO_KEY), id) } catch { /* storage blocked */ }
  clearInterval(timer)
  __startAuto(id)
}

let gone = false
onMounted(async () => {
  main.value = __addTourHost()
  if (!main.value) return
  __setTourInstance(tour.value)
  since = Date.now()
  await Promise.all([__loadTours(), router.ready()])
  if (gone) return
  __resumeTour(router.path())
  window.addEventListener('pointerdown', active_, true)
  window.addEventListener('keydown', active_, true)
  timer = setInterval(consider, 500)
})
onBeforeUnmount(() => {
  gone = true
  clearInterval(timer)
  __removeTourHost()
  if (!main.value) return
  __setTourInstance(null)
  window.removeEventListener('pointerdown', active_, true)
  window.removeEventListener('keydown', active_, true)
})

const onSkip = (e: { step: TourStep; index: number; reason: TourSkipReason }) => __endTour('skip', e.reason)
</script>

<template>
  <MTour
    v-if="main && active"
    :key="active.definition.id"
    ref="tour"
    v-model:step="index"
    v-model:paused="paused"
    v-bind="{ ...$attrs, ...active.definition.props }"
    :model-value="true"
    :steps="active.steps"
    :mode="active.definition.mode"
    :snoozable="active.auto"
    @finish="__endTour('finish')"
    @skip="onSkip"
    @later="__endTour('later')"
    @missing="(e) => __tourMissing(e.index)"
  >
    <template v-for="(_, name) in $slots" :key="name" #[name]="scope">
      <slot :name="name" v-bind="scope ?? {}" />
    </template>
  </MTour>
</template>
