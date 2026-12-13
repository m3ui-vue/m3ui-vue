import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MVirtualGamepad from '../components/MVirtualGamepad.vue'

let mounted: VueWrapper | null = null
afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
})

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect
const pe = (type: string, x: number, y: number, id = 1, pointerType = 'mouse') =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: id, pointerType, button: 0, bubbles: true })

// ── MVirtualGamepad ───────────────────────────────────────────────────────

describe('MVirtualGamepad', () => {
  it('presses face buttons per finger, sliding between them', async () => {
    const w = mount(MVirtualGamepad, { attachTo: document.body })
    mounted = w
    const face = w.get('[data-face]').element as HTMLElement
    face.getBoundingClientRect = () => rect(0, 0, 156, 156)
    face.dispatchEvent(pe('pointerdown', 78, 130, 7, 'touch')) // A, bottom
    face.dispatchEvent(pe('pointermove', 130, 78, 7, 'touch')) // slides to B
    face.dispatchEvent(pe('pointerup', 130, 78, 7, 'touch'))
    await nextTick()
    expect(w.emitted('press')!.map((e) => e[0])).toEqual(['a', 'b'])
    expect(w.emitted('release')!.map((e) => e[0])).toEqual(['a', 'b'])
  })

  it('reads the stick with a dead zone and recenters on release', async () => {
    const w = mount(MVirtualGamepad, { props: { deadZone: 0.2 }, attachTo: document.body })
    mounted = w
    const stick = w.get('[data-stick="left"]').element as HTMLElement
    stick.getBoundingClientRect = () => rect(0, 0, 128, 128)
    stick.dispatchEvent(pe('pointerdown', 70, 64, 3, 'touch')) // inside the dead zone
    expect(w.emitted('stick')).toBeUndefined()
    stick.dispatchEvent(pe('pointermove', 128, 64, 3, 'touch')) // full right
    const v = (w.emitted('stick')!.at(-1)![0] as { value: { x: number; y: number; magnitude: number } }).value
    expect(v).toMatchObject({ x: 1, y: 0, magnitude: 1, angle: 0 })
    stick.dispatchEvent(pe('pointerup', 128, 64, 3, 'touch'))
    expect((w.emitted('stick')!.at(-1)![0] as { value: { x: number } }).value.x).toBe(0)
  })

  it('works from the keyboard', async () => {
    const w = mount(MVirtualGamepad, { props: { left: 'dpad' } })
    mounted = w
    await w.get('[data-button="up"]').trigger('keydown', { key: ' ' })
    await w.get('[data-button="up"]').trigger('keyup', { key: ' ' })
    expect(w.emitted('press')![0]).toEqual(['up'])
    expect(w.emitted('release')![0]).toEqual(['up'])
    expect(w.get('[data-button="start"]').text()).toBe('Start')
  })
})
