import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MAchievementCard from '../components/MAchievementCard.vue'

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

// ── MAchievementCard ──────────────────────────────────────────────────────

describe('MAchievementCard', () => {
  it('hides a secret until unlocked, then celebrates once', async () => {
    const w = mount(MAchievementCard, { props: { title: 'Dragonslayer', description: 'Defeat the wyrm', secret: true, rarity: 'legendary', celebrate: false } })
    mounted = w
    expect(w.text()).toContain('Secret achievement')
    expect(w.text()).not.toContain('Dragonslayer')
    expect(w.find('[data-lock]').exists()).toBe(true)
    await w.setProps({ unlocked: true, unlockedAt: '2026-03-04T12:00:00Z' })
    expect(w.emitted('unlock')).toHaveLength(1)
    expect(w.text()).toContain('Dragonslayer')
    expect(w.text()).toContain('Legendary')
    expect(w.attributes('aria-label')).toContain('Unlocked')
    expect(w.find('[data-lock]').exists()).toBe(false)
  })

  it('shows progress while locked', () => {
    const w = mount(MAchievementCard, { props: { title: 'Collector', progress: 7, target: 20, points: 50 } })
    mounted = w
    expect(w.text()).toContain('7 / 20')
    expect(w.get('[data-progress]').attributes('style')).toContain('width: 35%')
    expect(w.attributes('aria-label')).toContain('50 points')
  })
})
