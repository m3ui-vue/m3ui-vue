import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MMascot from '../components/MMascot.vue'
import MShape from '../components/MShape.vue'

afterEach(() => {
  vi.useRealTimers()
  delete document.documentElement.dataset.m3Motion
})

describe('MMascot', () => {
  it('is decorative without a label and an image with one', () => {
    const plain = mount(MMascot)
    expect(plain.find('[role="img"]').exists()).toBe(false)
    const named = mount(MMascot, { props: { label: 'Bambo' } })
    expect(named.get('[role="img"]').attributes('aria-label')).toBe('Bambo')
  })

  it('takes the mood\'s body shape, or the one given', async () => {
    const w = mount(MMascot, { props: { mood: 'idle' } })
    expect(w.findComponent(MShape).props('shape')).toBe('Cookie9Sided')
    await w.setProps({ mood: 'happy' })
    expect(w.findComponent(MShape).props('shape')).toBe('Heart')
    expect(w.find('.m3-mascot-blush').exists()).toBe(true)
    await w.setProps({ mood: 'surprised' })
    expect(w.findComponent(MShape).props('shape')).toBe('SoftBurst')
    await w.setProps({ shape: 'Gem' })
    expect(w.findComponent(MShape).props('shape')).toBe('Gem')
  })

  it('floats z\'s asleep and dots while thinking', async () => {
    const w = mount(MMascot, { props: { mood: 'sleeping' } })
    expect(w.findAll('.m3-mascot-z')).toHaveLength(3)
    await w.setProps({ mood: 'thinking' })
    expect(w.find('.m3-mascot-z').exists()).toBe(false)
    expect(w.findAll('.m3-mascot-dot')).toHaveLength(3)
  })

  it('shows the bubble only while its slot renders something', async () => {
    const w = mount(MMascot, { slots: { bubble: () => null } })
    expect(w.find('.m3-mascot-bubble').exists()).toBe(false)
    const w2 = mount(MMascot, { slots: { bubble: () => 'Hi there!' } })
    expect(w2.get('.m3-mascot-bubble').text()).toBe('Hi there!')
    expect(w2.get('.m3-mascot-bubble').attributes('aria-live')).toBe('polite')
  })

  it('looks toward the pointer', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 1 })
    const w = mount(MMascot, { props: { size: 100 }, attachTo: document.body })
    w.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON() {} }) as DOMRect
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 1000, clientY: 50 }))
    await nextTick()
    const eyes = w.findAll('svg g g').at(-1)!
    expect(eyes.attributes('transform')).toBe('translate(4.00 0.00)')
    raf.mockRestore()
    w.unmount()
  })

  it('a fixed look wins over the pointer', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const w = mount(MMascot, { props: { look: [-1, 1] } })
    await nextTick()
    const groups = w.findAll('svg > g')
    expect(groups[0]!.attributes('transform')).toBe('translate(-3.00 3.00)')
  })

  it('blinks now and then with open eyes', async () => {
    vi.useFakeTimers()
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    const w = mount(MMascot)
    vi.advanceTimersByTime(2510)
    await nextTick()
    expect(w.find('.m3-mascot-eye-shut').exists()).toBe(true)
    vi.advanceTimersByTime(200)
    await nextTick()
    expect(w.find('.m3-mascot-eye-shut').exists()).toBe(false)
    random.mockRestore()
    w.unmount()
  })
})
