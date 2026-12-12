import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MThinking from '../components/MThinking.vue'
import MToolCallCard from '../components/MToolCallCard.vue'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('MThinking', () => {
  it('says Thinking while running and how long it took after', async () => {
    vi.useFakeTimers()
    const w = mount(MThinking, { props: { status: 'running', content: 'Hmm' } })
    expect(w.text()).toContain('Thinking…')
    vi.advanceTimersByTime(2400)
    await w.setProps({ status: 'done' })
    expect(w.text()).toContain('Thought for 2.4s')
  })

  it('uses a given duration and opens to the reasoning', async () => {
    const w = mount(MThinking, { props: { duration: 12_000, content: 'Step one' } })
    expect(w.text()).toContain('Thought for 12s')
    const head = w.find('button')
    expect(head.attributes('aria-expanded')).toBe('false')
    await head.trigger('click')
    expect(w.emitted('update:open')![0]).toEqual([true])
    expect(w.find('button').attributes('aria-expanded')).toBe('true')
  })
})

describe('MToolCallCard', () => {
  it('labels each status and shows arguments as a JSON tree', async () => {
    const w = mount(MToolCallCard, { props: { name: 'search_web', status: 'running', args: { q: 'vue' } } })
    expect(w.text()).toContain('Running search_web')
    expect(w.attributes('data-status')).toBe('running')
    await w.setProps({ status: 'error', error: 'Timed out' })
    expect(w.text()).toContain('search_web failed')
    expect(w.find('[role="alert"]').text()).toContain('Timed out')
    await w.setProps({ status: 'done', result: 'three hits', duration: 1500 })
    expect(w.text()).toContain('Ran search_web')
    expect(w.text()).toContain('1.5s')
    expect(w.findComponent({ name: 'MJsonViewer' }).exists()).toBe(true)
    expect(w.find('pre').text()).toBe('three hits')
  })
})
