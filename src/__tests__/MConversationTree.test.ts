import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MConversationTree from '../components/MConversationTree.vue'
import MBranchNavigator from '../components/MBranchNavigator.vue'
import {
  branchFrom,
  branchPosition,
  conversationPath,
  deepestLeaf,
  layoutConversationTree,
  switchBranch,
  type ConversationNode,
} from '../composables/conversationTree'

// u1 → a1 → u2 → a2
//          ↘ u2b → a2b
//    ↘ a1b (regenerated)
const nodes: ConversationNode[] = [
  { id: 'u1', parentId: null, role: 'user', content: 'Plan a trip' },
  { id: 'a1', parentId: 'u1', role: 'assistant', content: 'Where to?' },
  { id: 'u2', parentId: 'a1', role: 'user', content: 'Lisbon' },
  { id: 'a2', parentId: 'u2', role: 'assistant', content: 'Great choice' },
  { id: 'u2b', parentId: 'a1', role: 'user', content: 'Porto' },
  { id: 'a2b', parentId: 'u2b', role: 'assistant', content: 'Also great' },
  { id: 'a1b', parentId: 'u1', role: 'assistant', content: 'Sure! Where?' },
]

describe('conversationTree helpers', () => {
  it('walks paths, versions and leaves', () => {
    expect(conversationPath(nodes, 'a2').map((n) => n.id)).toEqual(['u1', 'a1', 'u2', 'a2'])
    expect(branchPosition(nodes, 'u2b')).toEqual({ index: 2, count: 2 })
    expect(branchPosition(nodes, 'a1')).toEqual({ index: 1, count: 2 })
    expect(deepestLeaf(nodes, 'u1')).toBe('a1b')
    expect(deepestLeaf(nodes, 'a1')).toBe('a2b')
    expect(deepestLeaf(nodes, 'a1', ['u2', 'a2'])).toBe('a2')
  })

  it('switches branches and clamps at the ends', () => {
    expect(switchBranch(nodes, 'a2', 'u2', 1)).toBe('a2b')
    expect(switchBranch(nodes, 'a2b', 'u2b', -1)).toBe('a2')
    expect(switchBranch(nodes, 'a2', 'u2', -1)).toBe('a2')
  })

  it('adds a version as a sibling', () => {
    const r = branchFrom(nodes, 'a2', { id: 'a2c', content: 'Regenerated' })
    expect(r.node).toMatchObject({ id: 'a2c', parentId: 'u2', role: 'assistant' })
    expect(branchPosition(r.nodes, 'a2c')).toEqual({ index: 2, count: 2 })
  })

  it('lays threads straight and versions to the side', () => {
    const l = layoutConversationTree(nodes)
    expect(l.rows).toBe(4)
    expect(l.cols).toBe(3)
    expect(l.positions.get('u1')).toEqual({ col: 0, row: 0 })
    expect(l.positions.get('a2')).toEqual({ col: 0, row: 3 })
    expect(l.positions.get('u2b')).toEqual({ col: 1, row: 2 })
    expect(l.positions.get('a1b')).toEqual({ col: 2, row: 1 })
  })
})

describe('MConversationTree', () => {
  it('draws a dot per message and marks the active thread', () => {
    const w = mount(MConversationTree, { props: { nodes, active: 'a2' } })
    const dots = w.findAll('[role="treeitem"]')
    expect(dots).toHaveLength(7)
    const onPath = dots.filter((d) => d.attributes('data-on-path')).map((d) => d.attributes('data-node-id'))
    expect(onPath).toEqual(['u1', 'a1', 'u2', 'a2'])
    expect(w.find('[data-node-id="a2"]').attributes('aria-current')).toBe('true')
    expect(w.find('[data-node-id="u2"]').attributes('aria-label')).toBe('You: Lisbon')
  })

  it('jumps to a branch on click and walks with the keyboard', async () => {
    const w = mount(MConversationTree, { props: { nodes, active: 'a2' }, attachTo: document.body })
    await w.find('[data-node-id="u2b"]').trigger('click')
    expect(w.emitted('update:active')![0]).toEqual(['a2b'])
    await w.setProps({ active: 'a2b' })
    await w.find('[data-node-id="u2b"]').trigger('keydown', { key: 'ArrowLeft' })
    await w.vm.$nextTick()
    expect(document.activeElement?.getAttribute('data-node-id')).toBe('u2')
    await w.find('[data-node-id="u2"]').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:active')![1]).toEqual(['a2'])
    w.unmount()
  })
})

describe('MBranchNavigator', () => {
  it('shows the version and moves between them', async () => {
    const w = mount(MBranchNavigator, { props: { nodes, nodeId: 'u2', active: 'a2' } })
    expect(w.text()).toContain('1/2')
    expect(w.attributes('aria-label')).toBe('Branch 1 of 2')
    const [prev, next] = w.findAll('button')
    expect(prev!.attributes('disabled')).toBeDefined()
    await next!.trigger('click')
    expect(w.emitted('update:active')![0]).toEqual(['a2b'])
  })

  it('hides for a single version', () => {
    const w = mount(MBranchNavigator, { props: { nodes, nodeId: 'a2', active: 'a2' } })
    expect(w.find('.m3-branch-navigator').exists()).toBe(false)
  })
})
