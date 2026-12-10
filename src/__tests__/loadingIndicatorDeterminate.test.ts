import { describe, it, expect } from 'vitest'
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
