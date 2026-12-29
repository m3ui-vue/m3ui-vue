import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import MGantt from '../components/MGantt.vue'
import { useGantt, type GanttContext } from '../composables/useGantt'
import { taskSpan, type GanttTask } from '../composables/ganttSchedule'

const DAY = 86_400_000

describe('taskSpan', () => {
  it('a date-only end runs to the next midnight (end exclusive)', () => {
    const s = taskSpan({ start: '2026-03-02', end: '2026-03-04' })
    expect(s.dateOnly).toBe(true)
    expect(s.end - s.start).toBe(3 * DAY)
    // A one-day task
    const one = taskSpan({ start: '2026-03-02', end: '2026-03-02' })
    expect(one.end - one.start).toBe(DAY)
  })

  it('a timed end is the end itself; a milestone or no end has no length', () => {
    const t = taskSpan({ start: '2026-03-02T09:00', end: '2026-03-02T17:30' })
    expect(t.dateOnly).toBe(false)
    expect(t.end - t.start).toBe(8.5 * 3_600_000)
    const m = taskSpan({ start: '2026-03-02', end: '2026-03-09', type: 'milestone' })
    expect(m.end).toBe(m.start)
    const open = taskSpan({ start: '2026-03-02' })
    expect(open.end).toBe(open.start)
  })

  it('an end before its start is clamped to the start', () => {
    const s = taskSpan({ start: '2026-03-05T12:00', end: '2026-03-05T08:00' })
    expect(s.end).toBe(s.start)
  })
})

describe('useGantt', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, top: 0, right: 1200, bottom: 600, width: 1200, height: 600, x: 0, y: 0, toJSON() {} }) as DOMRect)
  })
  afterEach(() => vi.restoreAllMocks())

  const tasks = (): GanttTask[] => [
    { id: 'p', name: 'Phase', start: '2026-03-02', end: '2026-03-06' },
    { id: 'a', name: 'Design', start: '2026-03-02', end: '2026-03-04', parentId: 'p' },
    { id: 'b', name: 'Build', start: '2026-03-05', end: '2026-03-06', parentId: 'p' },
    { id: 'c', name: 'Test', start: '2026-03-09', end: '2026-03-10' },
  ]

  async function setup(props: Record<string, unknown> = {}) {
    let ctx!: GanttContext
    const Probe = defineComponent({ setup() { ctx = useGantt(); return () => null } })
    const w: any = mount(MGantt, {
      props: {
        tasks: tasks(),
        today: null,
        'onUpdate:tasks': (v: GanttTask[]) => w.setProps({ tasks: v }),
        'onUpdate:selection': (v: string[]) => w.setProps({ selection: v }),
        ...props,
      },
      slots: { default: () => h(Probe) },
      attachTo: document.body,
    })
    await flushPromises()
    await nextTick()
    return { w, ctx }
  }
  const ids = (w: any) => (w.props('tasks') as GanttTask[]).map((t) => t.id)
  const task = (w: any, id: string) => (w.props('tasks') as GanttTask[]).find((t) => t.id === id)!

  it('throws outside an MGantt', () => {
    const Lone = defineComponent({ setup() { useGantt(); return () => null } })
    expect(() => mount(Lone)).toThrow(/inside <MGantt>/)
  })

  it('adds tasks after a summary\'s subtree, updates one, undo and redo', async () => {
    const { w, ctx } = await setup()
    ctx.addTasks({ id: 'n', name: 'New', start: '2026-03-06', end: '2026-03-06' }, { after: 'p' })
    await nextTick()
    expect(ids(w)).toEqual(['p', 'a', 'b', 'n', 'c'])
    expect(ctx.canUndo.value).toBe(true)
    ctx.updateTask('c', { name: 'QA' })
    await nextTick()
    expect(task(w, 'c').name).toBe('QA')
    ctx.updateTask('c', (t) => ({ ...t, progress: 40 }))
    await nextTick()
    expect(task(w, 'c').progress).toBe(40)
    ctx.undo()
    ctx.undo()
    await nextTick()
    expect(task(w, 'c').name).toBe('Test')
    expect(ctx.canRedo.value).toBe(true)
    ctx.redo()
    await nextTick()
    expect(task(w, 'c').name).toBe('QA')
    w.unmount()
  })

  it('link and unlink dependencies; no circles, no links within a family', async () => {
    const { w, ctx } = await setup()
    ctx.link('b', 'c')
    await nextTick()
    expect(task(w, 'c').dependencies).toEqual(['b'])
    expect(w.emitted('link')![0]![0]).toMatchObject({ from: 'b', to: 'c', type: 'FS' })
    // c already waits on b: b can't wait on c
    ctx.link('c', 'b')
    // a summary and its child
    ctx.link('p', 'a')
    await nextTick()
    expect(task(w, 'b').dependencies ?? []).toEqual([])
    expect(task(w, 'a').dependencies ?? []).toEqual([])
    ctx.link('a', 'c', 'SS', 2)
    await nextTick()
    expect(task(w, 'c').dependencies).toEqual(['b', { id: 'a', type: 'SS', lag: 2 }])
    ctx.unlink('b', 'c')
    await nextTick()
    expect(task(w, 'c').dependencies).toEqual([{ id: 'a', type: 'SS', lag: 2 }])
    w.unmount()
  })

  it('removes a summary with its children and the links to them', async () => {
    const { w, ctx } = await setup()
    ctx.link('a', 'c')
    await nextTick()
    ctx.setSelection(['a', 'c'])
    await nextTick()
    await ctx.removeTasks(['p'])
    await nextTick()
    expect(ids(w)).toEqual(['c'])
    expect(task(w, 'c').dependencies).toEqual([])
    expect(ctx.selection.value).toEqual(['c'])
    expect(w.emitted('delete')![0]![0].tasks.map((t: GanttTask) => t.id).sort()).toEqual(['a', 'b', 'p'])
    w.unmount()
  })

  it('beforeDelete can refuse a deletion', async () => {
    const { w, ctx } = await setup({ beforeDelete: async () => false })
    await ctx.removeTasks(['c'])
    await nextTick()
    expect(ids(w)).toContain('c')
    w.unmount()
  })

  it('folds summaries; readonly refuses links', async () => {
    const { w, ctx } = await setup()
    ctx.toggle('p')
    await nextTick()
    expect(ctx.collapsed.value).toEqual(['p'])
    expect(w.findAll('[data-gantt-row]').map((r: any) => r.attributes('data-gantt-row'))).toEqual(['p', 'c'])
    ctx.expandAll()
    await nextTick()
    expect(ctx.collapsed.value).toEqual([])
    ctx.collapseAll()
    await nextTick()
    expect(ctx.collapsed.value).toEqual(['p'])
    w.unmount()

    const ro = await setup({ readonly: true })
    expect(ro.ctx.readonly.value).toBe(true)
    ro.ctx.link('b', 'c')
    await nextTick()
    expect(ro.w.emitted('link')).toBeUndefined()
    ro.w.unmount()
  })

  it('zoom springs to a named scale, and in and out from there', async () => {
    const { w, ctx } = await setup()
    ctx.setScale('week')
    // 20 px a day is the week scale
    await vi.waitFor(() => expect(ctx.pxPerDay.value).toBeCloseTo(20, 1), { timeout: 3000 })
    expect(ctx.scale.value).toBe('week')
    expect(w.emitted('update:scale')!.at(-1)).toEqual(['week'])
    // The scale's own number, not the spring's: it may still be settling here
    const px = 20
    ctx.zoomIn()
    await vi.waitFor(() => expect(ctx.pxPerDay.value).toBeCloseTo(px * 1.6, 1), { timeout: 3000 })
    ctx.zoomOut()
    ctx.zoomOut()
    await vi.waitFor(() => expect(ctx.pxPerDay.value).toBeCloseTo(px / 1.6, 1), { timeout: 3000 })
    w.unmount()
  })
})
