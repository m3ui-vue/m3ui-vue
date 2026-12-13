import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MSkillTree, { type SkillTreeNode } from '../components/MSkillTree.vue'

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

// ── MSkillTree ────────────────────────────────────────────────────────────

const NODES: SkillTreeNode[] = [
  { id: 'root', label: 'Spark', x: 1, y: 0 },
  { id: 'fire', label: 'Fireball', x: 0, y: 1, requires: ['root'], cost: 2 },
  { id: 'ice', label: 'Frost', x: 2, y: 1, requires: ['root'], maxRank: 3 },
  { id: 'storm', label: 'Storm', x: 1, y: 2, requires: ['fire', 'ice'] },
]

function tree(props: Record<string, unknown> = {}) {
  const ranks = ref<Record<string, number>>((props.modelValue as Record<string, number>) ?? {})
  const points = ref<number>((props.points as number) ?? 3)
  const w = mount({
    setup: () => () => h(MSkillTree, {
      nodes: NODES, zoomable: false, ...props,
      modelValue: ranks.value, points: points.value,
      'onUpdate:modelValue': (v: Record<string, number>) => (ranks.value = v),
      'onUpdate:points': (v: number) => (points.value = v),
    }),
  }, { attachTo: document.body })
  mounted = w
  return { w, t: w.findComponent(MSkillTree), ranks, points }
}
const node = (w: VueWrapper, id: string) => w.get(`[data-node="${id}"]`)

describe('MSkillTree', () => {
  it('derives locked / available / unlocked states and lights edges', async () => {
    const { w } = tree({ modelValue: { root: 1 } })
    expect(node(w, 'root').attributes('data-state')).toBe('maxed')
    expect(node(w, 'fire').attributes('data-state')).toBe('available')
    expect(node(w, 'storm').attributes('data-state')).toBe('locked')
    expect(node(w, 'storm').get('button').attributes('aria-label')).toContain('Requires Fireball, Frost')
    expect(w.find('[data-edge="root>fire"]').attributes('data-lit')).toBeUndefined()
  })

  it('spends points on an available node and refuses locked ones', async () => {
    const { w, t, ranks, points } = tree({ modelValue: { root: 1 } })
    await node(w, 'fire').get('button').trigger('click')
    expect(ranks.value).toEqual({ root: 1, fire: 1 })
    expect(points.value).toBe(1)
    expect(t.emitted('unlock')![0]![0]).toMatchObject({ node: { id: 'fire' }, rank: 1 })
    await nextTick()
    expect(w.get('[data-edge="root>fire"]').attributes('data-lit')).toBe('true')
    await node(w, 'storm').get('button').trigger('click')
    expect(t.emitted('reject')![0]![0]).toMatchObject({ node: { id: 'storm' }, reason: 'locked' })
    // Frost has ranks: 1 point left buys one, then there are none
    await node(w, 'ice').get('button').trigger('click')
    expect(ranks.value.ice).toBe(1)
    expect(node(w, 'ice').get('[data-rank]').text()).toBe('1/3')
    await node(w, 'ice').get('button').trigger('click')
    expect(t.emitted('reject')![1]![0]).toMatchObject({ reason: 'points' })
  })

  it('refunds only nodes nothing depends on', async () => {
    const { w, ranks, points } = tree({ modelValue: { root: 1, fire: 1 }, points: 0, refundable: true })
    await node(w, 'root').get('button').trigger('keydown', { key: 'Delete' })
    expect(ranks.value).toEqual({ root: 1, fire: 1 })
    await node(w, 'fire').get('button').trigger('keydown', { key: 'Delete' })
    expect(ranks.value).toEqual({ root: 1 })
    expect(points.value).toBe(2)
  })

  it('moves focus to the nearest node with the arrows', async () => {
    const { w } = tree({ modelValue: { root: 1 } })
    const root = node(w, 'root').get('button')
    ;(root.element as HTMLElement).focus()
    await root.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement?.closest('[data-node]')?.getAttribute('data-node')).toMatch(/fire|ice/)
    await (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement?.closest('[data-node]')?.getAttribute('data-node')).toBe('storm')
  })
})
