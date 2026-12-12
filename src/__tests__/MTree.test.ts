import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MTree, { type TreeNode } from '../components/MTree.vue'
import MCheckbox from '../components/MCheckbox.vue'

const nodes = (): TreeNode[] => [
  {
    id: 'src',
    label: 'src',
    icon: 'folder',
    children: [
      { id: 'a', label: 'a.ts' },
      { id: 'b', label: 'b.ts' },
      { id: 'lib', label: 'lib', children: [{ id: 'c', label: 'c.ts' }] },
    ],
  },
  { id: 'readme', label: 'README.md' },
  { id: 'locked', label: 'locked', disabled: true },
]

// VTU's default <Transition> stub mounts/unmounts the children right away
const opts = {}
const labels = (w: ReturnType<typeof mount>) => w.findAll('[role="treeitem"] > div span.truncate').map((s) => s.text())
const row = (w: ReturnType<typeof mount>, label: string) =>
  w.findAll('[role="treeitem"] > div').find((r) => r.find('span.truncate').text() === label)!

describe('MTree', () => {
  it('renders a tree of root treeitems, collapsed by default', () => {
    const w = mount(MTree, { props: { nodes: nodes() }, ...opts })
    expect(w.attributes('role')).toBe('tree')
    expect(labels(w)).toEqual(['src', 'README.md', 'locked'])
    const src = w.find('[role="treeitem"]')
    expect(src.attributes('aria-expanded')).toBe('false')
    // Leaves have no aria-expanded
    expect(w.findAll('[role="treeitem"]')[1]!.attributes('aria-expanded')).toBeUndefined()
  })

  it('defaultExpanded "all" and an id list open nodes on mount', () => {
    expect(labels(mount(MTree, { props: { nodes: nodes(), defaultExpanded: 'all' }, ...opts }))).toEqual(['src', 'a.ts', 'b.ts', 'lib', 'c.ts', 'README.md', 'locked'])
    expect(labels(mount(MTree, { props: { nodes: nodes(), defaultExpanded: ['src'] }, ...opts }))).toEqual(['src', 'a.ts', 'b.ts', 'lib', 'README.md', 'locked'])
  })

  it('clicking a branch row selects it and toggles it open', async () => {
    const w = mount(MTree, { props: { nodes: nodes() }, ...opts })
    await row(w, 'src').trigger('click')
    expect(w.emitted('update:selected')![0]).toEqual(['src'])
    expect(w.emitted('node-click')![0]![0]).toMatchObject({ id: 'src' })
    expect(labels(w)).toContain('a.ts')
    expect(w.find('[role="treeitem"]').attributes('aria-expanded')).toBe('true')
  })

  it('the chevron toggles without selecting', async () => {
    const w = mount(MTree, { props: { nodes: nodes() }, ...opts })
    await w.find('button[aria-label="Expand"]').trigger('click')
    expect(labels(w)).toContain('a.ts')
    expect(w.emitted('update:selected')).toBeUndefined()
    await w.find('button[aria-label="Collapse"]').trigger('click')
    expect(labels(w)).not.toContain('a.ts')
  })

  it('clicking the selected node clears the selection', async () => {
    const w = mount(MTree, { props: { nodes: nodes(), selected: 'readme' }, ...opts })
    expect(w.findAll('[role="treeitem"]')[1]!.attributes('aria-selected')).toBe('true')
    await row(w, 'README.md').trigger('click')
    expect(w.emitted('update:selected')![0]).toEqual([null])
  })

  it('disabled nodes ignore clicks', async () => {
    const w = mount(MTree, { props: { nodes: nodes() }, ...opts })
    await row(w, 'locked').trigger('click')
    expect(w.emitted('update:selected')).toBeUndefined()
    expect(w.emitted('node-click')).toBeUndefined()
  })

  it('checking a branch checks all its leaves; unchecking clears them', async () => {
    const w = mount(MTree, { props: { nodes: nodes(), checkable: true, defaultExpanded: 'all' }, ...opts })
    await row(w, 'src').find('input[type="checkbox"]').setValue(true)
    const checked = w.emitted('update:checked')!.at(-1)![0] as string[]
    expect(checked.sort()).toEqual(['a', 'b', 'c'])

    await w.setProps({ checked })
    expect(row(w, 'src').text()).toContain('3/3')
    await row(w, 'src').find('input[type="checkbox"]').setValue(false)
    expect(w.emitted('update:checked')!.at(-1)![0]).toEqual([])
  })

  it('a branch with some leaves checked is indeterminate and counts them', async () => {
    const w = mount(MTree, { props: { nodes: nodes(), checkable: true, checked: ['a'], defaultExpanded: ['src'] }, ...opts })
    expect(row(w, 'src').findComponent(MCheckbox).props('indeterminate')).toBe(true)
    expect(row(w, 'a.ts').findComponent(MCheckbox).props('modelValue')).toBe(true)
    expect(row(w, 'src').text()).toContain('1/3')
    // Checking a partly checked branch adds the missing leaves
    await row(w, 'src').find('input[type="checkbox"]').setValue(true)
    expect((w.emitted('update:checked')!.at(-1)![0] as string[]).sort()).toEqual(['a', 'b', 'c'])
  })

  it('exposes expandAll and collapseAll', async () => {
    const w = mount(MTree, { props: { nodes: nodes() }, ...opts })
    ;(w.vm as unknown as { expandAll: () => void }).expandAll()
    await nextTick()
    expect(labels(w)).toContain('c.ts')
    ;(w.vm as unknown as { collapseAll: () => void }).collapseAll()
    await nextTick()
    expect(labels(w)).toEqual(['src', 'README.md', 'locked'])
  })

  it('forwards the label and trailing slots to nested nodes', () => {
    const w = mount(MTree, {
      props: { nodes: nodes(), defaultExpanded: 'all' },
      slots: {
        label: ({ node }: { node: TreeNode }) => `[${node.label}]`,
        trailing: ({ node }: { node: TreeNode }) => h('i', { class: 'trail' }, String(node.id)),
      },
      ...opts,
    })
    expect(w.text()).toContain('[c.ts]')
    expect(w.findAll('.trail').map((t) => t.text())).toContain('c')
  })

  it('shows the empty text when there are no nodes', () => {
    expect(mount(MTree, { props: { nodes: [] } }).find('p').text()).toBe('No items')
    expect(mount(MTree, { props: { nodes: [], emptyText: 'Nothing here' } }).find('p').text()).toBe('Nothing here')
  })
})
