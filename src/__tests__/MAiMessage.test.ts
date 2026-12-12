import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MAiMessage from '../components/MAiMessage.vue'
import MAiMarkdownMessage from '../components/MAiMarkdownMessage.vue'
import { formatElapsed, splitCodeFences } from '../composables/_aiKit'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('AI kit helpers', () => {
  it('splits text at code fences, an unclosed one running to the end', () => {
    expect(splitCodeFences('Hi\n```ts\nconst a = 1\n```\nBye')).toEqual([
      { type: 'text', text: 'Hi' },
      { type: 'code', lang: 'ts', code: 'const a = 1', open: false },
      { type: 'text', text: 'Bye' },
    ])
    expect(splitCodeFences('Look:\n```py\nprint(1)')).toEqual([
      { type: 'text', text: 'Look:' },
      { type: 'code', lang: 'py', code: 'print(1)', open: true },
    ])
    expect(splitCodeFences('plain\n\ntext')).toEqual([{ type: 'text', text: 'plain\n\ntext' }])
  })

  it('formats elapsed times', () => {
    expect(formatElapsed(2400)).toBe('2.4s')
    expect(formatElapsed(42_000)).toBe('42s')
    expect(formatElapsed(65_000)).toBe('1m 5s')
    expect(formatElapsed(120_000)).toBe('2m')
  })
})

function file(name: string, type: string, size = 10) {
  const f = new File(['x'.repeat(size)], name, { type })
  return f
}

describe('MAiMessage', () => {
  it('renders text and fenced code with a copy button', () => {
    const w = mount(MAiMessage, { props: { content: 'Here:\n```js\nlet a = 1\n```' } })
    expect(w.find('p').text()).toBe('Here:')
    expect(w.find('pre').text()).toBe('let a = 1')
    expect(w.find('.m3-ai-code').text()).toContain('js')
    expect(w.find('.m3-ai-code button[aria-label="Copy code"]').exists()).toBe(true)
  })

  it('holds back the actions and marks itself busy while streaming', async () => {
    const w = mount(MAiMessage, { props: { content: 'Hel', streaming: true } })
    expect(w.attributes('aria-busy')).toBe('true')
    expect(w.classes()).toContain('m3-ai-message--streaming')
    expect(w.find('.m3-ai-actions').exists()).toBe(false)
    await w.setProps({ content: 'Hello', streaming: false })
    expect(w.attributes('aria-busy')).toBeUndefined()
    expect(w.findAll('.m3-ai-actions button')).toHaveLength(4)
  })

  it('shows a cursor before the first chunk', () => {
    const w = mount(MAiMessage, { props: { content: '', streaming: true } })
    expect(w.find('.m3-ai-cursor').exists()).toBe(true)
  })

  it('toggles the thumbs through v-model:feedback and emits regenerate', async () => {
    const w = mount(MAiMessage, { props: { content: 'ok' } })
    await w.find('button[aria-label="Good response"]').trigger('click')
    expect(w.emitted('update:feedback')![0]).toEqual(['up'])
    await w.setProps({ feedback: 'up' })
    await w.find('button[aria-label="Good response"]').trigger('click')
    expect(w.emitted('update:feedback')![1]).toEqual([null])
    await w.find('button[aria-label="Regenerate"]').trigger('click')
    expect(w.emitted('regenerate')).toHaveLength(1)
  })

  it('draws a user message as a bubble without actions', () => {
    const w = mount(MAiMessage, { props: { role: 'user', content: 'Hi' } })
    expect(w.find('.m3-ai-body').classes()).toContain('bg-secondary-container')
    expect(w.find('.m3-ai-actions').exists()).toBe(false)
  })

  it('reveals bursty chunks gradually with smooth', async () => {
    let frame: FrameRequestCallback | null = null
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frame = cb; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = null })
    const w = mount(MAiMessage, { props: { content: '', streaming: true, smooth: true } })
    await w.setProps({ content: 'x'.repeat(300) })
    expect(w.find('p').exists()).toBe(false)
    frame!(16)
    await nextTick()
    const shown = w.find('p').text().length
    expect(shown).toBeGreaterThan(0)
    expect(shown).toBeLessThan(300)
    vi.unstubAllGlobals()
  })

  it('shows an error with a retry', async () => {
    const w = mount(MAiMessage, { props: { content: '', error: 'Network error' } })
    expect(w.find('[role="alert"]').text()).toContain('Network error')
    // Nothing to copy or rate yet
    expect(w.find('.m3-ai-actions').exists()).toBe(false)
    await w.find('[role="alert"] button').trigger('click')
    expect(w.emitted('regenerate')).toHaveLength(1)
  })
})

describe('MAiMarkdownMessage', () => {
  it('renders markdown with a copy button on every code block', async () => {
    const w = mount(MAiMarkdownMessage, { props: { content: '**bold**\n\n```\ncode\n```' }, attachTo: document.body })
    await vi.waitFor(() => expect(w.find('strong').exists()).toBe(true), { timeout: 5000 })
    expect(w.find('.m3-code-copy').exists()).toBe(true)
    await w.find('button[aria-label="Regenerate"]').trigger('click')
    expect(w.emitted('regenerate')).toHaveLength(1)
  })
})
