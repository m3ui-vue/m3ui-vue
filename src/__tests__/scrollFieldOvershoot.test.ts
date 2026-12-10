import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MScrollField from '../components/MScrollField.vue'

// ScrollFieldDefaults.overshootSelectionAnimationSpec (spring 0.4 / StiffnessMediumLow): the newly selected item's
// style lerps past displayLargeEmphasized (57px) before settling; the default FastSpatial spring barely does
async function peak(overshoot: boolean) {
  const w = mount(MScrollField, { props: { modelValue: 3, count: 10, overshoot }, attachTo: document.body })
  await w.setProps({ modelValue: 4 })
  let max = 0
  const end = performance.now() + 900
  while (performance.now() < end) {
    await new Promise((r) => requestAnimationFrame(r))
    for (const el of w.element.querySelectorAll<HTMLElement>('[aria-hidden] > span, span')) {
      if (el.textContent?.trim() === '04') max = Math.max(max, parseFloat(el.style.fontSize) || 0)
    }
  }
  const final = [...w.element.querySelectorAll<HTMLElement>('span')].find((e) => e.textContent?.trim() === '04' && e.style.fontSize)
  w.unmount()
  return { max, final: parseFloat(final!.style.fontSize) }
}

describe('MScrollField overshoot', () => {
  it('grows the selected item past its selected size, then settles at 57px', async () => {
    const { max, final } = await peak(true)
    expect(max).toBeGreaterThan(58.5)
    expect(final).toBeCloseTo(57, 0)
  })
  it('stays within the selected size by default', async () => {
    const { max } = await peak(false)
    expect(max).toBeLessThan(58)
  })
})
