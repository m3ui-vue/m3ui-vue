import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTestRunner from '../components/MTestRunner.vue'
import type { TestNode } from '../components/MTestRunner.vue'

const tests: TestNode[] = [
  {
    id: 'f1',
    name: 'cart.test.ts',
    kind: 'file',
    children: [
      { id: 't1', name: 'adds an item', status: 'passed', duration: 12 },
      {
        id: 't2',
        name: 'applies a coupon',
        status: 'failed',
        duration: 40,
        error: { message: 'expected 90 to be 80', expected: '{\n  "total": 80\n}', actual: '{\n  "total": 90\n}', stack: 'at cart.test.ts:12:5' },
      },
      { id: 's1', name: 'checkout', children: [{ id: 't3', name: 'pays', status: 'skipped' }, { id: 't4', name: 'ships', status: 'running' }] },
    ],
  },
  { id: 'f2', name: 'user.test.ts', kind: 'file', children: [{ id: 't5', name: 'signs in', status: 'passed', duration: 1500 }] },
]

afterEach(() => { document.body.innerHTML = '' })

const ids = (w: ReturnType<typeof mount>) => w.findAll('[role="treeitem"]').map((r) => r.attributes('data-test'))

describe('MTestRunner', () => {
  it('rolls group status and duration up from children and counts the leaves', () => {
    const w = mount(MTestRunner, { props: { tests } })
    expect(w.find('[data-test="f1"]').attributes('data-status')).toBe('failed')
    expect(w.find('[data-test="f2"]').attributes('data-status')).toBe('passed')
    expect(w.find('[data-test="f1"]').text()).toContain('52ms')
    expect(w.text()).toContain('4 of 5 done')
    expect(w.find('[role="progressbar"]').attributes('aria-valuemax')).toBe('5')
  })

  it('opens the top level and the way to each failure at first; groups toggle', async () => {
    const w = mount(MTestRunner, { props: { tests } })
    expect(ids(w)).toEqual(['f1', 't1', 't2', 's1', 'f2', 't5'])
    await w.find('[data-test="s1"] button').trigger('click')
    expect(ids(w)).toContain('t4')
    // The running test shows the loading indicator
    expect(w.find('[data-test="t4"] [role="progressbar"], [data-test="t4"] [aria-label="Running"]').exists()).toBe(true)
  })

  it('filters by status keeping the ancestors, and searches by name', async () => {
    const w = mount(MTestRunner, { props: { tests } })
    const failed = w.findAll('button').find((b) => b.text().includes('Failed 1'))!
    await failed.trigger('click')
    expect(w.emitted('update:filter')![0]).toEqual(['failed'])
    expect(ids(w)).toEqual(['f1', 't2'])
    await w.findAll('button').find((b) => b.text().includes('All 5'))!.trigger('click')
    await w.find('input').setValue('ships')
    expect(ids(w)).toEqual(['f1', 's1', 't4'])
    await w.find('input').setValue('zzz')
    expect(w.text()).toContain('No tests match')
  })

  it('shows the selected failure with its message, diff and stack', async () => {
    const w = mount(MTestRunner, { props: { tests } })
    expect(w.find('[data-test-details]').text()).toContain('Select a test')
    await w.find('[data-test="t2"]').trigger('click')
    expect(w.emitted('update:selected')![0]).toEqual(['t2'])
    const details = w.find('[data-test-details]')
    expect(details.text()).toContain('expected 90 to be 80')
    expect(details.text()).toContain('cart.test.ts')
    expect(details.text()).toContain('Expected')
    expect(details.text()).toContain('Received')
    expect(details.find('details').text()).toContain('at cart.test.ts:12:5')
  })

  it('emits run for a row, for everything, for the failed ones, and stop while running', async () => {
    const w = mount(MTestRunner, { props: { tests } })
    await w.find('[data-test="t1"] .m3-test-rerun button').trigger('click')
    expect((w.emitted('run')![0]![0] as TestNode).id).toBe('t1')
    expect(w.emitted('select')).toBeUndefined()
    await w.findAll('button').find((b) => b.text().endsWith('Run all'))!.trigger('click')
    expect(w.emitted('run')![1]).toEqual([null])
    await w.findAll('button').find((b) => b.text().endsWith('Rerun failed'))!.trigger('click')
    expect((w.emitted('run-failed')![0]![0] as TestNode[]).map((n) => n.id)).toEqual(['t2'])
    await w.setProps({ running: true })
    await w.findAll('button').find((b) => b.text().endsWith('Stop'))!.trigger('click')
    expect(w.emitted('stop')).toHaveLength(1)
  })

  it('moves with the arrow keys, expanding and collapsing groups', async () => {
    const w = mount(MTestRunner, { props: { tests }, attachTo: document.body })
    const f1 = w.find('[data-test="f1"]')
    expect(f1.attributes('tabindex')).toBe('0')
    await f1.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.activeElement).toBe(w.find('[data-test="t1"]').element)
    await w.find('[data-test="t1"]').trigger('keydown', { key: 'ArrowLeft' })
    await nextTick()
    expect(document.activeElement).toBe(f1.element)
    await f1.trigger('keydown', { key: 'ArrowLeft' })
    expect(ids(w)).toEqual(['f1', 'f2', 't5'])
    await f1.trigger('keydown', { key: 'ArrowRight' })
    expect(ids(w)).toContain('t1')
    await w.find('[data-test="t2"]').trigger('keydown', { key: 'r' })
    expect((w.emitted('run')![0]![0] as TestNode).id).toBe('t2')
  })
})
