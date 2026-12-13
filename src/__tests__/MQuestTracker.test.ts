import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MQuestTracker, { type Quest } from '../components/MQuestTracker.vue'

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

// ── MQuestTracker ─────────────────────────────────────────────────────────

const QUEST: Quest = {
  id: 'q1', title: 'Clear the mine', icon: 'hardware',
  objectives: [
    { id: 'a', label: 'Light the lamps', done: false },
    { id: 'b', label: 'Slay rats', current: 2, target: 5 },
    { id: 'c', label: 'Find the map', optional: true },
  ],
  rewards: [{ label: '250 XP', icon: 'star' }],
}

describe('MQuestTracker', () => {
  it('shows progress over required objectives, rewards, and collapses', async () => {
    const w = mount(MQuestTracker, { props: { quests: [QUEST] } })
    mounted = w
    expect(w.text()).toContain('0 of 2 objectives')
    expect(w.get('[data-objective="b"] [data-count]').text()).toBe('2 / 5')
    expect(w.text()).toContain('250 XP')
    const header = w.get('button[aria-expanded]')
    expect(header.attributes('aria-expanded')).toBe('true')
    await header.trigger('click')
    expect(header.attributes('aria-expanded')).toBe('false')
    expect(w.emitted('update:expanded')![0]).toEqual([[]])
  })

  it('edits objectives and celebrates completion once', async () => {
    const quests = ref([QUEST])
    const w = mount({
      setup: () => () => h(MQuestTracker, { quests: quests.value, editable: true, 'onUpdate:quests': (v: Quest[]) => (quests.value = v) }),
    })
    mounted = w
    const t = w.findComponent(MQuestTracker)
    await w.get('[data-objective="a"] [role="checkbox"]').trigger('click')
    expect(quests.value[0]!.objectives[0]!.done).toBe(true)
    for (let i = 0; i < 3; i++) await w.get('[data-objective="b"] [data-step-up]').trigger('click')
    expect(quests.value[0]!.objectives[1]!.current).toBe(5)
    await nextTick()
    expect(t.emitted('complete')).toHaveLength(1)
    expect(w.get('[data-quest="q1"]').attributes('data-complete')).toBe('true')
    expect(w.text()).toContain('Quest complete')
  })
})
