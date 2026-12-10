import { nextTick, onUnmounted, ref, watch, type Ref } from 'vue'
import { useEscapeStack } from './_useEscapeStack'
import { useModalLayer } from './_useModalLayer'
import { useFocusTrap } from './_useFocusTrap'
import { playSamples, prefersReducedMotion, springTrack } from './_springAnimation'
import type { SpringSpec } from './motion'

/**
 * Internal: a pane levitated over the others, after androidx material3-adaptive's `AdaptStrategy.Levitate` (used by
 * MListDetail and MSupportingPane). With the samples' `.onlyIfSinglePane()`, a pane with this strategy that is the
 * current destination floats over the layout instead of replacing it: placed by `alignment` (`Alignment.align`,
 * start/end following the direction), at its preferred size capped to the layout (360×420dp by default,
 * `PaneScaffoldDirective.DefaultPreferredWidth/Height`), above the other panes, optionally over a
 * `LevitatedPaneScrim` (black at 32%) that dismisses it.
 *
 * Motion: `PaneMotion.EnterAsModal` / `ExitAsModal`, a fade of the pane and its scrim with
 * `PaneMotionDefaults.VisibilityAnimationSpec` (spring dampingRatio 0.8, stiffness 380), played as Web Animations.
 * Departures: the pane gets the modal layer's z-index (so it stacks with dialogs and sheets), Escape dismisses it,
 * and with a scrim it's modal (focus trapped, restored on close), none of which Compose does by itself.
 */
export type LevitateAlign =
  | 'center' | 'top' | 'bottom' | 'start' | 'end'
  | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'

/** PaneMotionDefaults.VisibilityAnimationSpec */
const VISIBILITY: SpringSpec = { dampingRatio: 0.8, stiffness: 380 }

/** PaneScaffoldDirective.DefaultPreferredWidth / DefaultPreferredHeight */
export const LEVITATE_WIDTH = '360px'
export const LEVITATE_HEIGHT = '420px'

/**
 * Classes placing a levitated pane in its layer by alignment: the pane is `absolute inset-0` with an explicit size,
 * auto margins push it to its spot (logical, so start/end mirror right to left like Compose's `Alignment`).
 */
export function levitateAlignClasses(align: LevitateAlign): string {
  const v = align.startsWith('top') ? 'mb-auto' : align.startsWith('bottom') ? 'mt-auto' : 'my-auto'
  const h = align.endsWith('start') ? 'me-auto' : align.endsWith('end') ? 'ms-auto' : 'mx-auto'
  return `absolute inset-0 ${v} ${h}`
}

export function useLevitatedPane(o: {
  /** Whether the pane is levitated now (strategy, one-pane layout, current destination) */
  active: () => boolean
  /** Turned off because the layout changed (two panes fit again), not dismissed: hide without the fade */
  snap?: () => boolean
  pane: Ref<HTMLElement | undefined>
  scrim: Ref<HTMLElement | undefined>
  /** A scrim is shown: the pane is modal (focus trapped) */
  modal: () => boolean
  dismiss: () => void
}) {
  /** Drawn levitated: while active and while its exit fade plays */
  const shown = ref(false)
  /** One frame after the exit, so the pane's own hide transitions don't replay as it goes back to its place */
  const instant = ref(false)
  const layer = useModalLayer(() => o.active())
  useEscapeStack(() => o.active(), () => o.dismiss())
  useFocusTrap(() => o.pane.value, () => o.active() && o.modal())

  const track = springTrack(0, () => VISIBILITY, 0.005)
  let anims: Animation[] = []
  let raf = 0

  function play(to: number, done?: () => void) {
    anims.forEach((a) => a.cancel())
    anims = []
    const els = [o.pane.value, o.scrim.value].filter(Boolean) as HTMLElement[]
    if (prefersReducedMotion() || !els.length) {
      track.snap(to)
      els.forEach((el) => { el.style.opacity = String(to) })
      done?.()
      return
    }
    const samples = track.to(to)
    for (const el of els) {
      el.style.opacity = String(to)
      const a = playSamples(el, samples, (v) => ({ opacity: v }))
      if (a) anims.push(a)
    }
    track.playing(anims[0] ?? null)
    if (!anims.length) { done?.(); return }
    anims[0]!.finished.then(() => { if (track.target === to) done?.() }, () => {})
  }

  function settleHidden() {
    shown.value = false
    instant.value = true
    for (const el of [o.pane.value, o.scrim.value]) if (el) el.style.opacity = ''
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { instant.value = false }) })
  }

  watch(
    () => o.active(),
    async (on) => {
      if (on) {
        const wasShown = shown.value
        shown.value = true
        if (!wasShown) track.snap(0)
        await nextTick() // the pane is in its levitated place and the scrim is mounted
        if (!o.active()) return
        play(1)
      } else if (shown.value) {
        if (o.snap?.()) {
          anims.forEach((a) => a.cancel())
          anims = []
          track.snap(0)
          settleHidden()
          return
        }
        play(0, () => { if (!o.active()) settleHidden() })
      }
    },
    { immediate: true, flush: 'post' },
  )
  onUnmounted(() => {
    cancelAnimationFrame(raf)
    anims.forEach((a) => a.cancel())
  })

  return { shown, instant, layer }
}
