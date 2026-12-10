import { describe, it, expect, vi } from 'vitest'
import { menuTrajectory, useMenuMotion } from '../composables/_useMenuMotion'

// MMenu / MContextMenu open and close: Compose's DropdownMenu springs (Standard FastSpatial scale 0.8 → 1,
// FastEffects alpha 0 → 1), closed by playing the open backwards
describe('menu motion', () => {
  it('opens from 80% scale and transparent, cut as soon as it looks settled', () => {
    const t = menuTrajectory()
    expect(t[0]).toEqual({ scale: 0.8, alpha: 0 })
    expect(t.at(-1)).toEqual({ scale: 1, alpha: 1 })
    // No flat tail for the close to start with: the frame before the end still moves
    const before = t.at(-2)!
    expect(Math.max(1 - before.scale, 1 - before.alpha)).toBeGreaterThan(0.0005)
    // ~150ms at 240 samples a second
    expect(t.length).toBeGreaterThan(30)
    expect(t.length).toBeLessThan(45)
    // Alpha (stiffness 3800) leads scale (1400)
    expect(t[8]!.alpha).toBeGreaterThan((t[8]!.scale - 0.8) / 0.2)
  })

  it('a close during the open starts from where the open got to', () => {
    const el = document.createElement('div')
    document.body.append(el)
    const m = useMenuMotion(() => 1)
    m.enter(el, () => {})
    const open = el.getAnimations()[0]!
    open.currentTime = ((menuTrajectory().length - 1) * (1000 / 240)) / 2
    m.leave(el, () => {})
    const close = el.getAnimations().find((a) => a.playState === 'running' && a !== open)!
    const first = (close.effect as KeyframeEffect).getKeyframes()[0]!
    const scale = Number(String(first.transform).match(/scale\(([\d.]+)\)/)![1])
    expect(scale).toBeGreaterThan(0.85)
    expect(scale).toBeLessThan(1)
    el.remove()
  })

  it('stop() during a close finishes it, so the panel can be removed', () => {
    const el = document.createElement('div')
    document.body.append(el)
    const m = useMenuMotion(() => 1)
    const done = vi.fn()
    m.enter(el, () => {})
    el.getAnimations().forEach((a) => a.finish())
    m.leave(el, done)
    expect(done).not.toHaveBeenCalled()
    m.stop()
    expect(done).toHaveBeenCalledOnce()
    el.remove()
  })
})
