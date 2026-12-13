import { motionSprings, shouldReduceMotion } from './motion'
import { playSamples, sampleSpring } from './_springAnimation'

/*
 * Internal (not exported from index.ts): the "something was earned" burst of the game components (MSkillTree's
 * unlock, MAchievementCard's unlock, MQuestTracker's completion): the element pops, a ring grows and fades, and
 * sparks fly out. All Web Animations (the compositor runs them); markup is the component's own:
 * `[data-burst-pop]` pops on the Expressive FastSpatial spring (dampingRatio 0.6, stiffness 800: a bounce), `[data-burst-ring]` grows and fades, every `[data-burst-spark]` flies out.
 * Nothing plays under reduced motion. Returns the animations (to cancel on unmount).
 */
const EASE = 'cubic-bezier(0.2, 0, 0, 1)'

export function playBurst(root: Element | null | undefined, opts: { distance?: number; scale?: number } = {}): Animation[] {
  if (!root || shouldReduceMotion()) return []
  const out: Animation[] = []
  const play = (el: Element | null, keys: Keyframe[], duration: number, delay = 0) => {
    const a = (el as HTMLElement | null)?.animate?.(keys, { duration, delay, easing: EASE })
    if (a) { a.finished.catch(() => {}); out.push(a) }
  }
  const pop = springPop(root.querySelector('[data-burst-pop]'), opts.scale ?? 0.7)
  if (pop) out.push(pop)
  root.querySelectorAll('[data-burst-ring]').forEach((el, i) =>
    play(el, [{ transform: 'scale(0.6)', opacity: 0.8 }, { transform: 'scale(2)', opacity: 0 }], 620, i * 90))
  const d = opts.distance ?? 30
  root.querySelectorAll('[data-burst-spark]').forEach((el, i, all) => {
    const a = (i / all.length) * Math.PI * 2 - Math.PI / 2
    const r = d + (i % 2) * d * 0.35
    play(el, [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * r}px, ${Math.sin(a) * r}px) scale(0.3)`, opacity: 0 },
    ], 680)
  })
  return out
}

/** Springs `el` from `scale(from)` to its size with a bounce (Expressive FastSpatial), as a Web Animation */
export function springPop(el: Element | null | undefined, from = 0.7): Animation | null {
  if (!el || shouldReduceMotion()) return null
  const samples = sampleSpring(from, 1, 0, motionSprings.expressive.fastSpatial, 0.001)
  return playSamples(el, samples, (v) => ({ transform: `scale(${v})` }))
}
