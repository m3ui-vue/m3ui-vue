import { afterEach, describe, expect, it } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MDockLayout from '../components/MDockLayout.vue'
import MSplitter from '../components/MSplitter.vue'
import {
  dockAddPanel, dockGroups, dockMovePanel, dockPanelIds, dockRemovePanel, dockSetRatio, type DockNode,
} from '../composables/dockLayout'

const base: DockNode = {
  type: 'split',
  direction: 'horizontal',
  ratio: 25,
  children: [
    { type: 'group', id: 'side', panels: ['files', 'search'], active: 'files' },
    { type: 'group', id: 'main', panels: ['editor', 'preview'], active: 'editor' },
  ],
}

describe('dockLayout', () => {
  it('lists groups and panels', () => {
    expect(dockGroups(base).map((g) => g.id)).toEqual(['side', 'main'])
    expect(dockPanelIds(base)).toEqual(['files', 'search', 'editor', 'preview'])
  })

  it('removes a panel and collapses an emptied group into its sibling', () => {
    const one = dockRemovePanel(base, 'files')!
    expect(dockGroups(one).find((g) => g.id === 'side')).toEqual({ type: 'group', id: 'side', panels: ['search'], active: 'search' })
    const collapsed = dockRemovePanel(one, 'search')!
    expect(collapsed).toEqual(base.type === 'split' ? base.children[1] : null)
    expect(dockRemovePanel({ type: 'group', id: 'g', panels: ['a'] }, 'a')).toBeNull()
  })

  it('moves a panel into a group or beside it', () => {
    const into = dockMovePanel(base, 'search', 'main', 'center')
    expect(dockGroups(into).find((g) => g.id === 'main')!.panels).toEqual(['editor', 'preview', 'search'])
    expect(dockGroups(into).find((g) => g.id === 'main')!.active).toBe('search')

    const below = dockMovePanel(base, 'preview', 'main', 'bottom')
    expect(below.type).toBe('split')
    const right = below.type === 'split' ? below.children[1] : null
    expect(right).toMatchObject({ type: 'split', direction: 'vertical', ratio: 50 })
    expect(right!.type === 'split' && right!.children[0]).toMatchObject({ id: 'main', panels: ['editor'] })
    expect(right!.type === 'split' && right!.children[1]).toMatchObject({ type: 'group', panels: ['preview'] })

    const left = dockMovePanel(base, 'editor', 'side', 'left')
    const l = left.type === 'split' ? left.children[0] : null
    expect(l).toMatchObject({ type: 'split', direction: 'horizontal' })
    expect(l!.type === 'split' && l!.children[0]).toMatchObject({ panels: ['editor'] })
  })

  it('docks along the edge of the whole layout', () => {
    const next = dockMovePanel(base, 'search', null, 'bottom')
    expect(next).toMatchObject({ type: 'split', direction: 'vertical' })
    expect(next.type === 'split' && next.children[1]).toMatchObject({ panels: ['search'] })
  })

  it('leaves the layout alone for a no-op move', () => {
    const solo: DockNode = { type: 'split', direction: 'horizontal', children: [{ type: 'group', id: 'a', panels: ['x'] }, { type: 'group', id: 'b', panels: ['y'] }] }
    expect(dockMovePanel(solo, 'x', 'a', 'left')).toBe(solo)
    expect(dockMovePanel(solo, 'missing', 'a', 'left')).toBe(solo)
  })

  it('sets a nested ratio and adds panels', () => {
    const r = dockSetRatio(base, [], 40)
    expect(r.type === 'split' && r.ratio).toBe(40)
    expect(dockPanelIds(dockAddPanel(base, 'terminal', 'main'))).toContain('terminal')
    expect(dockAddPanel(null, 'a')).toEqual({ type: 'group', id: 'group-1', panels: ['a'], active: 'a' })
  })
})

const panels = [
  { id: 'files', title: 'Explorer', icon: 'folder' },
  { id: 'search', title: 'Search', icon: 'search' },
  { id: 'editor', title: 'App.vue', icon: 'code', dirty: true },
  { id: 'preview', title: 'Preview', icon: 'visibility' },
]

function setup(props: Record<string, unknown> = {}) {
  const w: any = mount(MDockLayout, {
    props: {
      modelValue: base,
      panels,
      'onUpdate:modelValue': (v: DockNode) => w.setProps({ modelValue: v }),
      ...props,
    },
    slots: {
      default: ({ panel }: { panel: { id: string; title: string } }) => h('p', { 'data-content': panel.id }, `Content of ${panel.title}`),
      preview: () => h('p', { 'data-content': 'preview' }, 'Custom preview'),
    },
    attachTo: document.body,
  })
  return w
}

afterEach(() => { document.body.innerHTML = '' })

function rect(el: Element, r: { left: number; top: number; width: number; height: number }) {
  ;(el as HTMLElement).getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON() {} })
}

describe('MDockLayout', () => {
  it('renders the splits, the groups as tabs and the panels from slots', () => {
    const w = setup()
    expect(w.findComponent(MSplitter).exists()).toBe(true)
    expect(w.findAll('[data-dock-group]').map((g: any) => g.attributes('data-dock-group'))).toEqual(['side', 'main'])
    expect(w.find('[data-editor-tab="editor"]').attributes('aria-selected')).toBe('true')
    expect(w.find('[data-content="files"]').text()).toBe('Content of Explorer')
    // A slot named after the panel wins over the default one
    expect(w.find('[data-content="preview"]').text()).toBe('Custom preview')
    // Inactive panels stay mounted, hidden
    expect((w.find('[data-dock-panel="search"]').element as HTMLElement).style.display).toBe('none')
  })

  it('switches tabs and closes panels through the layout', async () => {
    const w = setup()
    await w.find('[data-editor-tab="preview"]').trigger('click')
    expect(dockGroups(w.emitted('update:modelValue')![0]![0]).find((g) => g.id === 'main')!.active).toBe('preview')
    await w.find('[data-editor-tab="search"] [data-editor-tab-close]').trigger('click')
    await flushPromises()
    expect(w.emitted('close')![0]).toEqual(['search'])
    expect(dockPanelIds(w.props('modelValue'))).not.toContain('search')
  })

  it('asks beforeClose first', async () => {
    const w = setup({ beforeClose: (p: { id: string }) => p.id !== 'editor' })
    await w.find('[data-editor-tab="editor"] [data-editor-tab-close]').trigger('click')
    await flushPromises()
    expect(w.emitted('close')).toBeUndefined()
  })

  it('saves a moved divider in the layout', async () => {
    const w = setup()
    w.findComponent(MSplitter).vm.$emit('update:modelValue', 33)
    await nextTick()
    const last = w.emitted('update:modelValue')!.at(-1)![0] as DockNode
    expect(last.type === 'split' && last.ratio).toBe(33)
  })

  it('maximizes a group and restores it', async () => {
    const w = setup()
    await w.findAll('[data-dock-maximize]')[1]!.trigger('click')
    expect(w.emitted('update:maximized')![0]).toEqual(['main'])
    expect(w.findAll('[data-dock-group]')).toHaveLength(1)
    await w.find('[data-dock-maximize]').trigger('click')
    expect(w.findAll('[data-dock-group]')).toHaveLength(2)
  })

  it('docks a tab dragged out of its row onto another group', async () => {
    const w = setup()
    await nextTick()
    rect(w.element, { left: 0, top: 0, width: 1000, height: 600 })
    const [side, main] = w.findAll('[data-dock-group]')
    rect(side.element, { left: 0, top: 0, width: 250, height: 600 })
    rect(main.element, { left: 258, top: 0, width: 742, height: 600 })
    // MEditorTabs reports the drag out; the layout follows the pointer from there
    const tabs = w.findAllComponents({ name: 'MEditorTabs' })
    tabs[0]!.vm.$emit('tabDragOut', { tab: { id: 'search', label: 'Search' }, x: 100, y: 200 })
    await nextTick()
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 900, clientY: 300 }))
    await nextTick()
    expect(w.find('[data-dock-ghost]').text()).toContain('Search')
    expect(w.find('[data-dock-preview]').attributes('data-zone')).toBe('right')
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 900, clientY: 300 }))
    await nextTick()
    expect(w.emitted('dock')![0]).toEqual([{ panel: 'search', target: 'main', zone: 'right' }])
    expect(w.find('[data-dock-ghost]').exists()).toBe(false)
    const groups = dockGroups(w.props('modelValue'))
    expect(groups.map((g) => g.panels)).toEqual([['files'], ['editor', 'preview'], ['search']])
  })

  it('cancels a dock drag with Escape', async () => {
    const w = setup()
    await nextTick()
    rect(w.element, { left: 0, top: 0, width: 1000, height: 600 })
    w.findAllComponents({ name: 'MEditorTabs' })[0]!.vm.$emit('tabDragOut', { tab: { id: 'search', label: 'Search' }, x: 100, y: 200 })
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 900, clientY: 300 }))
    expect(w.emitted('dock')).toBeUndefined()
  })

  it('splits from a tab menu action without dragging', async () => {
    const w = setup()
    const tabs = w.findAllComponents({ name: 'MEditorTabs' })
    const actions = tabs[1]!.props('tabActions')({ id: 'preview', label: 'Preview' })
    actions[0].onSelect()
    await nextTick()
    expect(w.emitted('dock')![0]).toEqual([{ panel: 'preview', target: 'main', zone: 'right' }])
  })

  it('shows the empty state', () => {
    const w = setup({ modelValue: null })
    expect(w.text()).toContain('No panels open')
  })
})
