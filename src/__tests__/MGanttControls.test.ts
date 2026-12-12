import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, h, ref } from 'vue'
import MGanttControls from '../components/MGanttControls.vue'
import { TIMELINE_CONTROLS_KEY, type GanttScale, type TimelineControls } from '../composables/useGantt'

// A stand-in host: MGanttControls only talks to the TimelineControls its MGantt/MResourceTimeline provides
function host(over: Partial<{ readonly: boolean; canUndo: boolean; canRedo: boolean; foldable: boolean; folded: boolean; list: boolean }> = {}) {
  const scale = ref<GanttScale>('week')
  const collapsed = ref(false)
  const s = { readonly: false, canUndo: true, canRedo: false, foldable: true, folded: false, list: true, ...over }
  const ctl: TimelineControls = {
    scale: computed(() => scale.value),
    readonly: computed(() => s.readonly),
    canUndo: computed(() => s.canUndo),
    canRedo: computed(() => s.canRedo),
    foldable: computed(() => s.foldable),
    folded: computed(() => s.folded),
    undo: vi.fn(),
    redo: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    setScale: vi.fn((v: GanttScale) => { scale.value = v }),
    scrollToDate: vi.fn(),
    expandAll: vi.fn(),
    collapseAll: vi.fn(),
    fit: vi.fn(),
    hasList: computed(() => s.list),
    gridCollapsed: computed(() => collapsed.value),
    setGridCollapsed: vi.fn((v: boolean) => { collapsed.value = v }),
  }
  return ctl
}
const mountIn = (ctl: TimelineControls, props: Record<string, unknown> = {}, slots = {}) =>
  mount(MGanttControls, { props, slots, global: { provide: { [TIMELINE_CONTROLS_KEY as symbol]: ctl } } })
const btn = (w: ReturnType<typeof mount>, label: string) => w.find(`button[aria-label="${label}"]`)

afterEach(() => vi.restoreAllMocks())

describe('MGanttControls', () => {
  it('throws outside a gantt or resource timeline', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => mount(MGanttControls)).toThrow(/inside <MGantt>/)
  })

  it('is a toolbar with the scales, zoom, fit, today, fold and history controls', () => {
    const w = mountIn(host())
    expect(w.attributes('role')).toBe('toolbar')
    expect(w.text()).toContain('Days')
    expect(w.text()).toContain('Quarters')
    for (const l of ['Hide task list', 'Zoom out', 'Zoom in', 'Fit everything', 'Today', 'Collapse all', 'Undo', 'Redo']) {
      expect(btn(w, l).exists(), l).toBe(true)
    }
  })

  it('each button calls its host action', async () => {
    const ctl = host()
    const w = mountIn(ctl)
    await btn(w, 'Zoom in').trigger('click')
    await btn(w, 'Zoom out').trigger('click')
    await btn(w, 'Fit everything').trigger('click')
    await btn(w, 'Today').trigger('click')
    await btn(w, 'Collapse all').trigger('click')
    await btn(w, 'Undo').trigger('click')
    expect(ctl.zoomIn).toHaveBeenCalledOnce()
    expect(ctl.zoomOut).toHaveBeenCalledOnce()
    expect(ctl.fit).toHaveBeenCalledOnce()
    expect(ctl.scrollToDate).toHaveBeenCalledOnce()
    expect(ctl.collapseAll).toHaveBeenCalledOnce()
    expect(ctl.undo).toHaveBeenCalledOnce()
  })

  it('redo is disabled while there is nothing to redo', () => {
    const w = mountIn(host())
    expect(btn(w, 'Redo').attributes('disabled')).toBeDefined()
    expect(btn(w, 'Undo').attributes('disabled')).toBeUndefined()
  })

  it('picking a scale sets it on the host', async () => {
    const ctl = host()
    const w = mountIn(ctl)
    const month = w.findAll('button').find((b) => b.text().includes('Months'))!
    await month.trigger('click')
    expect(ctl.setScale).toHaveBeenCalledWith('month')
  })

  it('the list button toggles the task list and its label', async () => {
    const ctl = host()
    const w = mountIn(ctl)
    await btn(w, 'Hide task list').trigger('click')
    expect(ctl.setGridCollapsed).toHaveBeenCalledWith(true)
    expect(btn(w, 'Show task list').exists()).toBe(true)
  })

  it('when something is folded the fold button expands all', async () => {
    const ctl = host({ folded: true })
    const w = mountIn(ctl)
    await btn(w, 'Expand all').trigger('click')
    expect(ctl.expandAll).toHaveBeenCalledOnce()
  })

  it('hides what the host cannot do: no list, nothing foldable, read-only history', () => {
    const w = mountIn(host({ list: false, foldable: false, readonly: true }))
    expect(btn(w, 'Hide task list').exists()).toBe(false)
    expect(btn(w, 'Collapse all').exists()).toBe(false)
    expect(btn(w, 'Undo').exists()).toBe(false)
  })

  it('props turn single controls off, and [] scales hides the segmented button', () => {
    const w = mountIn(host(), { scales: [], zoom: false, fit: false, today: false, fold: false, history: false, list: false })
    expect(w.findAll('button')).toHaveLength(0)
    const custom = mountIn(host(), { scales: ['hour', 'year'] })
    expect(custom.text()).toContain('Hours')
    expect(custom.text()).toContain('Years')
    expect(custom.text()).not.toContain('Weeks')
  })

  it('renders its start and end slots', () => {
    const w = mountIn(host(), {}, { default: () => h('span', { class: 's' }, 'start'), end: () => h('span', { class: 'e' }, 'end') })
    expect(w.find('.s').exists()).toBe(true)
    expect(w.find('.e').exists()).toBe(true)
  })

  it('icon buttons grow to 48px for a coarse pointer', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse'), addEventListener() {}, removeEventListener() {} }))
    const w = mountIn(host())
    await w.vm.$nextTick()
    const icon = w.findComponent({ name: 'MIconButton' })
    expect(icon.props('size')).toBe(48)
    vi.unstubAllGlobals()
  })
})
