import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { EditorView } from '@codemirror/view'
import { foldAll } from '@codemirror/language'
import MCodeEditor from '../components/MCodeEditor.vue'
import { M3_LOCALE_KEY } from '../composables/useLocale'
import { esLocale } from '../locales'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function setup(props: Record<string, unknown> = {}) {
  const w: any = mount(MCodeEditor, {
    props: { modelValue: 'const a = 1', 'onUpdate:modelValue': (v: string) => w.setProps({ modelValue: v }), ...props },
    attachTo: document.body,
  })
  // CodeMirror's modules load on mount
  await vi.waitFor(() => expect(w.find('.cm-editor').exists()).toBe(true), { timeout: 10000 })
  await flushPromises()
  return w
}
// The EditorView of a mounted editor
const viewOf = (w: any) => EditorView.findFromDOM(w.find('.cm-editor').element as HTMLElement)!

describe('MCodeEditor', () => {
  it('shows the source and its language\'s name', async () => {
    const w = await setup({ language: 'python', modelValue: 'print(1)' })
    expect(w.text()).toContain('Python')
    expect(w.find('.cm-content').text()).toContain('print(1)')
    w.unmount()
  })

  it('emits what is typed and follows v-model changes', async () => {
    const w = await setup()
    const view = viewOf(w)
    view.dispatch({ changes: { from: view.state.doc.length, insert: ';' } })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['const a = 1;'])
    await w.setProps({ modelValue: 'let b = 2' })
    await nextTick()
    expect(viewOf(w).state.doc.toString()).toBe('let b = 2')
    w.unmount()
  })

  it('readonly: the editor refuses edits from the user', async () => {
    const w = await setup({ readonly: true })
    expect(viewOf(w).state.readOnly).toBe(true)
    expect(w.find('.cm-content').attributes('aria-readonly')).toBe('true')
    w.unmount()
  })

  it('plain text gets the locale\'s name; line numbers can go', async () => {
    const w = await setup({ language: 'plain', lineNumbers: false })
    expect(w.text()).toContain('Plain text')
    expect(w.find('.cm-lineNumbers').exists()).toBe(false)
    w.unmount()
    const numbered = await setup({ lineNumbers: true })
    expect(numbered.find('.cm-lineNumbers').exists()).toBe(true)
    numbered.unmount()
  })

  it('the copy button copies the source and says so for a moment', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const w = await setup()
    vi.useFakeTimers()
    const btn = w.find('button[aria-label="Copy code"]')
    await btn.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('const a = 1')
    expect(w.find('button[aria-label="Copied"]').exists()).toBe(true)
    vi.advanceTimersByTime(1500)
    await nextTick()
    expect(w.find('button[aria-label="Copy code"]').exists()).toBe(true)
    w.unmount()
  })

  it('unmounted before CodeMirror is ready, it never builds an editor (whose window listeners would leak)', async () => {
    const w = mount(MCodeEditor, { props: { modelValue: 'x' }, attachTo: document.body })
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    w.unmount()
    await new Promise((r) => setTimeout(r, 50))
    await flushPromises()
    const added = add.mock.calls.filter(([type]) => type === 'resize').length
    const removed = remove.mock.calls.filter(([type]) => type === 'resize').length
    expect(added - removed).toBe(0)
    add.mockRestore()
    remove.mockRestore()
  })

  it('validates with rules, the error going on the editor', async () => {
    const w = await setup({ modelValue: '', rules: [(v: string) => !!v || 'Write something'] })
    expect(await w.vm.validate()).toBe(false)
    await nextTick()
    expect(w.text()).toContain('Write something')
    expect(w.find('[aria-invalid="true"]').exists()).toBe(true)
    w.vm.resetValidation()
    await nextTick()
    expect(w.text()).not.toContain('Write something')
    w.unmount()
  })
})

describe('MCodeEditor variant', () => {
  it('keeps the outlined look by default', async () => {
    const w = await setup()
    const root = w.find('[aria-invalid], div[dir="ltr"]')
    expect(root.classes()).toEqual(expect.arrayContaining(['rounded-lg', 'border', 'border-outline-variant']))
    expect(root.attributes('data-variant')).toBeUndefined()
    expect(w.find('[data-code-cursor]').exists()).toBe(false)
    w.unmount()
  })

  it('expressive: a tonal tile, language and cursor pills that follow the cursor', async () => {
    const w = await setup({ variant: 'expressive', modelValue: 'ab\ncdef' })
    const root = w.find('div[dir="ltr"]')
    expect(root.classes()).toEqual(expect.arrayContaining(['m3-editor-x', 'rounded-xl', 'bg-surface-container-low']))
    expect(root.classes()).not.toContain('border')
    expect(root.attributes('data-variant')).toBe('expressive')
    expect(w.find('[data-code-language]').text()).toContain('JavaScript')
    expect(w.find('[data-code-cursor]').text()).toBe('Ln 1, Col 1')
    const view = viewOf(w)
    view.dispatch({ selection: { anchor: 5 } })
    await nextTick()
    expect(w.find('[data-code-cursor]').text()).toBe('Ln 2, Col 3')
    w.unmount()
  })

  it('read-only: no cursor pill and no active line, unless the pill is asked for', async () => {
    const w = await setup({ variant: 'expressive', readonly: true, modelValue: 'ab\ncd' })
    expect(w.find('[data-code-language]').exists()).toBe(true)
    expect(w.find('[data-code-cursor]').exists()).toBe(false)
    expect(w.find('.cm-activeLine').exists()).toBe(false)
    await w.setProps({ cursorPosition: true })
    expect(w.find('[data-code-cursor]').exists()).toBe(true)

    const editable = await setup({ variant: 'expressive', cursorPosition: false })
    expect(editable.find('[data-code-cursor]').exists()).toBe(false)
    expect(editable.find('.cm-activeLine').exists()).toBe(true)
  })

  it('expressive-contained: the code sits in a surface tile inside a tonal frame', async () => {
    const w = await setup({ variant: 'expressive-contained' })
    expect(w.find('div[dir="ltr"]').classes()).toEqual(expect.arrayContaining(['m3-editor-x-contained', 'bg-surface-container', 'rounded-xl-increased']))
    expect(w.find('.code-editor-container').classes()).toEqual(expect.arrayContaining(['bg-surface', 'rounded-lg-increased']))
    w.unmount()
  })

  it('expressive with an error shows the error ring', async () => {
    const w = await setup({ variant: 'expressive', error: 'Bad' })
    expect(w.find('div[dir="ltr"]').classes()).toContain('outline-error')
    w.unmount()
  })

  it('fold arrows and the folded chip use the library tooltip and the locale, not native titles', async () => {
    const code = 'function a() {\n  return 1\n}\n'
    const w: any = mount(MCodeEditor, {
      props: { modelValue: code },
      attachTo: document.body,
      global: { provide: { [M3_LOCALE_KEY as symbol]: esLocale } },
    })
    await vi.waitFor(() => expect(w.find('.cm-editor').exists()).toBe(true), { timeout: 10000 })
    await flushPromises()
    const view = viewOf(w)
    expect(view.state.phrase('Fold line')).toBe('Contraer línea')
    expect(view.state.phrase('to')).toBe('a')
    // The first marker is CodeMirror's hidden spacer (it sizes the gutter); the last one is on line 1
    const lineArrow = () => w.findAll('.m3-code-fold').at(-1)
    await vi.waitFor(() => expect(w.findAll('.m3-code-fold').length).toBeGreaterThan(1))
    const arrow = lineArrow()
    expect(arrow.text()).toBe('keyboard_arrow_down')
    expect(arrow.attributes('title')).toBeUndefined()
    foldAll(view)
    await nextTick()
    const chip = w.find('.m3-code-folded')
    expect(chip.exists()).toBe(true)
    expect(chip.attributes('title')).toBeUndefined()
    expect(chip.text()).toBe('more_horiz')
    expect(chip.attributes('aria-label')).toBe('Código contraído')
    expect(w.find('.cm-foldPlaceholder').exists()).toBe(false)
    expect(lineArrow().text()).toBe('chevron_right')
    // The tooltip is v-tooltip's: hovering the arrow shows it after the delay
    vi.useFakeTimers()
    lineArrow().element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    vi.advanceTimersByTime(700)
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Expandir línea')
    w.unmount()
  })
})
