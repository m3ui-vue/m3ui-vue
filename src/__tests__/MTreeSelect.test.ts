import { describe, it, expect, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MTreeSelect from '../components/MTreeSelect.vue'
import MForm from '../components/MForm.vue'
import type { TreeSelectItem } from '../components/MTreeSelect.vue'

afterEach(() => { document.body.innerHTML = '' })

// fruit ─┬ apple
//        ├ citrus ─┬ lemon
//        │         └ orange
//        └ banana (disabled)
// veg   ─┬ carrot
//        └ pea
// nuts (leaf)
const items: TreeSelectItem[] = [
  {
    value: 'fruit', label: 'Fruit', children: [
      { value: 'apple', label: 'Apple' },
      { value: 'citrus', label: 'Citrus', children: [{ value: 'lemon', label: 'Lemon' }, { value: 'orange', label: 'Orange' }] },
      { value: 'banana', label: 'Banana', disabled: true },
    ],
  },
  { value: 'veg', label: 'Vegetables', children: [{ value: 'carrot', label: 'Carrot' }, { value: 'pea', label: 'Pea' }] },
  { value: 'nuts', label: 'Nuts' },
]

const tick = async () => { await nextTick(); await nextTick() }

function setup(props: Record<string, unknown> = {}) {
  const w = mount(MTreeSelect, { props: { label: 'Food', items, modelValue: null, ...props }, attachTo: document.body })
  const field = () => w.find('[aria-haspopup="tree"]').element as HTMLElement
  const key = async (el: Element, k: string, init: KeyboardEventInit = {}) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
    await tick()
  }
  // Reachable rows: a closing branch keeps its rows (inert) until it has folded
  const rows = () => [...document.body.querySelectorAll<HTMLElement>('[role="treeitem"]')].filter((r) => !r.closest('[inert]'))
  const labels = () => rows().map((r) => r.textContent!.replace(/chevron_right|check(_box)?/g, '').trim())
  const row = (label: string) => rows().find((r) => r.textContent!.includes(label))!
  const activeLabel = () => {
    const id = field().getAttribute('aria-activedescendant')
    return id ? document.getElementById(id)?.textContent?.replace(/chevron_right|check/g, '').trim() : undefined
  }
  const emitted = () => w.emitted('update:modelValue')?.map((e) => e[0])
  const openIt = async () => { field().click(); await tick() }
  return { w, field, key, rows, labels, row, activeLabel, emitted, openIt }
}

describe('MTreeSelect', () => {
  it('is a combobox over a tree, collapsed by default', async () => {
    const s = setup()
    expect(s.field().getAttribute('role')).toBe('combobox')
    expect(s.field().getAttribute('aria-expanded')).toBe('false')
    await s.openIt()
    expect(s.field().getAttribute('aria-expanded')).toBe('true')
    const tree = document.body.querySelector('[role="tree"]')!
    expect(s.field().getAttribute('aria-controls')).toBe(tree.id)
    expect(s.labels()).toEqual(['Fruit', 'Vegetables', 'Nuts'])
    expect(s.row('Fruit').getAttribute('aria-expanded')).toBe('false')
    expect(s.row('Nuts').hasAttribute('aria-expanded')).toBe(false)
    expect(s.row('Fruit').getAttribute('aria-level')).toBe('1')
  })

  it('defaultExpandAll shows every node, with levels', async () => {
    const s = setup({ defaultExpandAll: true })
    await s.openIt()
    expect(s.labels()).toEqual(['Fruit', 'Apple', 'Citrus', 'Lemon', 'Orange', 'Banana', 'Vegetables', 'Carrot', 'Pea', 'Nuts'])
    expect(s.row('Lemon').getAttribute('aria-level')).toBe('3')
    expect(s.row('Lemon').getAttribute('aria-posinset')).toBe('1')
    expect(s.row('Lemon').getAttribute('aria-setsize')).toBe('2')
  })

  it('the chevron expands and emits update:expanded; a row click selects and closes', async () => {
    const s = setup()
    await s.openIt()
    ;(s.row('Fruit').querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await tick()
    expect(s.w.emitted('update:expanded')?.[0]).toEqual([['fruit']])
    expect(s.labels()).toContain('Apple')
    s.row('Apple').click()
    await tick()
    expect(s.emitted()).toEqual(['apple'])
    expect(s.field().getAttribute('aria-expanded')).toBe('false')
  })

  it('single: shows the label, a branch is selectable unless leafOnly, disabled is not', async () => {
    const s = setup({ modelValue: 'lemon' })
    expect(s.field().textContent).toContain('Lemon')
    await s.openIt()
    // Opening reveals the selected node
    expect(s.row('Lemon').getAttribute('aria-selected')).toBe('true')
    s.row('Banana').click()
    await tick()
    expect(s.emitted()).toBeUndefined()
    s.row('Citrus').click()
    await tick()
    expect(s.emitted()).toEqual(['citrus'])

    const t = setup({ leafOnly: true })
    await t.openIt()
    t.row('Fruit').click()
    await tick()
    expect(t.emitted()).toBeUndefined()
    expect(t.labels()).toContain('Apple')
  })

  it('v-model:expanded controls the open branches', async () => {
    const s = setup({ expanded: ['veg'] })
    await s.openIt()
    expect(s.labels()).toEqual(['Fruit', 'Vegetables', 'Carrot', 'Pea', 'Nuts'])
    await s.w.setProps({ expanded: [] })
    await tick()
    expect(s.labels()).toEqual(['Fruit', 'Vegetables', 'Nuts'])
  })

  it('clearable empties it', async () => {
    const s = setup({ modelValue: 'apple', clearable: true })
    await s.w.find('[aria-label="Clear"]').trigger('click')
    expect(s.emitted()).toEqual([null])
  })
})

describe('MTreeSelect multiple', () => {
  it('tri-state parents from the checked leaves', async () => {
    const s = setup({ multiple: true, modelValue: ['lemon'], defaultExpandAll: true })
    await s.openIt()
    expect(document.body.querySelector('[role="tree"]')!.getAttribute('aria-multiselectable')).toBe('true')
    expect(s.row('Lemon').getAttribute('aria-checked')).toBe('true')
    expect(s.row('Citrus').getAttribute('aria-checked')).toBe('mixed')
    expect(s.row('Fruit').getAttribute('aria-checked')).toBe('mixed')
    expect(s.row('Vegetables').getAttribute('aria-checked')).toBe('false')
    // A branch's value checks everything under it
    await s.w.setProps({ modelValue: ['citrus'] })
    expect(s.row('Orange').getAttribute('aria-checked')).toBe('true')
    expect(s.row('Citrus').getAttribute('aria-checked')).toBe('true')
  })

  it("checking a branch checks its enabled leaves (checkStrategy 'child', the default)", async () => {
    const s = setup({ multiple: true, modelValue: [], defaultExpandAll: true })
    await s.openIt()
    s.row('Fruit').click()
    await tick()
    // banana is disabled: left out
    expect(s.emitted()?.[0]).toEqual(['apple', 'lemon', 'orange'])
    await s.w.setProps({ modelValue: ['apple', 'lemon', 'orange'] })
    // Fruit is mixed (banana unchecked); a click on it unchecks what it can
    expect(s.row('Fruit').getAttribute('aria-checked')).toBe('mixed')
    s.row('Fruit').click()
    await tick()
    expect(s.emitted()?.[1]).toEqual([])
  })

  it("checkStrategy 'parent' keeps a fully checked branch alone", async () => {
    const s = setup({ multiple: true, modelValue: ['lemon'], checkStrategy: 'parent', defaultExpandAll: true })
    await s.openIt()
    s.row('Orange').click()
    await tick()
    expect(s.emitted()?.[0]).toEqual(['citrus'])
    await s.w.setProps({ modelValue: ['citrus'] })
    s.row('Vegetables').click()
    await tick()
    expect(s.emitted()?.[1]).toEqual(['citrus', 'veg'])
  })

  it("checkStrategy 'all' keeps the branch and its descendants", async () => {
    const s = setup({ multiple: true, modelValue: ['lemon'], checkStrategy: 'all', defaultExpandAll: true })
    await s.openIt()
    s.row('Orange').click()
    await tick()
    expect(s.emitted()?.[0]).toEqual(['citrus', 'lemon', 'orange'])
  })

  it('chips with +N, and removing a branch chip unchecks it all', async () => {
    const s = setup({ multiple: true, modelValue: ['apple', 'lemon', 'orange', 'carrot', 'pea'], maxChips: 2 })
    expect(s.field().textContent).toContain('+3')
    const t = setup({ multiple: true, modelValue: ['citrus', 'nuts'], checkStrategy: 'parent' })
    const remove = t.w.findAll('button').find((b) => b.attributes('aria-label')?.includes('Citrus'))!
    await remove.trigger('click')
    expect(t.emitted()?.[0]).toEqual(['nuts'])
  })

  it('Enter checks the active node and the list stays open', async () => {
    const s = setup({ multiple: true, modelValue: [] })
    await s.key(s.field(), 'ArrowDown')
    await s.key(s.field(), 'End')
    expect(s.activeLabel()).toBe('Nuts')
    await s.key(s.field(), 'Enter')
    expect(s.emitted()?.[0]).toEqual(['nuts'])
    expect(s.field().getAttribute('aria-expanded')).toBe('true')
  })
})

describe('MTreeSelect search', () => {
  it('keeps the matches and their ancestors, expanded, with the match in bold', async () => {
    const s = setup({ searchable: true })
    await s.openIt()
    const input = document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    expect(document.activeElement).toBe(input)
    input.value = 'lem'
    input.dispatchEvent(new Event('input'))
    await tick()
    expect(s.labels()).toEqual(['Fruit', 'Citrus', 'Lemon'])
    expect(s.row('Lemon').querySelector('mark')?.textContent).toBe('Lem')
    expect(s.row('Fruit').querySelector('mark')).toBeNull()
    // The user's own expansion didn't change
    expect(s.w.emitted('update:expanded')).toBeUndefined()
    input.value = 'zzz'
    input.dispatchEvent(new Event('input'))
    await tick()
    expect(s.rows()).toHaveLength(0)
    expect(document.body.textContent).toContain('No results')
  })

  it('a matching branch keeps its children reachable', async () => {
    const s = setup({ searchable: true })
    await s.openIt()
    const input = document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    input.value = 'citrus'
    input.dispatchEvent(new Event('input'))
    await tick()
    expect(s.labels()).toEqual(['Fruit', 'Citrus'])
    ;(s.row('Citrus').querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await tick()
    expect(s.labels()).toEqual(['Fruit', 'Citrus', 'Lemon', 'Orange'])
  })
})

describe('MTreeSelect keyboard', () => {
  it('Up/Down move, Right expands then enters, Left collapses then goes to the parent', async () => {
    const s = setup()
    const f = s.field()
    await s.key(f, 'ArrowDown')
    expect(s.activeLabel()).toBe('Fruit')
    await s.key(f, 'ArrowRight')
    expect(s.labels()).toContain('Apple')
    expect(s.activeLabel()).toBe('Fruit')
    await s.key(f, 'ArrowRight')
    expect(s.activeLabel()).toBe('Apple')
    await s.key(f, 'ArrowDown')
    expect(s.activeLabel()).toBe('Citrus')
    await s.key(f, 'ArrowRight')
    await s.key(f, 'ArrowRight')
    expect(s.activeLabel()).toBe('Lemon')
    await s.key(f, 'ArrowLeft')
    expect(s.activeLabel()).toBe('Citrus')
    await s.key(f, 'ArrowLeft')
    expect(s.labels()).not.toContain('Lemon')
    expect(s.activeLabel()).toBe('Citrus')
    await s.key(f, 'ArrowLeft')
    expect(s.activeLabel()).toBe('Fruit')
    await s.key(f, 'ArrowLeft')
    expect(s.labels()).toEqual(['Fruit', 'Vegetables', 'Nuts'])
  })

  it('Home/End, typeahead, Enter selects, Escape closes', async () => {
    const s = setup()
    const f = s.field()
    await s.key(f, 'ArrowDown')
    await s.key(f, 'End')
    expect(s.activeLabel()).toBe('Nuts')
    await s.key(f, 'Home')
    expect(s.activeLabel()).toBe('Fruit')
    await s.key(f, 'v')
    expect(s.activeLabel()).toBe('Vegetables')
    await s.key(f, 'Escape')
    expect(f.getAttribute('aria-expanded')).toBe('false')
    expect(s.emitted()).toBeUndefined()
    await s.key(f, 'ArrowDown')
    await s.key(f, 'ArrowDown')
    await s.key(f, 'Enter')
    expect(s.emitted()).toEqual(['veg'])
  })

  it('opens on the selected node, revealing it', async () => {
    const s = setup({ modelValue: 'orange' })
    await s.key(s.field(), 'ArrowDown')
    await new Promise((r) => setTimeout(r))
    await tick()
    expect(s.activeLabel()).toBe('Orange')
  })

  it('mirrors Left/Right in RTL', async () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      const s = setup()
      await s.key(s.field(), 'ArrowDown')
      await s.key(s.field(), 'ArrowLeft')
      expect(s.labels()).toContain('Apple')
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })
})

describe('MTreeSelect lazy children', () => {
  it('loads on expand with a spinner, then shows them', async () => {
    let resolve!: (v: TreeSelectItem[]) => void
    const calls: unknown[] = []
    const loadChildren = (item: TreeSelectItem) => { calls.push(item.value); return new Promise<TreeSelectItem[]>((r) => { resolve = r }) }
    const s = setup({ items: [{ value: 'root', label: 'Root' }, { value: 'leaf', label: 'Leaf', leaf: true }], loadChildren })
    await s.openIt()
    expect(s.row('Root').getAttribute('aria-expanded')).toBe('false')
    expect(s.row('Leaf').hasAttribute('aria-expanded')).toBe(false)
    ;(s.row('Root').querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await tick()
    expect(calls).toEqual(['root'])
    expect(s.row('Root').getAttribute('aria-busy')).toBe('true')
    expect(s.row('Root').querySelector('[role="progressbar"]')).not.toBeNull()
    resolve([{ value: 'kid', label: 'Kid' }])
    await flushPromises()
    await tick()
    expect(s.labels()).toEqual(['Root', 'Kid', 'Leaf'])
    expect(s.row('Root').hasAttribute('aria-busy')).toBe(false)
    expect(s.w.emitted('load')?.[0]?.[1]).toEqual([{ value: 'kid', label: 'Kid' }])
    // Loaded once
    ;(s.row('Root').querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await tick()
    ;(s.row('Root').querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await tick()
    expect(calls).toEqual(['root'])
  })

  it('no children makes it a leaf', async () => {
    const s = setup({ items: [{ value: 'root', label: 'Root' }], loadChildren: async () => [] })
    await s.openIt()
    ;(s.row('Root').querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await flushPromises()
    await tick()
    expect(s.row('Root').hasAttribute('aria-expanded')).toBe(false)
  })
})

describe('MTreeSelect in a form', () => {
  it('required validates through MForm', async () => {
    const w = mount(MForm, {
      slots: { default: () => h(MTreeSelect, { label: 'Food', items, modelValue: null, name: 'food', required: true }) },
      attachTo: document.body,
    })
    await nextTick()
    expect(await (w.vm as any).validate()).toBe(false)
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(true)
    expect(w.find('[aria-haspopup="tree"]').attributes('aria-invalid')).toBe('true')
  })

  it('rules see the array in multiple', async () => {
    const w = mount(MTreeSelect, {
      props: { label: 'Food', items, multiple: true, modelValue: ['apple'], rules: [(v: unknown) => (v as unknown[]).length >= 2 || 'Pick two'] },
      attachTo: document.body,
    })
    expect(await (w.vm as any).validate()).toBe(false)
    await nextTick()
    expect(w.find('[role="alert"]').text()).toBe('Pick two')
  })

  it('consumer class/data-* land on the field once, other attrs on the trigger', async () => {
    const w = mount(MTreeSelect, {
      props: { items, modelValue: null },
      attrs: { class: 'consumer-class', 'data-consumer': 'yes', 'aria-label': 'Pick food' },
      attachTo: document.body,
    })
    await nextTick()
    const matches = document.body.querySelectorAll('[data-consumer="yes"]')
    expect(matches).toHaveLength(1)
    expect(matches[0]!.classList.contains('consumer-class')).toBe(true)
    expect(w.find('[aria-haspopup="tree"]').attributes('aria-label')).toBe('Pick food')
  })
})

describe('MTreeSelect modal', () => {
  it('opens the tree in a dialog, focused, with the same keyboard', async () => {
    const s = setup({ mode: 'modal' })
    await s.key(s.field(), 'Enter')
    const tree = document.body.querySelector<HTMLElement>('[role="dialog"] [role="tree"]')!
    expect(tree).not.toBeNull()
    expect(document.activeElement).toBe(tree)
    await s.key(tree, 'ArrowDown')
    await s.key(tree, 'ArrowRight')
    await s.key(tree, 'ArrowDown')
    const active = document.getElementById(tree.getAttribute('aria-activedescendant')!)!
    expect(active.textContent).toContain('Apple')
    await s.key(tree, 'Enter')
    expect(s.emitted()).toEqual(['apple'])
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })
})

describe('MTreeSelect expand motion', () => {
  it("a branch's children unfold as one block (MCollapse, like MExpansionPanel), and fold back before unmounting", async () => {
    const w = mount(MTreeSelect, { props: { label: 'Food', items, modelValue: null }, attachTo: document.body })
    ;(w.find('[aria-haspopup="tree"]').element as HTMLElement).click()
    await tick()
    const row = (label: string) => [...document.body.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((r) => r.textContent!.includes(label))
    ;(row('Fruit')!.querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await tick()
    const group = row('Apple')!.closest('[role="group"]')!
    const collapse = group.closest('.m3-collapse')!
    expect(collapse.classList.contains('m3-collapse--open')).toBe(true)
    expect(group.querySelectorAll(':scope > [role="treeitem"]').length).toBe(3)
    ;(row('Fruit')!.querySelector('[data-tree-select-toggle]') as HTMLElement).click()
    await tick()
    // Closing: still mounted while it folds, then gone
    expect(collapse.classList.contains('m3-collapse--open')).toBe(false)
    expect(row('Apple')).toBeDefined()
    await new Promise((r) => setTimeout(r, 400))
    await tick()
    expect(row('Apple')).toBeUndefined()
    w.unmount()
  })
})
