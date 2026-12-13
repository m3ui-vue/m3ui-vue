import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MLeaderboard from '../components/MLeaderboard.vue'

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

// ── MLeaderboard ──────────────────────────────────────────────────────────

describe('MLeaderboard', () => {
  const entries = [
    { id: 1, name: 'Ana', score: 900 },
    { id: 2, name: 'Bo', score: 1200 },
    { id: 3, name: 'Cy', score: 900 },
    { id: 4, name: 'Di', score: 300 },
  ]

  it('sorts by score with shared ranks, medals and the current player', () => {
    const w = mount(MLeaderboard, { props: { entries, currentId: 4 } })
    mounted = w
    const rows = w.findAll('li[data-id]')
    expect(rows.map((r) => r.attributes('data-id'))).toEqual(['2', '1', '3', '4'])
    expect(rows.map((r) => r.get('[aria-label]').attributes('aria-label'))).toEqual([
      '1. Bo, 1,200', '2. Ana, 900', '2. Cy, 900', '4. Di, 300, You',
    ])
    expect(rows[3]!.attributes('data-current')).toBe('true')
  })

  it('puts the top three on a podium and out of the list', () => {
    const w = mount(MLeaderboard, { props: { entries, podium: true } })
    mounted = w
    expect(w.findAll('[data-podium] li').map((l) => l.attributes('data-rank'))).toEqual(['2', '1', '2'])
    expect(w.findAll('li[data-id]').map((r) => r.attributes('data-id'))).toEqual(['4'])
  })

  it('shows how many places players moved', async () => {
    const w = mount(MLeaderboard, { props: { entries } })
    mounted = w
    await w.setProps({ entries: entries.map((e) => (e.id === 4 ? { ...e, score: 1500 } : e)) })
    const di = w.get('li[data-id="4"]')
    expect(di.get('[data-change]').text()).toMatch(/3$/)
    expect(di.get('[aria-label]').attributes('aria-label')).toContain('up 3 places')
    expect(w.get('li[data-id="2"] [data-change]').text()).toMatch(/1$/)
  })

  it('switches periods', async () => {
    const w = mount(MLeaderboard, { props: { entries, periods: [{ value: 'week', label: 'Week' }, { value: 'all', label: 'All time' }], period: 'week' } })
    mounted = w
    const tabs = w.findAll('[role="tab"]')
    expect(tabs).toHaveLength(2)
    await tabs[1]!.trigger('click')
    expect(w.emitted('update:period')![0]).toEqual(['all'])
  })
})
