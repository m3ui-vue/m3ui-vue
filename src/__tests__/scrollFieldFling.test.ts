import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MScrollField from '../components/MScrollField.vue'

// ScrollFieldDefaults.flingBehavior(maxFlingItems): PagerSnapDistance.atMost(n) from the page the gesture started on
async function fling(maxFlingItems?: number) {
  const w = mount(MScrollField, { props: { modelValue: 50, count: 100, wrap: false, maxFlingItems }, attachTo: document.body })
  const el = w.element as HTMLElement
  el.setPointerCapture = () => {}
  const t0 = performance.now()
  const ev = (type: string, y: number, t: number) => {
    const e = new PointerEvent(type, { clientY: y, button: 0, pointerId: 1, bubbles: true })
    Object.defineProperty(e, 'timeStamp', { value: t })
    el.dispatchEvent(e)
  }
  // A fast flick upward: 60px in 30ms (2000 px/s)
  ev('pointerdown', 300, t0)
  ev('pointermove', 280, t0 + 10)
  ev('pointermove', 260, t0 + 20)
  ev('pointermove', 240, t0 + 30)
  ev('pointerup', 240, t0 + 30)
  const end = performance.now() + 2500
  while (performance.now() < end) await new Promise((r) => requestAnimationFrame(r))
  const last = w.emitted<[number]>('update:modelValue')!.at(-1)![0]
  w.unmount()
  return last
}

describe('MScrollField fling', () => {
  it('moves one item on by default', async () => {
    expect(await fling()).toBe(52)
  })
  it('travels up to maxFlingItems as far as the decay carries it', async () => {
    const v = await fling(25)
    expect(v).toBeGreaterThan(53)
    expect(v).toBeLessThanOrEqual(75)
  })
})
