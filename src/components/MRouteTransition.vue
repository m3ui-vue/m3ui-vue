<script setup lang="ts">
/**
 * Page transitions between routes (or any keyed content), with presets switchable at runtime: M3's own
 * (`fade`, `fade-through`, `shared-axis-x`/`-y`/`-z`, `container-transform`) and showier ones (`ink`, `bloom`,
 * `stack`, `cube`, `doors`, `page-turn`, `portal`, `blinds`) and expressive ones (`spring`, `swing`, `flip`, `morph`,
 * `liquid`, `shatter`, `fold`, `curtain`, `slash`). Navigating back before one ends plays it backward from where it is. Wrap a `<RouterView>` slot's component with a `key`
 * that changes per route. Which preset plays: a route's `meta.transition`, then `preset`, then the app-wide choice
 * of `useRouteTransition()`; with the router passed to `useRouteTransition(router)` going back plays it in reverse.
 * Presets that grow out of something (`container-transform`, `ink`, `bloom`) start at the last link or button
 * pressed. With reduced motion every preset becomes a short fade. Add your own with `defineTransitionPreset()`.
 *
 * ```vue
 * <RouterView v-slot="{ Component, route }">
 *   <MRouteTransition>
 *     <component :is="Component" :key="route.path" />
 *   </MRouteTransition>
 * </RouterView>
 * ```
 *
 * @slot default The current view; give it a `key` that changes with it
 */
import { Comment, onMounted, ref, useSlots, type VNode } from 'vue'
import {
  applyScroll, lastPress, listenForPresses, scrollState, resolveTransitionPreset, takeTransitionPreset, useRouteTransition,
  type PageTransitionContext, type PageTransitionDirection, type PageTransitionPreset,
} from '../composables/useRouteTransition'
import { isRtl } from '../composables/_rtl'

const props = withDefaults(defineProps<{
  /** The preset (a built-in name or one from `defineTransitionPreset`); defaults to `useRouteTransition().preset` */
  preset?: string
  /** Play it forward or back; defaults to the router's last navigation (`useRouteTransition(router)`) */
  direction?: PageTransitionDirection
  /** Animate the first view too */
  appear?: boolean
  /**
   * Going back, scroll the view to where it was left (itself and anything scrollable inside it), as the browser's
   * back button does, also when going back before the transition ends. Views going forward start at the top
   */
  restoreScroll?: boolean
}>(), { preset: undefined, direction: undefined, appear: false, restoreScroll: true })

const emit = defineEmits<{
  /** A transition started, with the preset playing */
  start: [preset: string]
  /** It ended */
  end: [preset: string]
}>()

const shared = useRouteTransition()
const root = ref<HTMLElement | null>(null)
onMounted(listenForPresses)

// The leave and enter hooks of one navigation come in the same tick: they share one context. A navigation while
// another still plays gets a context of its own
interface Playing { el: HTMLElement; which: 'enter' | 'leave'; anims: Animation[]; z: string; run: Run }
interface Run { name: string; preset: PageTransitionPreset; ctx: PageTransitionContext; pending: number; leaving?: Playing; after: (() => void)[] }
let current: Run | null = null
let active = 0
// Going back to where a transition came from before it ended: it plays backward from where it is, on both views
let reversing: Run | null = null

function begin(): Run {
  if (current) return current
  const box = root.value!
  const rect = box.getBoundingClientRect()
  const recent = Date.now() - lastPress.at < 1500
  const name = takeTransitionPreset(props.preset)
  const preset = resolveTransitionPreset(name)
  const ctx: PageTransitionContext = {
    direction: props.direction ?? shared.direction.value,
    origin: recent && !lastPress.keyboard ? { x: lastPress.x - rect.left, y: lastPress.y - rect.top } : null,
    originRect: recent && lastPress.rect
      ? { x: lastPress.rect.left - rect.left, y: lastPress.rect.top - rect.top, width: lastPress.rect.width, height: lastPress.rect.height }
      : null,
    width: box.clientWidth,
    height: box.clientHeight,
    container: box,
    rtl: isRtl(box),
  }
  if (recent && lastPress.keyboard && ctx.originRect) ctx.origin = { x: ctx.originRect.x + ctx.originRect.width / 2, y: ctx.originRect.y + ctx.originRect.height / 2 }
  if (preset.perspective) box.style.perspective = `${preset.perspective}px`
  box.dataset.transitioning = name
  const started: Run = { name, preset, ctx, pending: 0, after: [] }
  current = started
  active++
  emit('start', name)
  // Both hooks have run by the next microtask
  queueMicrotask(() => {
    if (current === started) current = null
    reversing = null
  })
  return started
}

const running = new WeakMap<Element, Playing>()
// Where each view left going forward was scrolled to, by its key: going back to it (one level or several at once,
// as from a breadcrumb) finds its own. Only the last 50 views are kept
const scrolls = new Map<unknown, [number, number, number][]>()
const keyOf = new WeakMap<Element, unknown>()
const slots = useSlots()
let shownKey: unknown
// No view has been shown yet: the first one may come after mounting (the router still resolving its first route)
let empty = true
// Named dynamically so `<Transition>`'s slot isn't compiled as a stable one. It calls `view()`, not a `<slot />`, so
// the compiler can't see that it depends on ours, and Vue would skip it when only the arguments of a parent's slot
// changed (`Component` and `route` of `<RouterView v-slot>`): the URL changed and the view didn't
const slotName = 'default'
/** The view to show, remembering its key for the hooks (they only get the element) */
function view(): VNode | undefined {
  const nodes = slots.default?.() ?? []
  const v = nodes.find((n) => n.type !== Comment)
  shownKey = v?.key ?? undefined
  return v
}
onMounted(() => {
  const first = root.value?.firstElementChild
  if (first) {
    keyOf.set(first, shownKey)
    empty = false
  }
})
const normalize = (played: unknown) =>
  (Array.isArray(played) ? played : [played]).filter((a): a is Animation => !!a && typeof (a as Animation).cancel === 'function')
const unfinished = (p: Playing | undefined) => !!p && p.anims.some((a) => a.playState === 'running' || a.playState === 'paused')

function run(el: HTMLElement, which: 'enter' | 'leave', done: () => void) {
  if (!root.value) { done(); return }
  const prev = running.get(el)
  const t = begin()
  t.pending++
  if (which === 'enter') keyOf.set(el, shownKey)
  // Only coming back to the view being replaced sends a transition back: the view still coming in leaves the way it
  // came, and the one it replaced returns from where it had got to. Going on to another view before it ends (deeper
  // and deeper, fast) plays forward again
  const reversal = which === 'leave'
    ? prev?.which === 'enter' && unfinished(prev) && !!prev.run.leaving && keyOf.get(prev.run.leaving.el) === shownKey
    : !!reversing?.leaving && unfinished(reversing.leaving) && keyOf.get(reversing.leaving.el) === keyOf.get(el)
  if (props.restoreScroll) {
    const key = keyOf.get(el)
    if (which === 'leave' && !reversal && t.ctx.direction === 'forward') {
      scrolls.delete(key)
      scrolls.set(key, scrollState(el))
      if (scrolls.size > 50) scrolls.delete(scrolls.keys().next().value)
    } else if (which === 'leave' && t.ctx.direction === 'back' && !reversal) {
      // Left going back: next time it's opened anew, from the top
      scrolls.delete(key)
    } else if (which === 'enter' && (reversal || t.ctx.direction === 'back')) {
      applyScroll(el, scrolls.get(key) ?? [])
    }
  }
  let anims: Animation[]
  if (which === 'leave' && reversal && prev) {
    // This view was still coming in: send it back the way it came
    reversing = prev.run
    anims = prev.anims
    for (const a of anims) a.reverse()
  } else if (which === 'enter' && reversal && reversing?.leaving) {
    // ...and the view it was replacing (a new element: Vue removed the old one) comes back from the same point
    const from = reversing.leaving
    el.style.zIndex = from.z
    anims = normalize(from.run.preset.leave?.(el, from.run.ctx))
    anims.forEach((a, i) => {
      const t0 = from.anims[i]?.currentTime
      if (t0 != null) a.currentTime = t0
      a.reverse()
    })
    for (const a of from.anims) a.cancel()
  } else {
    if (prev) for (const a of prev.anims) a.cancel()
    const top = typeof t.preset.top === 'function' ? t.preset.top(t.ctx) : (t.preset.top ?? 'enter')
    el.style.zIndex = top === which ? '1' : '0'
    anims = normalize(t.preset[which]?.(el, t.ctx))
  }
  const playing: Playing = { el, which, anims, z: el.style.zIndex, run: t }
  running.set(el, playing)
  if (which === 'leave') t.leaving = playing
  const self = t
  let ended = false
  const finish = () => {
    if (ended) return
    ended = true
    if (running.get(el) === playing) running.delete(el)
    const settle = () => {
      for (const a of anims) a.cancel()
      el.style.zIndex = ''
      el.style.transformOrigin = ''
      el.style.visibility = ''
      el.style.backfaceVisibility = ''
      done()
    }
    // The view going away goes at once. The one coming in keeps its place on top until the other is gone too:
    // dropping its z-index while the old view still animates showed the old one for a frame
    if (which === 'leave') settle()
    else self.after.push(settle)
    if (--self.pending === 0) {
      for (const f of self.after.splice(0)) f()
      if (--active === 0 && root.value) {
        root.value.style.perspective = ''
        delete root.value.dataset.transitioning
      }
      emit('end', self.name)
    }
  }
  // After the other hook of the navigation has joined, so a preset that animates nothing still ends once
  if (!anims.length) { queueMicrotask(finish); return }
  Promise.all(anims.map((a) => a.finished)).then(finish, finish)
}

function onEnter(el: Element, done: () => void) {
  const first = empty
  empty = false
  if (first && !props.appear) {
    keyOf.set(el, shownKey)
    done()
  } else run(el as HTMLElement, 'enter', done)
}
const onLeave = (el: Element, done: () => void) => run(el as HTMLElement, 'leave', done)
// An enter cut short is followed by that view's leave in the same tick, which may reverse it: cancel only if not
function onCancel(el: Element) {
  const p = running.get(el)
  queueMicrotask(() => {
    if (p && running.get(el) === p) for (const a of p.anims) a.cancel()
  })
}
</script>

<template>
  <div ref="root" class="m3-route-transition isolate grid overflow-clip">
    <Transition
      :css="false"
      :appear="appear"
      @enter="onEnter"
      @leave="onLeave"
      @enter-cancelled="onCancel"
      @leave-cancelled="onCancel"
    >
      <template #[slotName]>
        <component :is="view()" />
      </template>
    </Transition>
  </div>
</template>

<style>
/* Both views share one grid cell while they animate */
.m3-route-transition > * {
  grid-area: 1 / 1;
  min-width: 0;
}
</style>
