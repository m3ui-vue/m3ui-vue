import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MMarkdown from '../components/MMarkdown.vue'
import { _resetKatex, registerKatex } from '../composables/_katex'

async function render(source: string, props: Record<string, unknown> = {}) {
  const w = mount(MMarkdown, { props: { source, ...props }, attachTo: document.body })
  await vi.waitFor(() => expect(w.element.innerHTML).not.toBe(''), { timeout: 5000 })
  await flushPromises()
  return w
}

const loader = () => import('katex')

afterEach(() => {
  vi.restoreAllMocks()
  _resetKatex()
  document.body.innerHTML = ''
})

describe('MMarkdown math', () => {
  it('leaves dollars alone without math', async () => {
    const w = await render('Costs $x$ and $$y$$')
    expect(w.find('.katex').exists()).toBe(false)
    expect(w.text()).toContain('$x$')
  })

  it('typesets inline and display math with a loader', async () => {
    const w = await render('The area is $\\pi r^2$, see:\n\n$$\n\\int_0^1 x\\,dx = \\frac{1}{2}\n$$\n\nDone.', { math: loader })
    const inline = w.find('.m3-math')
    expect(inline.find('.katex').exists()).toBe(true)
    expect(inline.find('.katex-display').exists()).toBe(false)
    const block = w.find('div.m3-math-block')
    expect(block.find('.katex-display').exists()).toBe(true)
    expect(block.html()).toContain('mfrac')
    expect(w.findAll('p').at(-1)!.text()).toBe('Done.')
  })

  it('reads one-line $$…$$ blocks and $$ inside a paragraph', async () => {
    const w = await render('$$a^2$$\n\nInline $$b^2$$ here', { math: loader })
    expect(w.find('div.m3-math-block .katex-display').exists()).toBe(true)
    expect(w.find('p span.m3-math-block .katex-display').exists()).toBe(true)
  })

  it('keeps prices, escaped dollars and code as they are', async () => {
    const w = await render('From $5 to $10, a \\$ sign, `$x$` in code', { math: loader })
    expect(w.find('.katex').exists()).toBe(false)
    expect(w.text()).toContain('From $5 to $10, a $ sign')
    expect(w.find('code').text()).toBe('$x$')
  })

  it('shows broken TeX in the error color with the message', async () => {
    const w = await render('Bad $\\frac{a$ formula', { math: loader })
    const err = w.find('.m3-math-error')
    expect(err.text()).toBe('\\frac{a')
    expect(err.attributes('title')).toBeTruthy()
  })

  it('math (true) uses the KaTeX /math-tex registers', async () => {
    registerKatex(loader)
    const w = await render('$x^2$', { math: true })
    expect(w.find('.katex').exists()).toBe(true)
  })

  it('without KaTeX shows the source as code and warns once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const w = await render('$x^2$ and\n\n$$y$$', { math: true })
    const raw = w.findAll('code.m3-math-raw')
    expect(raw.map((c) => c.text())).toEqual(['$x^2$', '$$y$$'])
    const failing = await render('$z$', { math: () => Promise.reject(new Error('Cannot find module katex')) })
    expect(failing.find('code.m3-math-raw').text()).toBe('$z$')
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('turning math on later typesets once KaTeX arrives', async () => {
    const w = await render('$x$')
    expect(w.find('.katex').exists()).toBe(false)
    await w.setProps({ math: loader })
    await vi.waitFor(() => expect(w.find('.katex').exists()).toBe(true))
    await w.setProps({ math: false })
    await nextTick()
    expect(w.find('.katex').exists()).toBe(false)
  })
})
