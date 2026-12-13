import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MAgentGraph from '../components/MAgentGraph.vue'
import type { AgentGraphLink, AgentGraphNode } from '../components/MAgentGraph.vue'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const nodes: AgentGraphNode[] = [
  { id: 'planner', label: 'Planner', status: 'done', duration: '1.2 s' },
  { id: 'search', label: 'Web search', kind: 'tool', status: 'running' },
  { id: 'writer', label: 'Writer', status: 'idle', detail: { draft: 'pending' } },
]
const links: AgentGraphLink[] = [
  { source: 'planner', target: 'search', label: 'query', active: true },
  { source: 'search', target: 'writer' },
]

async function graph(props: Record<string, unknown> = {}) {
  const w = mount(MAgentGraph, { props: { nodes, links, ...props }, attachTo: document.body })
  await flushPromises()
  await nextTick()
  return w
}

describe('MAgentGraph', () => {
  it('draws each node with its status', async () => {
    const w = await graph()
    const statuses = w.findAll('.m3-agent-graph__node').map((n) => n.attributes('data-status'))
    expect(statuses).toEqual(['done', 'running', 'idle'])
    expect(w.text()).toContain('Web search')
    expect(w.find('.m3-agent-graph__node--running').exists()).toBe(true)
    expect(w.find('[role="img"][aria-label="Done"]').exists()).toBe(true)
    w.unmount()
  })

  it('lays the run out left to right', async () => {
    const w = await graph()
    const x = (id: string) => parseFloat((w.find(`[data-flow-node="${id}"]`).element as HTMLElement).style.transform.match(/translate\(([-\d.]+)px/)?.[1] ?? 'NaN')
    expect(x('search')).toBeGreaterThan(x('planner'))
    expect(x('writer')).toBeGreaterThan(x('search'))
    w.unmount()
  })

  it('keeps positions when a status changes and opens details on click', async () => {
    const w = await graph()
    const before = (w.find('[data-flow-node="writer"]').element as HTMLElement).style.transform
    await w.setProps({ nodes: nodes.map((n) => (n.id === 'search' ? { ...n, status: 'done' } : n)) })
    await flushPromises()
    expect((w.find('[data-flow-node="writer"]').element as HTMLElement).style.transform).toBe(before)
    await w.setProps({ selected: 'writer' })
    expect(w.find('aside').text()).toContain('Writer')
    expect(w.find('aside').text()).toContain('draft')
    w.unmount()
  })
})
