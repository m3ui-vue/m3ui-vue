import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MCharacterStats from '../components/MCharacterStats.vue'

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

// ── MCharacterStats ───────────────────────────────────────────────────────

describe('MCharacterStats', () => {
  it('draws bars and a radar and spends points', async () => {
    const stats = ref([
      { id: 'str', label: 'Strength', value: 10, max: 20, bonus: 2 },
      { id: 'dex', label: 'Dexterity', value: 20, max: 20 },
      { id: 'int', label: 'Intellect', value: 5, max: 20 },
    ])
    const points = ref(1)
    const w = mount({
      setup: () => () => h(MCharacterStats, {
        stats: stats.value, points: points.value, allocatable: true, display: 'both', name: 'Rhea',
        'onUpdate:stats': (v: typeof stats.value) => (stats.value = v),
        'onUpdate:points': (v: number) => (points.value = v),
      }),
    })
    mounted = w
    expect(w.find('[data-radar]').exists()).toBe(true)
    expect(w.get('[data-stat="str"] [role="meter"]').attributes('aria-valuetext')).toBe('Strength: 10 (+2) / 20')
    expect(w.get('[data-stat="dex"] [data-stat-up]').attributes('disabled')).toBeDefined()
    await w.get('[data-stat="int"] [data-stat-up]').trigger('click')
    expect(stats.value[2]!.value).toBe(6)
    expect(points.value).toBe(0)
    expect(w.get('[data-stat="str"] [data-stat-up]').attributes('disabled')).toBeDefined()
  })
})
