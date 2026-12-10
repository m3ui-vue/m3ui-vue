import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MTextField from '../components/MTextField.vue'
import { applyShownEdit, maskText } from '../composables/_secureText'

let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function setup(props: Record<string, unknown> = {}) {
  w = mount(MTextField, {
    props: {
      label: 'Password',
      type: 'password',
      modelValue: '',
      'onUpdate:modelValue': (v: string) => w!.setProps({ modelValue: v }),
      ...props,
    },
    attachTo: document.body,
  })
  return w
}

describe('MTextField password (Compose SecureTextField)', () => {
  it('revealable adds a show/hide toggle that switches the input type and its label', async () => {
    setup({ revealable: true, modelValue: 'hunter2' })
    const input = w!.find('input')
    expect(input.attributes('type')).toBe('password')
    const toggle = w!.find('button[aria-label="Show password"]')
    expect(toggle.exists()).toBe(true)
    await toggle.trigger('click')
    expect(input.attributes('type')).toBe('text')
    expect(input.attributes('spellcheck')).toBe('false')
    expect(w!.emitted('update:passwordVisible')).toEqual([[true]])
    expect(w!.find('button[aria-label="Hide password"]').exists()).toBe(true)
  })

  it('passwordVisible controls it from outside', async () => {
    setup({ passwordVisible: true })
    expect(w!.find('input').attributes('type')).toBe('text')
    await w!.setProps({ passwordVisible: false })
    expect(w!.find('input').attributes('type')).toBe('password')
  })

  it('without revealable there is no toggle, and a non-password field never gets one', () => {
    setup()
    expect(w!.find('button[aria-label="Show password"]').exists()).toBe(false)
    w!.unmount()
    setup({ type: 'text', revealable: true })
    expect(w!.find('button[aria-label="Show password"]').exists()).toBe(false)
  })

  it('reveal-last-typed shows the typed character for 1.5s, then a dot, and keeps the real value in the model', async () => {
    vi.useFakeTimers()
    setup({ obfuscation: 'reveal-last-typed' })
    const el = w!.find('input').element as HTMLInputElement
    const type = async (ch: string) => {
      const at = el.selectionStart ?? el.value.length
      el.value = el.value.slice(0, at) + ch + el.value.slice(at)
      el.setSelectionRange(at + ch.length, at + ch.length)
      el.dispatchEvent(new Event('input'))
      await w!.vm.$nextTick()
    }
    el.focus()
    await type('a')
    expect(el.value).toBe('a')
    await type('b')
    expect(el.value).toBe('•b')
    expect(w!.props('modelValue')).toBe('ab')
    vi.advanceTimersByTime(1500)
    expect(el.value).toBe('••')
    // Backspace in the middle
    el.setSelectionRange(1, 1)
    el.value = '•'
    el.setSelectionRange(0, 0)
    el.dispatchEvent(new Event('input'))
    await w!.vm.$nextTick()
    expect(w!.props('modelValue')).toBe('b')
    // The model reset from outside
    await w!.setProps({ modelValue: '' })
    expect(el.value).toBe('')
  })
})

describe('_secureText', () => {
  it('maps edits of the shown text back onto the real one', () => {
    expect(applyShownEdit('••', 'ab', '••c', 3).real).toBe('abc')
    // A literal bullet typed at the start lands at the start (the caret says where)
    expect(applyShownEdit('••', 'ab', '•••', 1).real).toBe('•ab')
    // Replacing a selection
    expect(applyShownEdit('••••', 'abcd', '•x•', 2).real).toBe('axd')
    // A paste
    expect(applyShownEdit('•', 'a', '•xyz', 4)).toEqual({ real: 'axyz', inserted: { start: 1, end: 4 } })
    expect(maskText('abc', { start: 2, end: 3 })).toBe('••c')
  })
})
