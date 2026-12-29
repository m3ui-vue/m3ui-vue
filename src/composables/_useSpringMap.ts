// Internal: springs for a chart's marks, each a short vector of numbers under a key (a node's box, a stage's widths).
// Unlike useSpring, which jumps when the number of values changes, marks keep their own position and speed while others
// come and go: a new one starts at `enter`, one that left is dropped. Written into a shallowRef once per frame.
import { onMounted, onUnmounted, shallowRef, watch, type ShallowRef } from 'vue'
import { shouldReduceMotion, type SpringSpec } from './motion'
import { DEFAULT_SPATIAL } from './_useSpring'

export type SpringVectors = ReadonlyMap<string, readonly number[]>

const SUBSTEP = 0.004

export interface SpringMapOptions {
  spec?: SpringSpec
  /** False jumps to every change, like reduced motion does */
  animate?: () => boolean
  /** Where a new mark starts from; its target (no animation) by default */
  enter?: (key: string, target: readonly number[]) => readonly number[]
  /** What the marks are drawn against (the chart's size): when it changes they jump instead of trailing behind it */
  frame?: () => unknown
  /** Marks being dragged: they follow their target without a spring */
  held?: (key: string) => boolean
  /** Also start the first marks at `enter`, and spring them in once mounted */
  appear?: () => boolean
}

export function useSpringMap(target: () => SpringVectors, o: SpringMapOptions = {}): { shown: ShallowRef<SpringVectors>; snap: () => void } {
  const spec = o.spec ?? DEFAULT_SPATIAL
  const start = (key: string, t: readonly number[]) => [...(o.enter?.(key, t) ?? t)]
  let goal = target()
  let velocity = new Map<string, number[]>()
  const shown = shallowRef<SpringVectors>(goal)
  if (o.appear?.()) shown.value = new Map([...goal].map(([k, t]) => [k, start(k, t)]))
  let raf = 0
  let last = 0

  function step(dt: number): boolean {
    const next = new Map<string, readonly number[]>()
    const k = spec.stiffness
    const c = 2 * spec.dampingRatio * Math.sqrt(k)
    let settled = true
    for (const [key, t] of goal) {
      const pos = [...(shown.value.get(key) ?? start(key, t))]
      const vel = velocity.get(key) ?? t.map(() => 0)
      if (o.held?.(key) || pos.length !== t.length) {
        next.set(key, t)
        velocity.delete(key)
        continue
      }
      for (let left = dt; left > 1e-9; left -= SUBSTEP) {
        const h = Math.min(SUBSTEP, left)
        for (let i = 0; i < t.length; i++) {
          vel[i]! += (-k * (pos[i]! - t[i]!) - c * vel[i]!) * h
          pos[i]! += vel[i]! * h
        }
      }
      if (t.every((v, i) => Math.abs(v - pos[i]!) < 0.05 && Math.abs(vel[i]!) < 0.5)) {
        next.set(key, t)
        velocity.delete(key)
      } else {
        settled = false
        next.set(key, pos)
        velocity.set(key, vel)
      }
    }
    shown.value = next
    return settled
  }

  function frame(now: number) {
    const dt = Math.min(Math.max(0, now - last) / 1000, 1 / 30)
    last = now
    raf = step(dt) ? 0 : requestAnimationFrame(frame)
  }

  function snap() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    velocity = new Map()
    shown.value = goal
  }

  function run() {
    if (o.animate?.() === false || shouldReduceMotion()) return snap()
    // Right away too, so the marks drawn are always the current data's (none missing for a frame)
    if (step(0) || raf) return
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  let mounted = false
  watch([target, () => o.frame?.()], ([t, f], [, before]) => {
    goal = t
    if (!mounted || f !== before) snap()
    else run()
  })
  onMounted(() => {
    mounted = true
    if (o.appear?.()) run()
  })
  onUnmounted(() => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  })

  return { shown, snap }
}
