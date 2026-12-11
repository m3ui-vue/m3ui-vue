import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MContextualToolbar from '../components/MContextualToolbar.vue'
import { M3_LOCALE_KEY } from '../composables/useLocale'

let wrapper: VueWrapper | undefined
const cleanup: (() => void)[] = []
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  cleanup.splice(0).forEach((f) => f())
  document.body.innerHTML = ''
  window.getSelection()?.removeAllRanges()
  vi.restoreAllMocks()
})

const reduceMotion = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)

// happy-dom has no layout: the toolbar is 200x64
beforeEach(() => {
  const w = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
  const hgt = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return this.classList?.contains('m3-contextual-toolbar') ? 200 : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList?.contains('m3-contextual-toolbar') ? 64 : 0 } })
  cleanup.push(() => {
    if (w) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', w)
    if (hgt) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', hgt)
  })
})

function rectOf(top: number, left: number, width: number, height: number) {
  return { top, left, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect
}

function targetEl(top = 300, left = 400, width = 100, height = 20) {
  const el = document.createElement('button')
  el.textContent = 'target'
  document.body.appendChild(el)
  el.getBoundingClientRect = () => rectOf(top, left, width, height)
  return el
}

const panel = () => document.querySelector<HTMLElement>('.m3-contextual-toolbar')
const buttons = (names: string[]) => () => names.map((n) => h('button', { 'data-name': n }, n))
async function flush() {
  await nextTick()
  await nextTick()
  await nextTick()
}

describe('MContextualToolbar', () => {
  it('opens above an element target, centered on it, as a labelled toolbar', async () => {
    reduceMotion()
    const target = targetEl()
    wrapper = mount(MContextualToolbar, { props: { target, open: true }, slots: { default: buttons(['bold']) }, attachTo: document.body })
    await flush()
    const p = panel()!
    expect(p).toBeTruthy()
    expect(p.getAttribute('role')).toBe('toolbar')
    expect(p.getAttribute('aria-label')).toBe('Contextual actions')
    expect(p.style.left).toBe('350px')
    expect(p.style.top).toBe(`${300 - 8 - 64}px`)
    expect(p.dataset.side).toBe('top')
    expect(p.style.transformOrigin).toBe('100px 100%')
  })

  it('flips below when there is no room above, and honours placement="bottom" and offset', async () => {
    reduceMotion()
    const target = targetEl(20)
    wrapper = mount(MContextualToolbar, { props: { target, open: true, offset: 12 }, slots: { default: buttons(['bold']) }, attachTo: document.body })
    await flush()
    expect(panel()!.style.top).toBe(`${20 + 20 + 12}px`)
    expect(panel()!.dataset.side).toBe('bottom')
    expect(panel()!.style.transformOrigin).toBe('100px 0%')

    await wrapper.setProps({ target: targetEl(300), placement: 'bottom' })
    await flush()
    expect(panel()!.style.top).toBe(`${300 + 20 + 12}px`)
  })

  it('takes a DOMRect target and keeps inside the window', async () => {
    reduceMotion()
    wrapper = mount(MContextualToolbar, { props: { target: rectOf(200, 0, 10, 10), open: true }, slots: { default: buttons(['a']) }, attachTo: document.body })
    await flush()
    // Centered would be -95: clamped to the 8px margin
    expect(panel()!.style.left).toBe('8px')
  })

  it('forwards the consumer\'s attrs to the toolbar and uses the locale', async () => {
    reduceMotion()
    wrapper = mount(MContextualToolbar, {
      props: { target: targetEl(), open: true },
      attrs: { class: 'my-bubble', 'data-x': '1' },
      slots: { default: buttons(['a']) },
      global: { provide: { [M3_LOCALE_KEY as symbol]: { contextualToolbar: 'Acciones contextuales' } } },
      attachTo: document.body,
    })
    await flush()
    expect(panel()!.classList.contains('my-bubble')).toBe(true)
    expect(panel()!.dataset.x).toBe('1')
    expect(panel()!.getAttribute('aria-label')).toBe('Acciones contextuales')
  })

  it('keeps the focus and the selection when its buttons are pressed', async () => {
    reduceMotion()
    wrapper = mount(MContextualToolbar, { props: { target: targetEl(), open: true }, slots: { default: () => [h('button', 'b'), h('input')] }, attachTo: document.body })
    await flush()
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    panel()!.querySelector('button')!.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
    const inField = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    panel()!.querySelector('input')!.dispatchEvent(inField)
    expect(inField.defaultPrevented).toBe(false)
  })

  it('opens with a text selection inside its container and closes when it collapses', async () => {
    reduceMotion()
    const editor = document.createElement('div')
    editor.contentEditable = 'true'
    editor.textContent = 'Hello selected world'
    const outside = document.createElement('p')
    outside.textContent = 'elsewhere'
    document.body.append(editor, outside)
    vi.spyOn(Range.prototype, 'getBoundingClientRect').mockReturnValue(rectOf(400, 100, 80, 18))
    wrapper = mount(MContextualToolbar, { props: { target: 'selection', container: editor }, slots: { default: buttons(['bold']) }, attachTo: document.body })
    await flush()
    expect(panel()).toBeNull()

    // Outside the container: nothing
    const sel = window.getSelection()!
    let range = document.createRange()
    range.selectNodeContents(outside)
    sel.removeAllRanges()
    sel.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    await flush()
    expect(panel()).toBeNull()

    range = document.createRange()
    range.setStart(editor.firstChild!, 6)
    range.setEnd(editor.firstChild!, 14)
    sel.removeAllRanges()
    sel.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    await flush()
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([true])
    await wrapper.setProps({ open: true })
    await flush()
    expect(panel()).toBeTruthy()
    expect(panel()!.style.left).toBe(`${140 - 100}px`)
    expect(panel()!.style.top).toBe(`${400 - 8 - 64}px`)

    sel.collapseToStart()
    document.dispatchEvent(new Event('selectionchange'))
    await flush()
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false])
  })

  it('stays closed on the selection it was dismissed on (Escape) until the selection changes', async () => {
    reduceMotion()
    const editor = document.createElement('div')
    editor.textContent = 'Some text to format'
    document.body.append(editor)
    vi.spyOn(Range.prototype, 'getBoundingClientRect').mockReturnValue(rectOf(400, 100, 80, 18))
    wrapper = mount(MContextualToolbar, {
      props: { target: 'selection', container: editor, 'onUpdate:open': (v: boolean) => wrapper!.setProps({ open: v }) },
      attachTo: document.body,
    })
    const sel = window.getSelection()!
    const select = (a: number, b: number) => {
      const r = document.createRange()
      r.setStart(editor.firstChild!, a)
      r.setEnd(editor.firstChild!, b)
      sel.removeAllRanges()
      sel.addRange(r)
      document.dispatchEvent(new Event('selectionchange'))
    }
    select(0, 4)
    await flush()
    expect(wrapper.props('open')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flush()
    expect(wrapper.props('open')).toBe(false)
    // The same selection reported again (a click on the page that doesn't change it): still closed
    document.dispatchEvent(new Event('selectionchange'))
    await flush()
    expect(wrapper.props('open')).toBe(false)
    select(5, 9)
    await flush()
    expect(wrapper.props('open')).toBe(true)
  })

  it('waits for the pointer to come up before opening on a dragged selection', async () => {
    reduceMotion()
    vi.useFakeTimers()
    cleanup.push(() => vi.useRealTimers())
    const editor = document.createElement('div')
    editor.textContent = 'Drag across me'
    document.body.append(editor)
    vi.spyOn(Range.prototype, 'getBoundingClientRect').mockReturnValue(rectOf(400, 100, 80, 18))
    wrapper = mount(MContextualToolbar, { props: { target: 'selection', container: editor }, attachTo: document.body })
    editor.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    const range = document.createRange()
    range.selectNodeContents(editor)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    expect(wrapper.emitted('update:open')).toBeUndefined()
    editor.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    vi.runAllTimers()
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([true])
  })

  it('Alt+F10 moves the focus in, arrows rove (mirrored right to left), Escape closes and gives the focus back', async () => {
    reduceMotion()
    const target = targetEl()
    target.focus()
    wrapper = mount(MContextualToolbar, {
      props: { target, open: true, 'onUpdate:open': (v: boolean) => wrapper!.setProps({ open: v }) },
      slots: { default: buttons(['bold', 'italic', 'link']) },
      attachTo: document.body,
    })
    await flush()
    const [bold, italic, link] = Array.from(panel()!.querySelectorAll('button'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', altKey: true, bubbles: true }))
    expect(document.activeElement).toBe(bold)
    const key = (k: string) => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
    key('ArrowRight')
    expect(document.activeElement).toBe(italic)
    key('End')
    expect(document.activeElement).toBe(link)
    key('ArrowRight')
    expect(document.activeElement).toBe(bold)
    key('ArrowLeft')
    expect(document.activeElement).toBe(link)

    panel()!.setAttribute('dir', 'rtl')
    key('ArrowLeft')
    expect(document.activeElement).toBe(bold)
    panel()!.removeAttribute('dir')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flush()
    expect(wrapper.props('open')).toBe(false)
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(target)
  })

  it('takes a custom shortcut, or none', async () => {
    reduceMotion()
    wrapper = mount(MContextualToolbar, { props: { target: targetEl(), open: true, shortcut: 'Ctrl+Shift+K' }, slots: { default: buttons(['a']) }, attachTo: document.body })
    await flush()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', altKey: true }))
    expect(document.activeElement).not.toBe(panel()!.querySelector('button'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', ctrlKey: true, shiftKey: true }))
    expect(document.activeElement).toBe(panel()!.querySelector('button'))
  })

  it('closes on a mousedown outside it and its target', async () => {
    reduceMotion()
    const target = targetEl()
    wrapper = mount(MContextualToolbar, { props: { target, open: true }, slots: { default: buttons(['a']) }, attachTo: document.body })
    await flush()
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    panel()!.querySelector('button')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(wrapper.emitted('update:open')).toBeUndefined()
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false])
  })

  it('renders items through MAppBarRow and emits their clicks', async () => {
    reduceMotion()
    const onClick = vi.fn()
    wrapper = mount(MContextualToolbar, {
      props: { target: targetEl(), open: true, items: [{ icon: 'format_bold', label: 'Bold', onClick }, { icon: 'link', label: 'Link' }] },
      attachTo: document.body,
    })
    await flush()
    const bold = panel()!.querySelector<HTMLElement>('[aria-label="Bold"]')!
    expect(bold).toBeTruthy()
    bold.click()
    expect(onClick).toHaveBeenCalled()
    expect((wrapper.emitted('click')![0]![0] as { label: string }).label).toBe('Bold')
  })

  it('scales and fades in from the target side, and stays until the exit finishes', async () => {
    const target = targetEl()
    wrapper = mount(MContextualToolbar, { props: { target, open: true }, slots: { default: buttons(['a']) }, attachTo: document.body })
    await flush()
    const p = panel()!
    const running = () => p.getAnimations().filter((a) => a.playState === 'running')
    expect(running().length).toBe(2)
    // Fast springs (FastSpatial / FastEffects): the pop-in is short, like a menu's
    const longest = Math.max(...running().map((a) => Number(a.effect?.getComputedTiming().duration ?? 0)))
    expect(longest).toBeLessThan(300)
    p.getAnimations().forEach((a) => a.finish())
    await wrapper.setProps({ open: false })
    await flush()
    expect(panel()).toBe(p)
    expect(p.style.opacity).toBe('0')
    p.getAnimations().forEach((a) => a.finish())
    await flush()
    await new Promise((r) => setTimeout(r, 0))
    await flush()
    expect(panel()).toBeNull()
  })
})
