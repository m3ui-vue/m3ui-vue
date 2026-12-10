import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { EditorView } from '@codemirror/view'
import MCodeEditor from '../components/MCodeEditor.vue'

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
