import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MTaskExecution from '../components/MTaskExecution.vue'
import type { TaskStep } from '../components/MTaskExecution.vue'

afterEach(() => {
  vi.useRealTimers()
})

const plan = (): TaskStep[] => [
  { id: 'read', title: 'Read the issue', status: 'done', duration: 1200 },
  {
    id: 'fix',
    title: 'Write the fix',
    status: 'running',
    substeps: [
      { id: 'fix-a', title: 'Edit MSlider.vue', status: 'done', duration: 800 },
      { id: 'fix-b', title: 'Add a test', status: 'running' },
    ],
  },
  { id: 'test', title: 'Run the tests', status: 'error', error: '2 failing', logs: ['FAIL MSlider.test.ts', 'expected 3 to be 4'] },
  { id: 'pr', title: 'Open a pull request' },
]

describe('MTaskExecution', () => {
  it('shows progress, statuses, substeps and elapsed times', () => {
    const w = mount(MTaskExecution, { props: { title: 'Fix the slider', steps: plan() } })
    expect(w.text()).toContain('1 of 4 steps')
    const statuses = w.findAll('.m3-task-step').map((s) => s.attributes('data-status'))
    expect(statuses).toEqual(['done', 'running', 'done', 'running', 'error', 'pending'])
    expect(w.text()).toContain('1.2s')
    expect(w.text()).toContain('Edit MSlider.vue')
    expect(w.attributes('aria-busy')).toBe('true')
  })

  it('opens the logs of a failed step and toggles them', async () => {
    const w = mount(MTaskExecution, { props: { steps: plan() } })
    const toggle = w.findAll('button').find((b) => b.text().includes('Logs'))!
    expect(toggle.text()).toContain('2')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(w.text()).toContain('expected 3 to be 4')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
  })

  it('ticks a running step from startedAt', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    const w = mount(MTaskExecution, { props: { steps: [{ id: 'a', title: 'A', status: 'running', startedAt: 7_000 }] } })
    expect(w.text()).toContain('3s')
    vi.advanceTimersByTime(2_000)
    await w.vm.$nextTick()
    expect(w.text()).toContain('5s')
  })

  it('retries, skips and marks done through v-model when interactive', async () => {
    const w = mount(MTaskExecution, { props: { steps: plan(), interactive: true } })
    const btn = (label: string, nth = 0) => w.findAll('button').filter((b) => b.text().includes(label))[nth]!
    await btn('Retry').trigger('click')
    const after = w.emitted('update:steps')![0]![0] as TaskStep[]
    expect(after[2]).toMatchObject({ status: 'pending', error: undefined })
    expect(w.emitted('retry')![0]![0]).toMatchObject({ id: 'test' })
    await btn('Skip').trigger('click')
    expect(w.emitted('skip')).toHaveLength(1)
    await btn('Mark as done').trigger('click')
    expect(w.emitted('done')).toHaveLength(1)
  })
})
