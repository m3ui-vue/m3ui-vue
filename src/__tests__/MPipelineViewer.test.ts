import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MPipelineViewer from '../components/MPipelineViewer.vue'
import { formatBytes, formatDuration, rollupStatus } from '../composables/_runStatus'
import type { PipelineStage } from '../components/MPipelineViewer.vue'

const stages: PipelineStage[] = [
  { id: 'build', name: 'Build', jobs: [{ id: 'compile', name: 'compile', status: 'success', duration: 83_000 }] },
  {
    id: 'test',
    name: 'Test',
    jobs: [
      { id: 'unit', name: 'unit', status: 'failed', duration: 12_300, steps: [{ name: 'install', status: 'success', duration: 4000 }, { name: 'vitest', status: 'failed' }] },
      { id: 'lint', name: 'lint', status: 'success', duration: 9000 },
    ],
  },
  { id: 'deploy', name: 'Deploy', jobs: [{ id: 'prod', name: 'production', status: 'manual' }] },
]

afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

function rect(el: Element, r: { left: number; top: number; width: number; height: number }) {
  (el as HTMLElement).getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON() {} }) as DOMRect
}

describe('_runStatus helpers', () => {
  it('rolls statuses up worst first', () => {
    expect(rollupStatus(['success', 'failed', 'running'])).toBe('failed')
    expect(rollupStatus(['success', 'running'])).toBe('running')
    expect(rollupStatus(['success', 'pending'])).toBe('running')
    expect(rollupStatus(['success', 'skipped'])).toBe('success')
    expect(rollupStatus(['skipped', 'skipped'])).toBe('skipped')
    expect(rollupStatus([])).toBe('pending')
  })
  it('formats durations and sizes', () => {
    expect(formatDuration(840)).toBe('840ms')
    expect(formatDuration(1500)).toBe('1.5s')
    expect(formatDuration(12_300)).toBe('12.3s')
    expect(formatDuration(83_000)).toBe('1m 23s')
    expect(formatDuration(3_720_000)).toBe('1h 2m')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 kB')
    expect(formatBytes(3_500_000)).toBe('3.5 MB')
  })
})

describe('MPipelineViewer', () => {
  it('renders stages as columns with rolled-up status and job durations', () => {
    const w = mount(MPipelineViewer, { props: { stages, orientation: 'horizontal' } })
    expect(w.findAll('[data-stage]').length).toBe(3)
    expect(w.find('[data-stage="test"] h3').text()).toBe('Test')
    // The stage's time is its longest job
    expect(w.find('[data-stage="test"] header').text()).toContain('12.3s')
    expect(w.find('[data-job="compile"]').text()).toContain('1m 23s')
    expect(w.attributes('aria-label')).toBe('Pipeline: Failed')
  })

  it('emits retry for failed jobs, run for manual ones, retry-stage for failed stages', async () => {
    const w = mount(MPipelineViewer, { props: { stages, orientation: 'horizontal' } })
    await w.find('[data-job="unit"] [aria-label="Retry unit"]').trigger('click')
    expect((w.emitted('retry')![0]![0] as any).id).toBe('unit')
    await w.find('[data-job="prod"] [aria-label="Run production"]').trigger('click')
    expect((w.emitted('run')![0]![0] as any).id).toBe('prod')
    await w.find('[data-stage="test"] header button').trigger('click')
    expect((w.emitted('retry-stage')![0]![0] as any).id).toBe('test')
    expect(w.find('[data-job="lint"] [aria-label^="Retry"]').exists()).toBe(false)
  })

  it('selects a job and toggles its steps', async () => {
    const w = mount(MPipelineViewer, { props: { stages, orientation: 'horizontal', expanded: [] as string[] } })
    await w.find('[data-job="unit"] [data-pipeline-job]').trigger('click')
    expect(w.emitted('update:selected')![0]).toEqual(['unit'])
    expect(w.emitted('update:expanded')![0]).toEqual([['unit']])
    await w.setProps({ expanded: ['unit'] })
    expect(w.find('[data-job="unit"] ol').text()).toContain('vitest')
    expect(w.find('[data-job="unit"] [data-pipeline-job]').attributes('aria-expanded')).toBe('true')
  })

  it('ticks a running job from startedAt', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(100_000)
    const w = mount(MPipelineViewer, {
      props: { orientation: 'horizontal', stages: [{ id: 's', name: 'S', jobs: [{ id: 'r', name: 'run', status: 'running', startedAt: 90_000 }] }] },
    })
    expect(w.find('[data-job="r"]').text()).toContain('10s')
    vi.advanceTimersByTime(5000)
    await nextTick()
    expect(w.find('[data-job="r"]').text()).toContain('15s')
  })

  it('draws a connector from every job of a stage to every job of the next', async () => {
    const w = mount(MPipelineViewer, { props: { stages, orientation: 'horizontal' }, attachTo: document.body })
    const content = w.find('.relative.flex.w-max').element
    rect(content, { left: 0, top: 0, width: 800, height: 300 })
    rect(w.find('[data-job="compile"]').element, { left: 0, top: 40, width: 232, height: 56 })
    rect(w.find('[data-job="unit"]').element, { left: 280, top: 40, width: 232, height: 56 })
    rect(w.find('[data-job="lint"]').element, { left: 280, top: 104, width: 232, height: 56 })
    rect(w.find('[data-job="prod"]').element, { left: 560, top: 40, width: 232, height: 56 })
    ;(w.vm as any).measure()
    await nextTick()
    const paths = w.findAll('svg path')
    // compile → unit, compile → lint, unit → prod, lint → prod
    expect(paths.length).toBe(4)
    expect(paths[0]!.attributes('d')).toBe('M232,68 H280')
    expect(paths[1]!.attributes('d')).toContain('Q256')
    // A connector out of a failed job is error-colored
    expect(paths[2]!.attributes('stroke')).toBe('var(--color-error)')
  })

  it('follows needs instead of stages when given', async () => {
    const dag: PipelineStage[] = [
      { id: 'a', name: 'A', jobs: [{ id: 'x', name: 'x', status: 'success' }, { id: 'y', name: 'y', status: 'running' }] },
      { id: 'b', name: 'B', jobs: [{ id: 'z', name: 'z', status: 'pending', needs: ['y'] }] },
    ]
    const w = mount(MPipelineViewer, { props: { stages: dag, orientation: 'horizontal' }, attachTo: document.body })
    rect(w.find('.relative.flex.w-max').element, { left: 0, top: 0, width: 600, height: 200 })
    rect(w.find('[data-job="x"]').element, { left: 0, top: 40, width: 232, height: 56 })
    rect(w.find('[data-job="y"]').element, { left: 0, top: 104, width: 232, height: 56 })
    rect(w.find('[data-job="z"]').element, { left: 280, top: 40, width: 232, height: 56 })
    ;(w.vm as any).measure()
    await nextTick()
    const paths = w.findAll('svg path')
    expect(paths.length).toBe(1)
    expect(paths[0]!.classes()).toContain('m3-pipeline-flow')
  })

  it('arrow keys move between jobs and stages', async () => {
    const w = mount(MPipelineViewer, { props: { stages, orientation: 'horizontal' }, attachTo: document.body })
    const compile = w.find('[data-job="compile"] [data-pipeline-job]')
    ;(compile.element as HTMLElement).focus()
    await compile.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(w.find('[data-job="unit"] [data-pipeline-job]').element)
    await w.find('[data-job="unit"] [data-pipeline-job]').trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(w.find('[data-job="lint"] [data-pipeline-job]').element)
  })

  it('shows the vertical list when vertical', () => {
    const w = mount(MPipelineViewer, { props: { stages, orientation: 'vertical' } })
    expect(w.attributes('data-orientation')).toBe('vertical')
    expect(w.find('svg').exists()).toBe(false)
    expect(w.findAll('[data-job]').length).toBe(4)
  })
})
