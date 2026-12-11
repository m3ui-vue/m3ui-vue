import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MExperienceBar from '../components/MExperienceBar.vue'
import { M3_LOCALE_KEY } from '../composables/useLocale'
import { esLocale } from '../locales'

const fill = (w: ReturnType<typeof mount>) => parseFloat((w.get('[data-xp-fill]').element as HTMLElement).style.width)
const finishAnimations = (w: ReturnType<typeof mount>) =>
  [w.element, ...w.element.querySelectorAll('*')].forEach((el) => (el as HTMLElement).getAnimations?.().forEach((a) => a.playState !== 'finished' && a.finish()))

afterEach(() => {
  vi.useRealTimers()
  delete document.documentElement.dataset.m3Motion
})

describe('MExperienceBar', () => {
  it('shows level, progress and a meter', async () => {
    const w = mount(MExperienceBar, { props: { xp: 30, level: 4, xpForLevel: 120 }, attachTo: document.body })
    await w.vm.$nextTick()
    expect(w.get('[data-xp-level]').text()).toBe('4')
    expect(w.text()).toContain('Level 4')
    expect(w.get('[data-xp-progress]').text()).toBe('30 / 120 XP')
    expect(fill(w)).toBe(25)
    const m = w.get('[role="meter"]')
    expect(m.attributes('aria-valuenow')).toBe('30')
    expect(m.attributes('aria-valuemax')).toBe('120')
    expect(m.attributes('aria-valuetext')).toBe('Level 4, 30 / 120 XP')
    w.unmount()
  })

  it('takes a function of the level and carries surplus XP over', () => {
    const w = mount(MExperienceBar, { props: { xp: 250, level: 1, xpForLevel: (l: number) => l * 100 } })
    // 250 - 100 (level 1) = 150 - 200 (level 2) doesn't fit: level 2 with 150
    expect(w.get('[data-xp-level]').text()).toBe('2')
    expect(w.get('[role="meter"]').attributes('aria-valuetext')).toBe('Level 2, 150 / 200 XP')
  })

  it('fills up, bursts, resets and continues across several levels, emitting each', async () => {
    vi.useFakeTimers()
    const w = mount(MExperienceBar, { props: { xp: 80, level: 1, xpForLevel: 100 }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ xp: 30, level: 3 })
    // Still level 1, filling toward full
    await vi.advanceTimersByTimeAsync(16)
    expect(w.get('[data-xp-level]').text()).toBe('1')
    expect(w.get('[role="meter"]').attributes('data-leveling-up')).toBe('true')
    for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(100); finishAnimations(w) }
    expect(w.emitted('level-up')).toEqual([[2], [3]])
    expect(w.get('[data-xp-level]').text()).toBe('3')
    expect(fill(w)).toBe(30)
    expect(w.get('[role="meter"]').attributes('data-leveling-up')).toBeUndefined()
    expect(w.text()).toContain('Level up! Level 3')
    w.unmount()
  })

  it('writes the carried-over level and XP back through v-model, and keeps animating', async () => {
    vi.useFakeTimers()
    const w = mount(MExperienceBar, {
      props: {
        xp: 80, level: 1, xpForLevel: 100,
        'onUpdate:level': (l: number) => w.setProps({ level: l }),
        'onUpdate:xp': (x: number) => w.setProps({ xp: x }),
      },
      attachTo: document.body,
    })
    await w.vm.$nextTick()
    expect(w.emitted('update:level')).toBeUndefined()
    await w.setProps({ xp: 80 + 150 })
    await w.vm.$nextTick()
    expect(w.emitted('update:level')).toEqual([[3]])
    expect(w.emitted('update:xp')).toEqual([[30]])
    expect(w.props('level')).toBe(3)
    expect(w.props('xp')).toBe(30)
    // The parent writing the values back doesn't cut the ceremony short
    for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(100); finishAnimations(w) }
    expect(w.emitted('level-up')).toEqual([[2], [3]])
    expect(w.get('[data-xp-level]').text()).toBe('3')
    expect(fill(w)).toBe(30)
    expect(w.emitted('update:level')).toHaveLength(1)
    w.unmount()
  })

  it('passes extra levels at once past maxAnimatedLevels', async () => {
    vi.useFakeTimers()
    const w = mount(MExperienceBar, { props: { xp: 0, level: 1, maxAnimatedLevels: 1 }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ level: 5, xp: 10 })
    expect(w.emitted('level-up')).toEqual([[2], [3], [4]])
    for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(100); finishAnimations(w) }
    expect(w.emitted('level-up')).toEqual([[2], [3], [4], [5]])
    expect(fill(w)).toBe(10)
    w.unmount()
  })

  it('jumps (and still emits) under reduced motion', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const w = mount(MExperienceBar, { props: { xp: 50, level: 1 }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ xp: 120 })
    expect(w.emitted('level-up')).toEqual([[2]])
    expect(w.get('[data-xp-level]').text()).toBe('2')
    expect(fill(w)).toBe(20)
    w.unmount()
  })

  it('drops to a lower level without ceremony', async () => {
    const w = mount(MExperienceBar, { props: { xp: 50, level: 5 }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ level: 1, xp: 10 })
    expect(w.emitted('level-up')).toBeUndefined()
    expect(w.get('[data-xp-level]').text()).toBe('1')
    expect(fill(w)).toBe(10)
    w.unmount()
  })

  it('takes a custom badge and the app language', () => {
    const w = mount(MExperienceBar, {
      props: { xp: 1500, level: 12, xpForLevel: 2000 },
      slots: { badge: '<b class="my-badge">L{{ params.level }}</b>' },
      global: { provide: { [M3_LOCALE_KEY as symbol]: esLocale } },
    })
    expect(w.get('.my-badge').text()).toBe('L12')
    expect(w.text()).toContain('Nivel 12')
    expect(w.get('[role="meter"]').attributes('aria-label')).toBe('Experiencia')
  })
})
