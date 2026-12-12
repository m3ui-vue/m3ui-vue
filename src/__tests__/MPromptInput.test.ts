import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MPromptInput from '../components/MPromptInput.vue'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

function file(name: string, type: string, size = 10) {
  return new File(['x'.repeat(size)], name, { type })
}

describe('MPromptInput', () => {
  it('sends on Enter and clears; Shift+Enter does not send', async () => {
    const w = mount(MPromptInput, { props: { modelValue: 'hello ', 'onUpdate:modelValue': (v: string) => w.setProps({ modelValue: v }) } })
    const ta = w.find('textarea')
    await ta.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(w.emitted('send')).toBeUndefined()
    await ta.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')![0]).toEqual(['hello', []])
    expect(w.props('modelValue')).toBe('')
  })

  it('with submitOn="mod-enter", Enter breaks the line and Ctrl+Enter sends', async () => {
    const w = mount(MPromptInput, { props: { modelValue: 'hi', submitOn: 'mod-enter' } })
    const ta = w.find('textarea')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')).toBeUndefined()
    await ta.trigger('keydown', { key: 'Enter', ctrlKey: true })
    expect(w.emitted('send')).toHaveLength(1)
  })

  it("doesn't send empty text, and the send button is disabled", async () => {
    const w = mount(MPromptInput, { props: { modelValue: '   ' } })
    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')).toBeUndefined()
    expect(w.find('button[aria-label="Send"]').attributes('disabled')).toBeDefined()
  })

  it('shows a stop button while streaming, which emits stop; Enter waits', async () => {
    const w = mount(MPromptInput, { props: { modelValue: 'next', streaming: true } })
    expect(w.find('button[aria-label="Send"]').exists()).toBe(false)
    await w.find('button[aria-label="Stop generating"]').trigger('click')
    expect(w.emitted('stop')).toHaveLength(1)
    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')).toBeUndefined()
  })

  it('counts characters and blocks sending past maxLength', async () => {
    const w = mount(MPromptInput, { props: { modelValue: 'abcdef', maxLength: 5 } })
    expect(w.text()).toContain('6/5')
    expect(w.find('textarea').attributes('aria-invalid')).toBe('true')
    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')).toBeUndefined()
    await w.setProps({ modelValue: 'abc' })
    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')).toHaveLength(1)
  })

  it('attaches pasted images with a preview, filters by accept, and removes them', async () => {
    const create = vi.fn(() => 'blob:preview')
    const revoke = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }))
    let list: unknown[] = []
    const w = mount(MPromptInput, {
      props: { attachable: true, accept: 'image/*', attachments: [], 'onUpdate:attachments': (v: unknown[]) => { list = v; w.setProps({ attachments: v as never }) } },
    })
    const paste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', { value: { files: [file('shot.png', 'image/png'), file('notes.txt', 'text/plain')] } })
    w.find('textarea').element.dispatchEvent(paste)
    await nextTick()
    expect(paste.defaultPrevented).toBe(true)
    expect(list).toHaveLength(1)
    expect(w.emitted('reject')![0]![1]).toBe('type')
    expect(w.find('img').attributes('src')).toBe('blob:preview')
    await w.find('button[aria-label="Remove shot.png"]').trigger('click')
    expect(list).toHaveLength(0)
    expect(revoke).toHaveBeenCalledWith('blob:preview')
    expect(w.emitted('remove')).toHaveLength(1)
  })

  it('takes dropped files and enforces maxFiles', async () => {
    const w = mount(MPromptInput, { props: { attachable: true, maxFiles: 1 } })
    const dt = { types: ['Files'], files: [file('a.pdf', 'application/pdf'), file('b.pdf', 'application/pdf')], dropEffect: '' }
    const drag = (type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(e, 'dataTransfer', { value: dt })
      w.element.dispatchEvent(e)
    }
    drag('dragenter')
    await nextTick()
    expect(w.text()).toContain('Drop files to attach')
    drag('drop')
    await nextTick()
    expect(w.emitted('attach')![0]![0]).toHaveLength(1)
    expect(w.emitted('reject')![0]![1]).toBe('count')
    expect(w.text()).toContain('a.pdf')
    expect(w.text()).not.toContain('Drop files to attach')
  })

  it('opens slash commands, moves with the arrows and inserts the chosen one', async () => {
    const commands = [
      { trigger: '/', value: 'summarize', description: 'Summarize the page' },
      { trigger: '/', value: 'translate' },
      { trigger: '@', value: 'ana', label: 'Ana' },
    ]
    const w = mount(MPromptInput, {
      attachTo: document.body,
      props: { commands, modelValue: '', 'onUpdate:modelValue': (v: string) => w.setProps({ modelValue: v }) },
    })
    const ta = w.find('textarea')
    await ta.setValue('/')
    ;(ta.element as HTMLTextAreaElement).setSelectionRange(1, 1)
    await ta.trigger('input')
    expect(w.findAll('[role="option"]')).toHaveLength(2)
    expect(ta.attributes('aria-expanded')).toBe('true')
    await ta.trigger('keydown', { key: 'ArrowDown' })
    expect(w.findAll('[role="option"]')[1]!.attributes('aria-selected')).toBe('true')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')).toBeUndefined()
    expect(w.emitted('command')![0]![0]).toMatchObject({ value: 'translate' })
    expect(w.props('modelValue')).toBe('/translate ')
    expect(w.find('[role="listbox"]').exists()).toBe(false)

    // A mention mid-text, filtered by the query
    await ta.setValue('hi @a')
    ;(ta.element as HTMLTextAreaElement).setSelectionRange(5, 5)
    await ta.trigger('input')
    expect(w.findAll('[role="option"]').map((o) => o.text())).toEqual(['Ana'])
    expect(w.emitted('trigger')!.at(-1)).toEqual([{ trigger: '@', query: 'a' }])
    await ta.trigger('keydown', { key: 'Escape' })
    expect(w.find('[role="listbox"]').exists()).toBe(false)
  })

  it('disables everything when disabled', () => {
    const w = mount(MPromptInput, { props: { modelValue: 'x', disabled: true, attachable: true } })
    expect(w.find('textarea').attributes('disabled')).toBeDefined()
    expect(w.find('button[aria-label="Attach files"]').attributes('disabled')).toBeDefined()
  })

  it('shows the model picker with the chosen model', () => {
    const w = mount(MPromptInput, {
      props: { models: [{ value: 'fast', label: 'Fast' }, { value: 'pro', label: 'Pro' }], model: 'pro' },
    })
    expect(w.find('.m3-prompt-input__model').text()).toContain('Pro')
  })

  it('keeps layout defaults off its root so consumer utilities win', () => {
    const w = mount(MPromptInput)
    expect(w.classes()).not.toContain('relative')
  })
})
