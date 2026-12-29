import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MWatermark from '../components/MWatermark.vue'
import { watermarkSvg } from '../composables/_watermark'

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

const make = (props: Record<string, unknown> = {}) => {
  w = mount(MWatermark, { props: { text: 'Draft', ...props } as never, slots: { default: '<p>Content</p>' }, attachTo: document.body })
  return w
}
const layer = () => document.querySelector<HTMLElement>('.m3-watermark__layer')!
const settle = async () => { await nextTick(); await new Promise((r) => setTimeout(r, 5)) }

describe('MWatermark', () => {
  it('draws the text over the content, out of the way of clicks, selection and screen readers', () => {
    make({ text: ['Confidential', 'ana@example.org'] })
    expect(w!.find('p').text()).toBe('Content')
    expect(layer().getAttribute('aria-hidden')).toBe('true')
    const style = layer().getAttribute('style')!
    expect(style).toMatch(/pointer-events:\s*none/)
    expect(style).toMatch(/user-select:\s*none/)
    expect(layer().innerHTML).toContain('Confidential')
    expect(layer().innerHTML).toContain('ana@example.org')
  })

  it('takes a role or a CSS color, opacity, angle, gap and offset', async () => {
    make({ color: 'error', opacity: 3, rotate: 30, offset: [5, 10] })
    expect(layer().getAttribute('style')).toContain('var(--color-error)')
    expect(layer().getAttribute('style')).toMatch(/opacity:\s*1\b/)
    expect(layer().innerHTML).toContain('translate(5 10) rotate(30)')
    await w!.setProps({ color: '#123456' } as never)
    expect(layer().getAttribute('style')).toContain('#123456')
  })

  it('escapes the text and draws nothing without one', async () => {
    make({ text: '<img src=x onerror=alert(1)> & "co"' })
    expect(layer().querySelector('img')).toBeNull()
    expect(layer().textContent).toContain('<img src=x onerror=alert(1)> & "co"')
    await w!.setProps({ text: '  ' } as never)
    expect(layer().innerHTML).toBe('')
  })

  it('covers the page with fullscreen, and leaves with the component', () => {
    make({ fullscreen: true })
    expect(w!.element.contains(layer())).toBe(false)
    expect(layer().getAttribute('style')).toMatch(/position:\s*fixed/)
    w!.unmount()
    w = undefined
    expect(layer()).toBeNull()
  })

  it.each([false, true])('comes back when removed, hidden or edited (fullscreen: %s)', async (fullscreen) => {
    make({ protect: true, fullscreen })
    await settle()
    const el = layer()
    const style = el.getAttribute('style')
    const html = el.innerHTML
    const attacks = [
      () => el.remove(),
      () => el.setAttribute('style', 'display:none'),
      () => el.removeAttribute('style'),
      () => el.setAttribute('hidden', ''),
      () => { el.className = 'x' },
      () => { el.innerHTML = '' },
      () => el.querySelector('pattern')!.remove(),
    ]
    for (const [i, attack] of attacks.entries()) {
      attack()
      await settle()
      expect(layer(), `attack ${i}`).toBe(el)
      expect(el.getAttribute('style')).toBe(style)
      expect(el.hasAttribute('hidden')).toBe(false)
      expect(el.innerHTML).toBe(html)
      expect(w!.emitted('tamper')).toHaveLength(i + 1)
    }
  })

  it('is not alarmed by its own changes or by its neighbours', async () => {
    make({ protect: true })
    await settle()
    await w!.setProps({ text: 'Final', opacity: 0.3 } as never)
    await settle()
    w!.element.appendChild(document.createElement('i'))
    await settle()
    expect(w!.emitted('tamper')).toBeUndefined()
    layer().remove()
    await settle()
    expect(layer().innerHTML).toContain('Final')
  })

  it('stays gone without protect, and stops guarding when it is turned off', async () => {
    make({ protect: true })
    await settle()
    await w!.setProps({ protect: false } as never)
    layer().remove()
    await settle()
    expect(layer()).toBeNull()
    expect(w!.emitted('tamper')).toBeUndefined()
  })

  it('does not hang the page against something that keeps removing it', async () => {
    make({ protect: true })
    await settle()
    const el = layer()
    const enemy = new MutationObserver(() => el.remove())
    enemy.observe(w!.element, { childList: true })
    el.remove()
    await settle()
    expect(w!.emitted('tamper')!.length).toBeLessThanOrEqual(20)
    enemy.disconnect()
  })
})

describe('watermarkSvg', () => {
  const tile = {
    id: 'a', lines: ['One', 'Two'], textWidth: 100, fontSize: 10, lineHeight: 14, imageWidth: 40, imageHeight: 20,
    gap: [50, 30] as [number, number], offset: [0, 0] as [number, number], rotate: 0, stagger: false,
  }
  it('sizes the tile by its content and the gap', () => {
    expect(watermarkSvg(tile)).toContain('width="150" height="58"')
    // Staggered rows need two, and the shifted mark is drawn across the seam
    const two = watermarkSvg({ ...tile, stagger: true })
    expect(two).toContain('width="150" height="116"')
    expect(two.match(/>One</g)).toHaveLength(3)
  })
  it('draws an image, alone or above the text, and survives odd numbers', () => {
    const img = watermarkSvg({ ...tile, lines: [], image: 'a.png?x=1&y="2"' })
    expect(img).toContain('href="a.png?x=1&amp;y=&quot;2&quot;"')
    expect(img).toContain('width="90" height="50"')
    expect(watermarkSvg({ ...tile, image: 'a.png' })).toContain('height="83"')
    expect(watermarkSvg({ ...tile, gap: [-500, -500], textWidth: NaN, rotate: Infinity })).not.toMatch(/NaN|Infinity/)
  })
})
