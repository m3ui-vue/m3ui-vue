// Springs for a set of marks that come and go (treemap tiles, sunburst arcs): each key has its own numbers, and
// keeps its position and velocity when the target changes halfway. `useSpring` animates one fixed list, and starts
// over when its length changes. Same integration: semi-implicit Euler in fixed 4ms substeps.
import { getCurrentInstance, onUnmounted, shallowRef } from 'vue'
import { shouldReduceMotion } from './motion'
import { DEFAULT_SPATIAL, type SpringSpec } from './_useSpring'

interface Mark { now: number[]; vel: number[]; to: number[]; leaving: boolean }

export interface KeyedSpringHooks {
  /** Where a new key starts from; its target without it */
  enter?: (key: string, to: readonly number[]) => number[] | undefined
  /** Where a key that's gone ends up before it's removed; gone at once without it */
  leave?: (key: string, now: readonly number[]) => number[] | undefined
}

/** `write` runs once per frame, after the numbers moved. Numbers settle within 0.05 of the target: use px-like units */
export function useKeyedSprings(write: () => void, spec: SpringSpec = DEFAULT_SPATIAL) {
  const marks = new Map<string, Mark>()
  /** Keys on their way out, still to be drawn */
  const leaving = shallowRef<readonly string[]>([])
  let raf = 0
  let last = 0

  function syncLeaving() {
    const keys: string[] = []
    for (const [key, m] of marks) if (m.leaving) keys.push(key)
    if (keys.length || leaving.value.length) leaving.value = keys
  }

  function frame(time: number) {
    let dt = Math.min((time - last) / 1000, 1 / 30)
    last = time
    const k = spec.stiffness
    const c = 2 * spec.dampingRatio * Math.sqrt(k)
    while (dt > 0) {
      const h = Math.min(dt, 0.004)
      dt -= h
      for (const m of marks.values()) {
        for (let i = 0; i < m.to.length; i++) {
          m.vel[i]! += (-k * (m.now[i]! - m.to[i]!) - c * m.vel[i]!) * h
          m.now[i]! += m.vel[i]! * h
        }
      }
    }
    let moving = false
    let gone = false
    for (const [key, m] of marks) {
      if (m.to.some((v, i) => Math.abs(v - m.now[i]!) >= 0.05 || Math.abs(m.vel[i]!) >= 0.05)) {
        moving = true
        continue
      }
      m.now = [...m.to]
      m.vel.fill(0)
      if (m.leaving) {
        marks.delete(key)
        gone = true
      }
    }
    write()
    if (gone) syncLeaving()
    raf = moving ? requestAnimationFrame(frame) : 0
  }

  /** New targets. `animate: false` (or reduced motion) puts everything in place at once */
  function set(targets: ReadonlyMap<string, readonly number[]>, animate = true, hooks: KeyedSpringHooks = {}) {
    if (!animate || typeof window === 'undefined' || shouldReduceMotion()) {
      cancelAnimationFrameSafe()
      marks.clear()
      for (const [key, to] of targets) marks.set(key, { now: [...to], vel: to.map(() => 0), to: [...to], leaving: false })
      syncLeaving()
      write()
      return
    }
    let moved = false
    for (const [key, m] of marks) {
      // One already leaving keeps the way out it was given
      if (targets.has(key) || m.leaving) continue
      const to = hooks.leave?.(key, m.now)
      if (to) {
        m.to = to
        m.leaving = true
      } else marks.delete(key)
      moved = true
    }
    for (const [key, to] of targets) {
      const m = marks.get(key)
      if (!m) {
        marks.set(key, { now: [...(hooks.enter?.(key, to) ?? to)], vel: to.map(() => 0), to: [...to], leaving: false })
        moved = true
      } else {
        if (m.leaving || m.to.some((v, i) => v !== to[i])) moved = true
        m.to = [...to]
        m.leaving = false
      }
    }
    if (!moved) return
    syncLeaving()
    write()
    if (!raf) {
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
  }

  function cancelAnimationFrameSafe() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }
  if (getCurrentInstance()) onUnmounted(cancelAnimationFrameSafe)

  return {
    set,
    leaving,
    /** The numbers of a key right now */
    get: (key: string): readonly number[] | undefined => marks.get(key)?.now,
    isLeaving: (key: string) => marks.get(key)?.leaving ?? false,
  }
}
