import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MMarkdown from '../components/MMarkdown.vue'

async function render(source: string, props: Record<string, unknown> = {}) {
  const w = mount(MMarkdown, { props: { source, ...props }, attachTo: document.body })
  // markdown-it and highlight.js load on mount
  await vi.waitFor(() => expect(w.element.innerHTML).not.toBe(''), { timeout: 5000 })
  await flushPromises()
  return w
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('MMarkdown', () => {
  it('renders headings, emphasis, lists and tables', async () => {
    const w = await render('# Title\n\nSome **bold** and *it*.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |')
    expect(w.find('h1').text()).toBe('Title')
    expect(w.find('strong').text()).toBe('bold')
    expect(w.find('em').text()).toBe('it')
    expect(w.findAll('li').map((l) => l.text())).toEqual(['one', 'two'])
    expect(w.findAll('td').map((c) => c.text())).toEqual(['1', '2'])
  })

  it('never renders raw HTML, and drops javascript: links', async () => {
    const w = await render('<img src=x onerror="alert(1)"> <script>alert(2)</script>\n\n[click](javascript:alert(3))')
    expect(w.find('img').exists()).toBe(false)
    expect(w.find('script').exists()).toBe(false)
    expect(w.text()).toContain('<img src=x')
    expect(w.find('a').exists()).toBe(false)
  })

  it('opens links in a new tab, safely; linkify and breaks can be turned off', async () => {
    const w = await render('[docs](https://m3ui.dev) and https://example.com\nnext line')
    const links = w.findAll('a')
    expect(links.map((a) => a.attributes('href'))).toEqual(['https://m3ui.dev', 'https://example.com'])
    for (const a of links) {
      expect(a.attributes('target')).toBe('_blank')
      expect(a.attributes('rel')).toBe('noopener noreferrer')
    }
    expect(w.find('br').exists()).toBe(true)
    const plain = await render('https://example.com\nnext line', { linkify: false, breaks: false })
    expect(plain.find('a').exists()).toBe(false)
    expect(plain.find('br').exists()).toBe(false)
  })

  it('highlights fenced code by language and marks the lines asked for', async () => {
    const w = await render('```js {2,4-5}\nconst a = 1\nconst b = 2\n// c\nlet d\nlet e\n```')
    const code = w.find('pre code')
    expect(code.classes()).toContain('language-js')
    expect(code.find('.hljs-keyword').exists()).toBe(true)
    const lines = code.findAll('.m3-code-line')
    expect(lines).toHaveLength(5)
    expect(lines.map((l) => l.classes().includes('m3-line-hl'))).toEqual([false, true, false, true, true])
  })

  it('marked lines stay siblings when a highlighted token spans several lines', async () => {
    const w = await render('```js {1}\n/* a\nb */\nlet x\n```')
    const code = w.find('pre code').element
    const lines = [...code.children]
    expect(lines.map((l) => l.className)).toEqual(['m3-code-line m3-line-hl', 'm3-code-line', 'm3-code-line'])
    expect(lines.map((l) => l.textContent)).toEqual(['/* a\n', 'b */\n', 'let x\n'])
    // The comment keeps its color on both of its lines
    expect(lines[0]!.querySelector('.hljs-comment')!.textContent).toBe('/* a')
    expect(lines[1]!.querySelector('.hljs-comment')!.textContent).toBe('b */')
  })

  it('an unknown language is escaped as plain text', async () => {
    const w = await render('```nope\n<b>x</b>\n```')
    expect(w.find('pre code b').exists()).toBe(false)
    expect(w.find('pre code').text()).toBe('<b>x</b>')
  })

  it('a copy button copies the block and shows a check for a moment', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const w = await render('```ts copy\nconst x = 1\n```')
    vi.useFakeTimers()
    const btn = w.find('.m3-code-copy')
    expect(btn.attributes('title')).toBe('Copy code')
    await btn.trigger('click')
    expect(writeText).toHaveBeenCalledWith('const x = 1\n')
    expect(btn.text()).toBe('check')
    vi.advanceTimersByTime(1500)
    expect(btn.text()).toBe('content_copy')
  })

  it('re-renders when the source changes', async () => {
    const w = await render('first')
    await w.setProps({ source: '## second' })
    await nextTick()
    expect(w.find('h2').text()).toBe('second')
  })

  it('copyCode gives every code block a visible copy button', async () => {
    const plain = await render('```ts\nconst x = 1\n```')
    expect(plain.find('.m3-code-copy').exists()).toBe(false)
    const w = await render('```ts\nconst x = 1\n```\n\n```\nmore\n```', { copyCode: true })
    const btns = w.findAll('.m3-code-copy')
    expect(btns).toHaveLength(2)
    expect(btns[0]!.classes()).toContain('m3-code-copy--shown')
    expect(btns[0]!.attributes('aria-label')).toBe('Copy code')
  })
})

describe('MMarkdown variant', () => {
  it('keeps the standard blocks by default', async () => {
    const w = await render('> quote')
    expect(w.classes()).not.toContain('m3-markdown-x')
    expect(w.attributes('data-variant')).toBeUndefined()
  })

  it('expressive restyles the blocks; contained also puts the document in a tonal card', async () => {
    const w = await render('> quote', { variant: 'expressive' })
    expect(w.classes()).toContain('m3-markdown-x')
    expect(w.classes()).not.toContain('bg-surface-container')
    const c = await render('> quote', { variant: 'expressive-contained' })
    expect(c.classes()).toEqual(expect.arrayContaining(['m3-markdown-x', 'm3-markdown-x-contained', 'rounded-xl-increased', 'bg-surface-container']))
    expect(c.attributes('data-variant')).toBe('expressive-contained')
  })
})
