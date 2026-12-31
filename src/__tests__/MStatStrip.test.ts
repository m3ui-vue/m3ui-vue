import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MShapeIcon from '../components/MShapeIcon.vue'
import MStatStrip from '../components/MStatStrip.vue'
import MStatStripItem from '../components/MStatStripItem.vue'

afterEach(() => vi.restoreAllMocks())

const strip = async (n: number, width: number, props = {}) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
  const w = mount(MStatStrip, { props, slots: { default: () => Array.from({ length: n }, (_, i) => h(MStatStripItem, { value: i, label: `L${i}`, animated: false })) } })
  await nextTick()
  return w
}

describe('MStatStrip', () => {
  it('one row while the pieces fit, then fewer columns', async () => {
    expect((await strip(4, 800)).attributes('data-columns')).toBeUndefined()
    expect((await strip(4, 400)).attributes('data-columns')).toBe('2')
    expect((await strip(6, 700)).attributes('data-columns')).toBe('3')
    expect((await strip(5, 700)).attributes('data-columns')).toBe('2')
  })
  it('loading reaches every piece', async () => {
    const w = await strip(3, 800, { loading: true })
    expect(w.findAll('[aria-busy="true"]')).toHaveLength(3)
  })
  it('a piece is a button with a listener, a link with `to`, else plain', async () => {
    const onClick = vi.fn()
    const button = mount(MStatStripItem, { props: { value: 3, label: 'Apps', onClick } })
    await button.trigger('click')
    expect(button.element.tagName).toBe('BUTTON')
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(mount(MStatStripItem, { props: { value: 3, label: 'Apps', to: '/apps' } }).attributes('href')).toBe('/apps')
    expect(mount(MStatStripItem, { props: { value: 3, label: 'Apps' } }).element.tagName).toBe('DIV')
  })
})

describe('MShapeIcon', () => {
  const shape = (w: ReturnType<typeof mount>) => w.findComponent({ name: 'MShape' }).props('shape')
  it('morphs under the pointer and while selected; a finger does not hover', async () => {
    const w = mount(MShapeIcon, { props: { icon: 'database', shape: 'Pentagon', activeShape: 'Sunny' } })
    expect(shape(w)).toBe('Pentagon')
    w.element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }))
    await nextTick()
    expect(shape(w)).toBe('Pentagon')
    w.element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    await nextTick()
    expect(shape(w)).toBe('Sunny')
    w.element.dispatchEvent(new PointerEvent('pointerleave'))
    await w.setProps({ selected: true })
    expect(shape(w)).toBe('Sunny')
    await w.setProps({ activeShape: false })
    expect(shape(w)).toBe('Pentagon')
  })
  it('is hidden from screen readers unless it has a label', async () => {
    const w = mount(MShapeIcon, { props: { icon: 'x', color: 'tertiary', variant: 'filled' } })
    expect(w.attributes('aria-hidden')).toBe('true')
    expect(w.find('.bg-tertiary').exists()).toBe(true)
    await w.setProps({ label: 'Database' })
    expect(w.attributes('role')).toBe('img')
  })
})
