import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MLogViewer from '../components/MLogViewer.vue'
import { markSegments, parseAnsi, stripAnsi } from '../composables/_ansi'

const ESC = '\x1b'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(240)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

async function setup(props: Record<string, unknown> = {}) {
  const w: any = mount(MLogViewer, { props, attachTo: document.body })
  await nextTick()
  await nextTick()
  return w
}
const scroller = (w: any) => w.find('[role="listbox"]')
const shown = (w: any) => w.findAll('[data-log-seq]')
const messages = (w: any) => w.findAll('[data-log-message]').map((m: any) => m.text())
/** Lets the scroller report a content height, and scroll to `top` (as a user would) */
async function scrollTo(w: any, top: number, height = 10000) {
  const el = scroller(w).element as HTMLElement
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => height })
  el.scrollTop = top
  await scroller(w).trigger('scroll')
  await nextTick()
}

describe('ANSI parsing', () => {
  it('keeps the 16 colors and bold, drops other escapes', () => {
    const segs = parseAnsi(`a${ESC}[1;31mred${ESC}[0m b${ESC}[2K${ESC}]0;title\x07${ESC}[92mgreen${ESC}[39m!`)
    expect(segs).toEqual([
      { text: 'a' },
      { text: 'red', fg: 1, bold: true },
      { text: ' b' },
      { text: 'green', fg: 10 },
      { text: '!' },
    ])
    expect(stripAnsi(`${ESC}[38;5;3mx${ESC}[38;2;1;2;3my`)).toBe('xy')
    expect(parseAnsi(`${ESC}[38;5;3mx`)[0]).toEqual({ text: 'x', fg: 3 })
    expect(parseAnsi(`${ESC}[44;4mx${ESC}[24;49my`)).toEqual([{ text: 'x', bg: 4, underline: true }, { text: 'y' }])
  })

  it('cuts styled runs at search matches', () => {
    const segs = parseAnsi(`ab${ESC}[31mcdef`)
    expect(markSegments(segs, [[1, 3], [4, 5]], 1)).toEqual([
      { text: 'a' },
      { text: 'b', mark: 'match' },
      { text: 'c', fg: 1, mark: 'match' },
      { text: 'd', fg: 1 },
      { text: 'e', fg: 1, mark: 'current' },
      { text: 'f', fg: 1 },
    ])
  })
})

describe('MLogViewer', () => {
  it('renders only the lines in view (virtualized), code-style and left to right', async () => {
    const lines = Array.from({ length: 1000 }, (_, i) => `line ${i}`)
    const w = await setup({ lines, follow: false, overscan: 2 })
    // 240px / 24px = 10 lines, one more cut at the edge, plus 2 overscan
    expect(shown(w).length).toBe(13)
    expect(w.attributes('dir')).toBe('ltr')
    expect(scroller(w).classes()).toContain('font-mono')
    expect(scroller(w).attributes('aria-label')).toBe('Log')
    expect(shown(w)[0]!.attributes('aria-setsize')).toBe('1000')
  })

  it('renders messages as text, never HTML, with ANSI colors as spans', async () => {
    const w = await setup({ lines: [`<img src=x onerror=alert(1)> ${ESC}[1;31mboom${ESC}[0m`] })
    expect(w.find('img').exists()).toBe(false)
    expect(messages(w)[0]).toBe('<img src=x onerror=alert(1)> boom')
    const red = w.find('[data-log-message] span')
    expect(red.text()).toBe('boom')
    expect(red.classes()).toContain('font-bold')
    expect((red.element as HTMLElement).style.color).toBe('var(--m3-ansi-1)')
  })

  it('takes structured lines with a formatted time, level, source and data', async () => {
    const time = new Date(2026, 0, 2, 13, 4, 5, 678)
    const w = await setup({ lines: [{ time, level: 'warning', message: 'disk at 91%', source: 'monitor', data: { free: 9 } }] })
    expect(w.find('[data-log-time]').text()).toBe('13:04:05.678')
    expect(w.find('[data-log-level]').text()).toBe('warn')
    expect(w.find('[data-log-source]').text()).toBe('monitor')
    expect(w.find('[data-log-seq]').attributes('aria-expanded')).toBe('false')
    await w.find('[data-log-toggle]').trigger('click')
    expect(w.find('[data-log-data]').text()).toContain('free')
  })

  it('reads levels from plain lines and filters them with the chips', async () => {
    const w = await setup({ lines: ['[INFO] started', '2026-01-01 ERROR failed', 'level=debug x', 'no level here'] })
    expect(w.findAll('[data-log-level]').map((l: any) => l.text())).toEqual(['info', 'error', 'debug'])
    const chip = w.find('[data-level="error"]')
    expect(chip.text()).toContain('1')
    await chip.find('button').trigger('click')
    expect(w.emitted('update:levels')!.at(-1)![0]).toEqual(['trace', 'debug', 'info', 'warn', 'fatal'])
    await nextTick()
    // Lines without a level stay
    expect(messages(w)).toEqual(['[INFO] started', 'level=debug x', 'no level here'])
  })

  it('highlights search matches and steps through them', async () => {
    const w = await setup({ lines: ['alpha beta', 'gamma', 'beta beta'], search: 'beta' })
    expect(w.findAll('[data-mark]').length).toBe(3)
    expect(w.find('[data-mark="current"]').text()).toBe('beta')
    expect(w.find('[data-log-count]').text()).toBe('1 of 3')
    await w.find('[data-log-next]').trigger('click')
    expect(w.find('[data-log-count]').text()).toBe('2 of 3')
    await w.find('[data-log-prev]').trigger('click')
    await w.find('[data-log-prev]').trigger('click')
    expect(w.find('[data-log-count]').text()).toBe('3 of 3')
    // Enter in the field goes to the next one, wrapping around
    await w.find('input').trigger('keydown', { key: 'Enter' })
    expect(w.find('[data-log-count]').text()).toBe('1 of 3')
  })

  it('searches with a regex when toggled, and flags an invalid one', async () => {
    const w = await setup({ lines: ['id=12', 'id=x'], search: 'id=\\d+' })
    expect(w.findAll('[data-mark]').length).toBe(0)
    await w.setProps({ regex: true })
    expect(w.findAll('[data-mark]').map((m: any) => m.text())).toEqual(['id=12'])
    await w.setProps({ search: 'id=(' })
    expect(w.find('input').attributes('aria-invalid')).toBe('true')
    expect(w.find('[data-log-count]').text()).toBe('Invalid regular expression')
  })

  it('keeps only the last maxLines, parsing appended items only', async () => {
    const lines = ['a', 'b', 'c']
    const w = await setup({ lines, maxLines: 3, lineNumbers: true })
    await w.setProps({ lines: [...lines, 'd', 'e'] })
    expect(messages(w)).toEqual(['c', 'd', 'e'])
    // Numbers count from the first line received
    expect(shown(w)[0]!.text()).toContain('3')
    // The app trimming its own array from the front is still an append
    await w.setProps({ lines: ['d', 'e', 'f'] })
    expect(messages(w)).toEqual(['d', 'e', 'f'])
    // An unrelated array starts over
    await w.setProps({ lines: ['x'] })
    expect(messages(w)).toEqual(['x'])
  })

  it('follows new lines, pauses when scrolled up and counts what arrives meanwhile', async () => {
    const lines = Array.from({ length: 100 }, (_, i) => `l${i}`)
    const w = await setup({ lines })
    const el = scroller(w).element as HTMLElement
    await scrollTo(w, 2160, 2400)
    // Scrolling up pauses following
    await scrollTo(w, 1000, 2400)
    expect(w.emitted('update:follow')!.at(-1)).toEqual([false])
    await w.setProps({ follow: false, lines: [...lines, 'n1', 'n2'] })
    await nextTick()
    const jump = w.find('[data-log-jump]')
    expect(jump.text()).toContain('2 new lines')
    await jump.trigger('click')
    expect(w.emitted('update:follow')!.at(-1)).toEqual([true])
    await w.setProps({ follow: true })
    await nextTick()
    expect(el.scrollTop).toBe(2400 - 240)
  })

  it('exposes clear() and append()', async () => {
    const w = await setup({ lines: ['a'] })
    w.vm.append('b', { message: 'c', level: 'error' })
    await nextTick()
    expect(messages(w)).toEqual(['a', 'b', 'c'])
    w.vm.clear()
    await nextTick()
    expect(shown(w).length).toBe(0)
    expect(w.emitted('clear')).toHaveLength(1)
    expect(w.find('[data-log-empty]').text()).toBe('No log lines yet')
    // The app's array keeps feeding new lines only
    await w.setProps({ lines: ['a', 'z'] })
    expect(messages(w)).toEqual(['z'])
  })

  it('moves the active line with the keyboard, opens its data and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const w = await setup({ lines: ['one', { message: 'two', data: { a: 1 } }, 'three'], follow: false })
    const list = scroller(w)
    await list.trigger('keydown', { key: 'Home' })
    expect(list.attributes('aria-activedescendant')).toBe(shown(w)[0]!.attributes('id'))
    await list.trigger('keydown', { key: 'ArrowDown' })
    expect(shown(w)[1]!.attributes('aria-selected')).toBe('true')
    await list.trigger('keydown', { key: 'Enter' })
    expect(w.find('[data-log-data]').exists()).toBe(true)
    await list.trigger('keydown', { key: 'ArrowLeft' })
    expect(w.find('[data-log-data]').exists()).toBe(false)
    await list.trigger('keydown', { key: 'c', ctrlKey: true })
    expect(writeText).toHaveBeenCalledWith('two {"a":1}')
    await w.find('[data-log-copy-all]').trigger('click')
    expect(writeText).toHaveBeenLastCalledWith('one\ntwo {"a":1}\nthree')
  })

  it('toggles wrapping', async () => {
    const w = await setup({ lines: ['a long line'] })
    expect(w.find('[data-log-message]').classes()).toContain('whitespace-pre')
    await w.find('[data-log-wrap]').trigger('click')
    expect(w.emitted('update:wrap')!.at(-1)).toEqual([true])
    await w.setProps({ wrap: true })
    expect(w.find('[data-log-message]').classes()).toContain('whitespace-pre-wrap')
  })
})

describe('MLogViewer variant', () => {
  const lines = [{ level: 'error', message: 'boom', data: { a: 1 } }, { level: 'info', message: 'ok' }]

  it('keeps the outlined look and text levels by default', async () => {
    const w = await setup({ lines })
    expect(w.classes()).toEqual(expect.arrayContaining(['rounded-md', 'border']))
    expect(w.find('[data-log-level]').classes()).toContain('font-bold')
    expect(shown(w)[0].classes()).toContain('bg-error-container/35')
    expect(w.findComponent({ name: 'MIconButton' }).props('morph')).toBe(false)
    w.unmount()
  })

  it('expressive: tonal tile, level pills, rounded lines carrying the level tone, morphing toggles', async () => {
    const w = await setup({ lines, variant: 'expressive' })
    expect(w.classes()).toEqual(expect.arrayContaining(['m3-log-viewer', 'm3-editor-x', 'rounded-xl']))
    expect(w.classes()).not.toContain('border')
    const pill = w.find('[data-log-level]')
    expect(pill.classes()).toEqual(expect.arrayContaining(['rounded-full', 'bg-error-container']))
    const row = shown(w)[0]
    expect(row.classes()).toContain('px-1.5')
    expect(row.element.firstElementChild!.className).toContain('rounded-md')
    expect(row.element.firstElementChild!.className).toContain('bg-error-container/35')
    expect(w.findComponent({ name: 'MIconButton' }).props('morph')).toBe(true)
    await w.find('[data-log-toggle]').trigger('click')
    expect(w.find('[data-log-data] .m3-editor-x').exists()).toBe(true)
    w.unmount()
  })

  it('expressive-contained: the lines sit in a surface tile', async () => {
    const w = await setup({ lines, variant: 'expressive-contained' })
    expect(w.classes()).toContain('m3-editor-x-contained')
    expect(scroller(w).element.parentElement!.className).toContain('rounded-lg-increased')
    w.unmount()
  })
})
