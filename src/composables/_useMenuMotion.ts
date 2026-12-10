import { motionSprings } from './motion'
import { sampleSpring } from './_springAnimation'

/*
 * Internal (not exported from index.ts): the open/close of MMenu and MContextMenu, as Compose's DropdownMenu
 * (Menu.kt): scale 0.8 → 1 on FastSpatial and alpha 0 → 1 on FastEffects (Standard scheme), both real springs.
 *
 * Running close as its own forward spring toward the reversed targets isn't right: alpha (stiffness 3800) settles
 * much faster than scale (1400), so the panel fades out before it visibly shrinks. Close is the literal
 * time-reverse of open instead: simulated once, played forwards for enter and backwards for leave. A damped spring
 * keeps "settling" long after the motion is visually done; reversed, that flat tail would come first and nothing
 * would move for ~80ms, so the trajectory is cut on position alone, at a tolerance the eye can't tell from the end.
 *
 * It plays as a Web Animation (see _springAnimation.ts), which the compositor runs, so the open isn't janked by the
 * panel's content mounting at the same moment. The end state goes inline underneath it.
 */

interface Frame { scale: number; alpha: number }

/** One sample every 1/240 s: the close plays it backwards from wherever the open got to */
const STEP_MS = 1000 / 240
const SETTLED = 0.003

let cached: Frame[] | null = null
/** The open, from closed to open; shared by every menu */
export function menuTrajectory(): Frame[] {
  if (cached) return cached
  const opts = { sampleMs: STEP_MS, positionOnly: true }
  const scale = sampleSpring(0.8, 1, 0, motionSprings.standard.fastSpatial, SETTLED, opts)
  const alpha = sampleSpring(0, 1, 0, motionSprings.standard.fastEffects, SETTLED, opts)
  const n = Math.max(scale.length, alpha.length)
  cached = Array.from({ length: n }, (_, i) => ({ scale: scale[Math.min(i, scale.length - 1)]!, alpha: alpha[Math.min(i, alpha.length - 1)]! }))
  return cached
}

const style = (f: Frame) => ({ transform: `scale(${f.scale})`, opacity: String(Math.min(1, Math.max(0, f.alpha))) })

/**
 * The panel's Transition hooks (`<Transition :css="false" @enter @leave>`) and `stop()` for unmount. `speed`
 * scales the playback (the menus' `speed` prop).
 */
export function useMenuMotion(speed: () => number) {
  // Vue interrupts and reverses this mid-flight when the menu is toggled quickly: it calls the other hook on the
  // same still-mounted element without waiting for `done()`. So how far along the trajectory it is (a reversal
  // continues from there instead of snapping back) and how to cancel the running animation (so two don't fight
  // over the same style) live here, outside the hooks
  let currentIdx = 0
  let cancelActive: (() => void) | null = null
  // Set only while a close plays: stops it *and* calls its `done()`. A menu item that navigates away ("Log out" →
  // router.push) unmounts the menu mid-close, and Vue only removes the teleported panel in the leave's `done()`,
  // so merely cancelling left the half-closed panel stranded on screen
  let finishLeave: (() => void) | null = null

  function play(el: Element, done: () => void, opening: boolean) {
    cancelActive?.()
    const htmlEl = el as HTMLElement
    const samples = menuTrajectory()
    const last = samples.length - 1
    const from = Math.round(Math.max(0, Math.min(last, currentIdx)))
    const to = opening ? last : 0
    const step = opening ? 1 : -1
    const frames: Frame[] = []
    for (let i = from; opening ? i <= to : i >= to; i += step) frames.push(samples[i]!)
    Object.assign(htmlEl.style, style(samples[to]!))
    let ended = false
    function complete() {
      if (ended) return
      ended = true
      currentIdx = to
      cancelActive = null
      finishLeave = null
      done()
    }
    if (frames.length < 2 || typeof htmlEl.animate !== 'function') return complete()
    const rate = speed() > 0 ? speed() : 1
    const anim = htmlEl.animate(frames.map(style), { duration: ((frames.length - 1) * STEP_MS) / rate, easing: 'linear' })
    anim.finished.catch(() => {})
    anim.onfinish = complete
    cancelActive = () => {
      // Remember where it got to, so the reversal continues from there
      const t = (Number(anim.currentTime ?? 0) * rate) / STEP_MS
      currentIdx = Math.max(0, Math.min(last, from + step * t))
      ended = true
      anim.cancel()
    }
    finishLeave = opening ? null : () => { cancelActive?.(); cancelActive = null; finishLeave = null; done() }
  }

  return {
    enter: (el: Element, done: () => void) => play(el, done, true),
    leave: (el: Element, done: () => void) => play(el, done, false),
    /** On unmount: finish a close (so Vue removes the panel) or cancel an open */
    stop() {
      if (finishLeave) finishLeave()
      else cancelActive?.()
    },
  }
}
