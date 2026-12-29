import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MInlineEdit, { type InlineEditSlot } from '../components/MInlineEdit.vue'
import MDialog from '../components/MDialog.vue'
import { required } from '../composables/validation'

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms))

function setup(initial: unknown = 'Plan', props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
  const value = ref(initial)
  const updates: unknown[] = []
  const events: unknown[][] = []
  w = mount(defineComponent({
    setup: () => () => h('div', [
      h(MInlineEdit as never, {
        modelValue: value.value,
        'onUpdate:modelValue': (v: unknown) => { updates.push(v); value.value = v },
        onSave: (...a: unknown[]) => events.push(['save', ...a]),
        onCancel: () => events.push(['cancel']),
        onError: (m: string) => events.push(['error', m]),
        ...props,
      }, slots),
      h('button', { id: 'outside' }, 'x'),
    ]),
  }), { attachTo: document.body })
  const outside = w.find('#outside').element as HTMLElement
  const area = () => w!.find('textarea')
  const start = async () => { await w!.find('[role=button]').trigger('click'); await nextTick() }
  const type = (v: string) => area().setValue(v)
  const leave = async () => { outside.focus(); await wait() }
  return { value, updates, events, area, start, type, leave }
}

describe('MInlineEdit', () => {
  it('starts on click with the text selected, and saves on Enter, focusing the text again', async () => {
    const e = setup()
    await e.start()
    const el = e.area().element as HTMLTextAreaElement
    expect(document.activeElement).toBe(el)
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 4])
    await e.type('  Plan B ')
    await e.area().trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(e.updates).toEqual(['Plan B'])
    expect(e.events).toEqual([['save', 'Plan B', 'Plan']])
    expect(e.area().exists()).toBe(false)
    expect(document.activeElement).toBe(w!.find('[role=button]').element)
    await wait()
    expect(e.updates).toHaveLength(1)
  })

  it.each(['Enter', 'F2', ' '])('starts with the %s key', async (key) => {
    const e = setup()
    await w!.find('[role=button]').trigger('keydown', { key })
    expect(e.area().exists()).toBe(true)
  })

  it('cancels on Escape, without closing the dialog around it', async () => {
    const open = ref(true)
    w = mount(defineComponent({
      setup: () => () => h(MDialog, { modelValue: open.value, 'onUpdate:modelValue': (v: boolean) => (open.value = v) }, () => h(MInlineEdit as never, { modelValue: 'a', editing: true })),
    }), { attachTo: document.body })
    await wait()
    const el = document.querySelector('textarea')!
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()
    expect(document.querySelector('textarea')).toBeNull()
    expect(open.value).toBe(true)
  })

  it('discards the draft on Escape', async () => {
    const e = setup()
    await e.start()
    await e.type('Other')
    await e.area().trigger('keydown', { key: 'Escape' })
    await wait()
    expect(e.updates).toEqual([])
    expect(e.events).toEqual([['cancel']])
    await e.start()
    expect((e.area().element as HTMLTextAreaElement).value).toBe('Plan')
  })

  it('saves, cancels or stays on blur', async () => {
    for (const [blurAction, updates, open] of [['save', ['New'], false], ['cancel', [], false], ['keep', [], true]] as const) {
      const e = setup('Plan', { blurAction })
      await e.start()
      await e.type('New')
      await e.leave()
      expect(e.updates).toEqual(updates)
      expect(e.area().exists()).toBe(open)
      w!.unmount()
    }
  })

  it('saves once when Enter is followed by a blur, async or not', async () => {
    for (const save of [undefined, vi.fn(() => wait(15))]) {
      const e = setup('Plan', { save })
      await e.start()
      await e.type('New')
      void e.area().trigger('keydown', { key: 'Enter' })
      await e.leave()
      await wait(30)
      expect(e.updates).toEqual(['New'])
      if (save) expect(save).toHaveBeenCalledTimes(1)
      w!.unmount()
    }
  })

  it('does not save or notify when nothing changed', async () => {
    const e = setup(null)
    await e.start()
    await e.leave()
    expect(e.updates).toEqual([])
    expect(e.events).toEqual([])
    expect(e.area().exists()).toBe(false)
  })

  it('leaves the keys to an IME and waits for it on blur', async () => {
    const e = setup('')
    await e.start()
    await e.area().trigger('compositionstart')
    await e.type('にほ')
    await e.area().trigger('keydown', { key: 'Enter', isComposing: true })
    await e.leave()
    expect(e.updates).toEqual([])
    await e.type('日本')
    await e.area().trigger('compositionend')
    await wait()
    expect(e.updates).toEqual(['日本'])
    // Safari's Enter that ends the composition comes after it, as keyCode 229
    await e.start()
    await e.type('日本語')
    await e.area().trigger('keydown', { key: 'Enter', keyCode: 229 })
    expect(e.area().exists()).toBe(true)
  })

  it('adds lines with multiline, saving with Ctrl + Enter; a single line takes no breaks', async () => {
    const e = setup('a', { multiline: true })
    await e.start()
    await e.type('a\nb')
    await e.area().trigger('keydown', { key: 'Enter' })
    expect(e.updates).toEqual([])
    await e.area().trigger('keydown', { key: 'Enter', ctrlKey: true })
    expect(e.updates).toEqual(['a\nb'])
    w!.unmount()
    const s = setup('a')
    await s.start()
    await s.type('one\r\ntwo\nthree')
    expect((s.area().element as HTMLTextAreaElement).value).toBe('one two three')
  })

  it('stays open and busy during an async save, then closes', async () => {
    let done!: () => void
    const e = setup('Plan', { save: () => new Promise<void>((r) => (done = r)) })
    await e.start()
    await e.type('New')
    await e.area().trigger('keydown', { key: 'Enter' })
    await wait()
    expect(w!.find('.m3-inline-edit').attributes('aria-busy')).toBe('true')
    expect(e.area().attributes('readonly')).toBeDefined()
    expect(w!.find('[role=status]').text()).toBe('Saving')
    await e.area().trigger('keydown', { key: 'Escape' })
    expect(e.area().exists()).toBe(true)
    expect(e.updates).toEqual([])
    done()
    await wait()
    expect(e.updates).toEqual(['New'])
    expect(e.area().exists()).toBe(false)
  })

  it.each([
    ['throws', () => Promise.reject(new Error('Name taken')), 'Name taken'],
    ['answers a message', async () => 'Too late', 'Too late'],
    ['answers false', () => false, "Couldn't save. Try again."],
    ['throws nothing useful', () => Promise.reject(), "Couldn't save. Try again."],
  ])('keeps the text and shows why when the save %s', async (_, save, text) => {
    const e = setup('Plan', { save })
    await e.start()
    await e.type('New')
    await e.area().trigger('keydown', { key: 'Enter' })
    await wait()
    expect(w!.find('[role=alert]').text()).toBe(text)
    expect((e.area().element as HTMLTextAreaElement).value).toBe('New')
    expect(e.area().attributes('aria-invalid')).toBe('true')
    expect(e.area().attributes('aria-describedby')).toBe(w!.find('[role=alert]').attributes('id'))
    expect(e.updates).toEqual([])
    expect(e.events).toEqual([['error', text]])
    await e.type('Newer')
    expect(w!.find('[role=alert]').exists()).toBe(false)
  })

  it('checks its rules before saving', async () => {
    const save = vi.fn()
    const e = setup('Plan', { rules: [required('Needs a name')], save })
    await e.start()
    await e.type('  ')
    await e.leave()
    expect(w!.find('[role=alert]').text()).toBe('Needs a name')
    expect(save).not.toHaveBeenCalled()
    await e.type('Ok')
    await e.area().trigger('keydown', { key: 'Enter' })
    await wait()
    expect(save).toHaveBeenCalledWith('Ok', 'Plan')
    expect(e.updates).toEqual(['Ok'])
  })

  it('follows and reports v-model:editing', async () => {
    const seen: boolean[] = []
    const e = setup('Plan', { 'onUpdate:editing': (v: boolean) => seen.push(v) })
    await e.start()
    await e.area().trigger('keydown', { key: 'Escape' })
    expect(seen).toEqual([true, false])
    w!.unmount()
    const x = mount(MInlineEdit as never, { props: { modelValue: 'a', editing: false } as never, attachTo: document.body })
    await x.setProps({ editing: true } as never)
    await nextTick()
    expect(document.activeElement?.tagName).toBe('TEXTAREA')
    await x.setProps({ editing: false } as never)
    expect(x.find('textarea').exists()).toBe(false)
    expect(x.emitted('cancel')).toHaveLength(1)
    x.unmount()
  })

  it('cannot be edited while disabled or readonly', () => {
    for (const p of [{ disabled: true }, { readonly: true }]) {
      const e = setup('Plan', { ...p, editing: true })
      expect(w!.find('[role=button]').exists()).toBe(false)
      expect(e.area().exists()).toBe(false)
      expect(w!.text()).toContain('Plan')
      w!.unmount()
    }
  })

  it('has an edit button that says what it edits, and takes the focus back', async () => {
    const e = setup('Plan', { trigger: 'button', label: 'project name' })
    const b = w!.find('button')
    expect(b.attributes('aria-label')).toBe('Edit project name')
    expect(w!.find('[role=button]').exists()).toBe(false)
    await b.trigger('click')
    await nextTick()
    expect(e.area().attributes('aria-label')).toBe('project name')
    await e.area().trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(document.activeElement).toBe(w!.find('button').element)
  })

  it('shows the placeholder when empty', async () => {
    const e = setup('')
    expect(w!.find('[role=button]').text()).toContain('Add text')
    await e.start()
    expect(e.area().attributes('placeholder')).toBe('Add text')
  })

  it('has save and cancel buttons', async () => {
    const e = setup('Plan', { actions: true })
    await e.start()
    await e.type('New')
    await w!.find('button[aria-label=Cancel]').trigger('click')
    expect(e.updates).toEqual([])
    await e.start()
    await e.type('New')
    await w!.find('button[aria-label=Save]').trigger('click')
    expect(e.updates).toEqual(['New'])
  })

  it('does not start on a click in a link of the text', async () => {
    const e = setup('x', {}, { default: () => h('a', { href: '#' }, 'link') })
    await w!.find('a').trigger('click')
    expect(e.area().exists()).toBe(false)
  })

  describe('with its own editor', () => {
    const editor = (s: InlineEditSlot<number>) => h('input', { type: 'number', value: s.value, onInput: (ev: Event) => s.update(Number((ev.target as HTMLInputElement).value)) })

    it('focuses it, keeps it open on blur, and saves its typed value with Enter', async () => {
      const e = setup(5, {}, { editor })
      await e.start()
      const input = w!.find('input')
      expect(document.activeElement).toBe(input.element)
      await input.setValue('8')
      await e.leave()
      expect(w!.find('input').exists()).toBe(true)
      await input.trigger('keydown', { key: 'Enter' })
      expect(e.updates).toEqual([8])
    })

    it('saves the value given to save(), and ignores a click event handed to it', async () => {
      const e = setup(5, {}, { editor: (s: InlineEditSlot<number>) => [h('button', { id: 'pick', onClick: () => s.save(9) }), h('button', { id: 'ok', onClick: s.save as never })] })
      await e.start()
      await w!.find('#ok').trigger('click')
      expect(e.updates).toEqual([])
      await e.start()
      await w!.find('#pick').trigger('click')
      expect(e.updates).toEqual([9])
    })

    it('counts a popup it opened as part of it', async () => {
      const e = setup(5, { blurAction: 'save' }, { editor })
      await e.start()
      await w!.find('input').setValue('8')
      const popup = document.createElement('div')
      popup.innerHTML = '<button>8</button>'
      document.body.append(popup)
      ;(popup.firstElementChild as HTMLElement).focus()
      await wait()
      expect(w!.find('input').exists()).toBe(true)
      await e.leave()
      expect(e.updates).toEqual([8])
    })
  })

  it('stops listening once unmounted during a save', async () => {
    let done!: () => void
    const e = setup('Plan', { save: () => new Promise<void>((r) => (done = r)) })
    await e.start()
    await e.type('New')
    await e.area().trigger('keydown', { key: 'Enter' })
    await wait()
    w!.unmount()
    done()
    await wait()
    expect(e.updates).toEqual([])
  })
})
