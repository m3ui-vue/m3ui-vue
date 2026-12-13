import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MGitGraph from '../components/MGitGraph.vue'
import type { GitCommit } from '../components/MGitGraph.vue'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(360)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const history: GitCommit[] = [
  { hash: 'm000000001', parents: ['b000000001', 'f000000001'], message: 'Merge branch feature\n\nlong body', author: 'Ada', date: new Date(2026, 0, 3), refs: [{ name: 'main', type: 'head' }, { name: 'origin/main', type: 'remote' }] },
  { hash: 'f000000001', parents: ['a000000001'], message: 'Add the feature', author: 'Grace', date: new Date(2026, 0, 2), refs: ['feature'] },
  { hash: 'b000000001', parents: ['a000000001'], message: 'Fix the build', author: 'Ada', date: new Date(2026, 0, 2) },
  { hash: 'a000000001', message: 'Initial commit', author: 'Linus', date: new Date(2026, 0, 1), refs: [{ name: 'v1.0.0', type: 'tag' }] },
]

async function setup(props: Record<string, unknown> = {}) {
  const w = mount(MGitGraph, { props: { commits: history, ...props }, attachTo: document.body })
  await nextTick()
  return w
}

describe('MGitGraph', () => {
  it('renders a row per commit with its first line, refs, short hash and lanes', async () => {
    const w = await setup()
    const rows = w.findAll('[role="option"]')
    expect(rows).toHaveLength(4)
    expect(rows[0]!.text()).toContain('Merge branch feature')
    expect(rows[0]!.text()).not.toContain('long body')
    expect(rows[0]!.find('[data-git-hash]').text()).toBe('m000000')
    expect(rows[0]!.findAll('[data-ref-type]').map((r) => r.attributes('data-ref-type'))).toEqual(['head', 'remote'])
    expect(rows[1]!.find('[data-ref-type]').attributes('data-ref-type')).toBe('branch')
    expect(rows[3]!.find('[data-ref-type]').attributes('data-ref-type')).toBe('tag')
    // The merge row draws two lines down; its node is hollow
    expect(rows[0]!.findAll('path')).toHaveLength(2)
    expect(rows[0]!.find('circle').attributes('fill')).toBe('var(--color-surface)')
  })

  it('formats dates with Intl in the given format', async () => {
    const w = await setup({ dateFormat: { year: 'numeric', month: '2-digit', day: '2-digit' } })
    const expected = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(2026, 0, 1))
    expect(w.findAll('[data-git-date]')[3]!.text()).toBe(expected)
  })

  it('writes relative dates', async () => {
    const w = await setup({ commits: [{ hash: 'x', message: 'x', date: Date.now() - 3 * 86400000 }], dateFormat: 'relative' })
    expect(w.find('[data-git-date]').text()).toBe('3 days ago')
  })

  it('selects on click and with the keys, and activates with Enter', async () => {
    const w = await setup()
    await w.findAll('[role="option"]')[1]!.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['f000000001'])
    await w.setProps({ modelValue: 'f000000001' })
    const list = w.find('[role="listbox"]')
    await list.trigger('keydown', { key: 'ArrowDown' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['b000000001'])
    await list.trigger('keydown', { key: 'End' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['a000000001'])
    await list.trigger('keydown', { key: 'Enter' })
    expect((w.emitted('activate')![0]![0] as GitCommit).hash).toBe('f000000001')
    expect(list.attributes('aria-activedescendant')).toBe(w.findAll('[role="option"]')[1]!.attributes('id'))
  })

  it('emits refClick without selecting the row', async () => {
    const w = await setup()
    await w.find('[data-ref-type="tag"]').trigger('click')
    expect((w.emitted('refClick')![0]![0] as { name: string }).name).toBe('v1.0.0')
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('renders only the rows in view of a long history', async () => {
    const commits: GitCommit[] = Array.from({ length: 5000 }, (_, i) => ({
      hash: `h${i}`,
      parents: i < 4999 ? [`h${i + 1}`] : [],
      message: `Commit ${i}`,
    }))
    const w = await setup({ commits })
    const n = w.findAll('[role="option"]').length
    expect(n).toBeGreaterThan(5)
    expect(n).toBeLessThan(40)
    const el = w.find('[role="listbox"]').element as HTMLElement
    el.scrollTop = 36 * 2500
    await w.find('[role="listbox"]').trigger('scroll')
    expect(w.text()).toContain('Commit 2500')
    expect(w.text()).not.toContain('Commit 0 ')
  })

  it('shows the empty state', async () => {
    const w = await setup({ commits: [] })
    expect(w.text()).toContain('No commits yet')
  })
})
