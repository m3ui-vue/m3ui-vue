import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MLoadingIndicator from '../components/MLoadingIndicator.vue'

// Compose's determinate LoadingIndicator(progress): a progressbar, a circle morphing into the soft burst as it
// turns counterclockwise up to 180°
const settle = async () => {
  for (let i = 0; i < 300; i++) await new Promise((r) => setTimeout(r, 16))
}

describe('MLoadingIndicator determinate', () => {
  it('is a progressbar with its value', () => {
    const w = mount(MLoadingIndicator, { props: { progress: 0.42 } })
    const root = w.find('span')
    expect(root.attributes('role')).toBe('progressbar')
    expect(root.attributes('aria-valuenow')).toBe('42')
    expect(root.attributes('aria-valuemax')).toBe('100')
  })
  it('coerces the progress into 0..1', () => {
    expect(mount(MLoadingIndicator, { props: { progress: 3 } }).find('span').attributes('aria-valuenow')).toBe('100')
    expect(mount(MLoadingIndicator, { props: { progress: -1 } }).find('span').attributes('aria-valuenow')).toBe('0')
  })
  it('stays a status without progress', () => {
    expect(mount(MLoadingIndicator).find('span').attributes('role')).toBe('status')
  })
  it('turns counterclockwise with the progress, a circle at 0', async () => {
    const w = mount(MLoadingIndicator, { props: { progress: 0 }, attachTo: document.body })
    await nextTick()
    const svg = w.find('svg').element as SVGElement
    expect(svg.style.transform).toBe('rotate(0.00deg)')
    await w.setProps({ progress: 1 })
    await settle()
    expect(svg.style.transform).toBe('rotate(-180.00deg)')
    w.unmount()
  }, 15000)
})

// LoadingIndicator.kt: LoadingIndicator(progress, polygons) / LoadingIndicator(polygons) morph through any shapes
describe('MLoadingIndicator shapes', () => {
  const pathD = (w: ReturnType<typeof mount>) => w.find('path').attributes('d')
  const mountDet = (props: Record<string, unknown>) =>
    mount(MLoadingIndicator, { props: { animateProgress: false, ...props }, attachTo: document.body })

  it('draws its own shape sequence for a progress, first shape at 0 and last at 1', async () => {
    const plain = mountDet({ progress: 0 })
    await nextTick()
    const circle = pathD(plain)
    plain.unmount()
    const w = mountDet({ progress: 0, shapes: ['Square', 'Heart'] })
    await vi.waitFor(() => expect(pathD(w)).not.toBe(circle))
    const square = pathD(w)
    await w.setProps({ progress: 1 })
    expect(pathD(w)).not.toBe(square)
    w.unmount()
  })

  // The sampled stand-in outlines are 120 points (one curve each); the real polygons are their own cubics
  const curves = (w: ReturnType<typeof mount>) => (pathD(w) ?? '').split('C').length - 1

  it('loops through its own shapes without a progress', async () => {
    const w = mount(MLoadingIndicator, { props: { shapes: ['Triangle', 'Diamond', 'Flower'] }, attachTo: document.body })
    await vi.waitFor(() => expect(curves(w)).toBeGreaterThan(0))
    await vi.waitFor(() => expect(curves(w)).not.toBe(120))
    w.unmount()
  })

  // LoadingIndicatorDefaults.IndeterminateIndicatorPolygons / DeterminateIndicatorPolygons are MaterialShapes
  it('draws its default loop from the real MaterialShapes polygons', async () => {
    const w = mount(MLoadingIndicator, { attachTo: document.body })
    await vi.waitFor(() => expect(curves(w)).toBeGreaterThan(0))
    await vi.waitFor(() => expect(curves(w)).not.toBe(120), { timeout: 2000 })
    w.unmount()
  })

  it('draws its default determinate circle-to-soft-burst from the real polygons', async () => {
    const w = mountDet({ progress: 0 })
    await vi.waitFor(() => expect(curves(w)).not.toBe(120))
    const circle = pathD(w)
    await w.setProps({ progress: 1 })
    expect(curves(w)).not.toBe(120)
    expect(pathD(w)).not.toBe(circle)
    w.unmount()
  })
})
