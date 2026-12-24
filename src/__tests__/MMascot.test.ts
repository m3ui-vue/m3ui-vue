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

  it('has the new moods, each with its own shape and extras', async () => {
    const w = mount(MMascot, { props: { mood: 'excited' } })
    expect(w.findComponent(MShape).props('shape')).toBe('Sunny')
    expect(w.findAll('.m3-mascot-sparkle')).toHaveLength(4)
    await w.setProps({ mood: 'love' })
    expect(w.findAll('.m3-mascot-heart')).toHaveLength(3)
    expect(w.find('.m3-mascot-blush').exists()).toBe(true)
    await w.setProps({ mood: 'sad' })
    expect(w.findComponent(MShape).props('shape')).toBe('Ghostish')
    expect(w.find('.m3-mascot-tear').exists()).toBe(true)
    await w.setProps({ mood: 'cry' })
    expect(w.findComponent(MShape).props('shape')).toBe('SoftBoom')
    expect(w.findAll('.m3-mascot-stream')).toHaveLength(4)
    expect(w.find('.m3-mascot-wail').exists()).toBe(true)
    await w.setProps({ mood: 'scared' })
    expect(w.find('.m3-mascot-sweat').exists()).toBe(true)
    await w.setProps({ mood: 'dizzy' })
    expect(w.findAll('.m3-mascot-spiral')).toHaveLength(2)
    expect(w.classes()).toContain('m3-mascot-dizzy')
  })

  it('listens to music with headphones on, and dances', async () => {
    const w = mount(MMascot, { props: { mood: 'music' } })
    expect(w.findComponent(MShape).props('shape')).toBe('Cookie12Sided')
    expect(w.findAll('.m3-mascot-cup')).toHaveLength(2)
    expect(w.findAll('.m3-mascot-note')).toHaveLength(4)
    // inside the body, so they move with it
    expect(w.get('.m3-mascot-body').find('.m3-mascot-band').exists()).toBe(true)
    await w.setProps({ mood: 'dance' })
    expect(w.findComponent(MShape).props('shape')).toBe('Clover8Leaf')
    expect(w.find('.m3-mascot-cup').exists()).toBe(false)
    expect(w.findAll('.m3-mascot-note')).toHaveLength(4)
    expect(w.classes()).toContain('m3-mascot-dance')
  })

  it('eyes, mouth and blush can be set apart from the mood', async () => {
    const w = mount(MMascot, { props: { mood: 'idle', eyes: 'star', mouth: 'tongue', blush: true } })
    expect(w.findAll('.m3-mascot-pop')).toHaveLength(2)
    expect(w.find('.m3-mascot-tongue').exists()).toBe(true)
    expect(w.find('.m3-mascot-blush').exists()).toBe(true)
    await w.setProps({ mood: 'happy', blush: false })
    expect(w.find('.m3-mascot-blush').exists()).toBe(false)
  })

  it('moves the mood\'s own mouth while talking, drawing nothing over it', async () => {
    const w = mount(MMascot)
    const mouth = w.get('.m3-mascot-mouth').html()
    expect(w.find('.m3-mascot-talk').exists()).toBe(false)
    const shapes = w.findAll('.m3-mascot-face ellipse, .m3-mascot-face path').length
    await w.setProps({ talking: true })
    expect(w.get('.m3-mascot-talk').html().replace(' m3-mascot-talk', '')).toBe(mouth)
    expect(w.findAll('.m3-mascot-face ellipse, .m3-mascot-face path')).toHaveLength(shapes)
  })

  it('plays the mood\'s entrance on a change', async () => {
    const w = mount(MMascot, { attachTo: document.body })
    const hopper = w.get('.m3-mascot-hopper')
    await w.setProps({ mood: 'angry' })
    expect(hopper.classes()).toContain('m3-mascot-shake')
    await w.setProps({ mood: 'happy' })
    expect(hopper.classes()).toContain('m3-mascot-hop')
    expect(hopper.classes()).not.toContain('m3-mascot-shake')
    w.unmount()
  })

  it('expresses a mood for a moment, then goes back quietly', async () => {
    vi.useFakeTimers()
    const w = mount(MMascot, { attachTo: document.body })
    const vm = w.vm as unknown as { express: (m: string, o?: object) => void; mood: string }
    vm.express('love', { duration: 1000, action: 'spin' })
    await nextTick()
    expect(w.findComponent(MShape).props('shape')).toBe('Heart')
    const hopper = w.get('.m3-mascot-hopper')
    expect(hopper.classes()).toContain('m3-mascot-spin')
    hopper.element.dispatchEvent(new Event('animationend'))
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(w.findComponent(MShape).props('shape')).toBe('Cookie9Sided')
    expect(hopper.classes()).not.toContain('m3-mascot-hop')
    w.unmount()
  })

  it('an extra\'s animation ending doesn\'t cut the action short', async () => {
    const w = mount(MMascot, { attachTo: document.body })
    await w.setProps({ mood: 'excited' })
    const hopper = w.get('.m3-mascot-hopper')
    expect(hopper.classes()).toContain('m3-mascot-jump')
    w.get('.m3-mascot-pop').element.dispatchEvent(new Event('animationend', { bubbles: true }))
    expect(hopper.classes()).toContain('m3-mascot-jump')
    w.unmount()
  })

  it('is a button that reacts to pokes when interactive', async () => {
    const w = mount(MMascot, { props: { interactive: true, label: 'Bambo' } })
    const body = w.get('[role="button"]')
    expect(body.attributes('tabindex')).toBe('0')
    expect(body.attributes('aria-label')).toBe('Bambo')
    await body.trigger('click')
    expect(w.emitted('poke')).toHaveLength(1)
    expect(w.findComponent(MShape).props('shape')).not.toBe('Cookie9Sided')
    await body.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('poke')).toHaveLength(2)
    const plain = mount(MMascot)
    await plain.get('.m3-mascot-body').trigger('click')
    expect(plain.emitted('poke')).toBeUndefined()
  })

  it('dozes off without activity and wakes with a start', async () => {
    vi.useFakeTimers()
    const w = mount(MMascot, { props: { sleepAfter: 5000 } })
    vi.advanceTimersByTime(4900)
    await nextTick()
    expect(w.find('.m3-mascot-z').exists()).toBe(false)
    vi.advanceTimersByTime(200)
    await nextTick()
    expect(w.emitted('doze')).toHaveLength(1)
    expect(w.findAll('.m3-mascot-z')).toHaveLength(3)
    window.dispatchEvent(new Event('keydown'))
    await nextTick()
    expect(w.emitted('wake')).toHaveLength(1)
    expect(w.findComponent(MShape).props('shape')).toBe('SoftBurst')
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(w.findComponent(MShape).props('shape')).toBe('Cookie9Sided')
    w.unmount()
  })

  it('has beats of its own when lively', async () => {
    vi.useFakeTimers()
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.35)
    const w = mount(MMascot, { props: { lively: true, blink: false } })
    vi.advanceTimersByTime(3500 + 0.35 * 5000 + 10)
    await nextTick()
    // r = 0.35: a wink
    expect(w.findAll('.m3-mascot-eye')).toHaveLength(1)
    vi.advanceTimersByTime(500)
    await nextTick()
    expect(w.findAll('.m3-mascot-eye')).toHaveLength(2)
    random.mockRestore()
    w.unmount()
  })
})
