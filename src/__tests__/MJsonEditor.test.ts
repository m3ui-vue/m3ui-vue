import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import MJsonEditor from '../components/MJsonEditor.vue'

// MJsonEditor's own logic sits on top of MCodeEditor's text: a textarea stand-in keeps CodeMirror out of it
const CodeStub = defineComponent({
  name: 'MCodeEditor',
  props: ['modelValue', 'language', 'error', 'readonly', 'minHeight', 'maxHeight', 'variant'],
  emits: ['update:modelValue'],
  setup(props, { emit, slots }) {
    return () => h('div', { class: 'code-stub', 'data-error': String(!!props.error) }, [
      h('textarea', { value: props.modelValue, readonly: props.readonly, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value) }),
      slots.actions?.(),
    ])
  },
})

function setup(props: Record<string, unknown> = {}) {
  const w = mount(MJsonEditor, {
    props: { modelValue: { a: 1, list: [1, 2] }, ...props },
    global: { stubs: { MCodeEditor: CodeStub } },
  })
  const text = () => (w.find('textarea').element as HTMLTextAreaElement).value
  const type = async (t: string) => { await w.find('textarea').setValue(t) }
  const button = (label: string) => w.findAll('button').find((b) => b.text().includes(label))
  return { w, text, type, button }
}

describe('MJsonEditor', () => {
  it('shows the value pretty-printed as JSON, marked valid', () => {
    const { w, text } = setup()
    expect(text()).toBe(JSON.stringify({ a: 1, list: [1, 2] }, null, 2))
    expect(w.findComponent(CodeStub).props('language')).toBe('json')
    expect(w.text()).toContain('check_circle Valid')
  })

  it('emits the parsed value when the text is valid JSON', async () => {
    const { w, type } = setup()
    await type('{"b": true}')
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([{ b: true }])
  })

  it('invalid text shows the parse error and the invalid badge, without emitting', async () => {
    const { w, type } = setup()
    await type('{"b": ')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.text()).toContain('error Invalid')
    expect(w.find('p.text-error').text().length).toBeGreaterThan(0)
  })

  it('format pretty-prints and minify compacts the text', async () => {
    const { w, text, type, button } = setup()
    await type('{"x":[1,2]}')
    await button('Format')!.trigger('click')
    expect(text()).toBe('{\n  "x": [\n    1,\n    2\n  ]\n}')
    await button('Minify')!.trigger('click')
    expect(text()).toBe('{"x":[1,2]}')
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([{ x: [1, 2] }])
  })

  it('format leaves invalid text alone', async () => {
    const { text, type, button } = setup()
    await type('{oops')
    await button('Format')!.trigger('click')
    expect(text()).toBe('{oops')
  })

  it('follows a new value from outside, but keeps its own formatting for the same data', async () => {
    const { w, text, type } = setup()
    await type('{"a":1,"list":[1,2]}')
    // The same data comes back through v-model: the minified text stays
    await w.setProps({ modelValue: { a: 1, list: [1, 2] } })
    expect(text()).toBe('{"a":1,"list":[1,2]}')
    await w.setProps({ modelValue: { z: 0 } })
    await nextTick()
    expect(text()).toBe('{\n  "z": 0\n}')
  })

  it('a new value from outside clears a parse error', async () => {
    const { w, type } = setup()
    await type('{bad')
    await w.setProps({ modelValue: [1] })
    expect(w.text()).toContain('check_circle Valid')
    expect(w.find('p.text-error').exists()).toBe(false)
  })

  it('read-only hides format and minify and passes readonly down', () => {
    const { w, button } = setup({ readonly: true })
    expect(button('Format')).toBeUndefined()
    expect(button('Minify')).toBeUndefined()
    expect(w.findComponent(CodeStub).props('readonly')).toBe(true)
  })

  it('takes custom labels and is laid out left to right', () => {
    const { w, button } = setup({ labels: { valid: 'OK', format: 'Pretty' } })
    expect(w.text()).toContain('OK')
    expect(button('Pretty')).toBeTruthy()
    expect(w.attributes('dir')).toBe('ltr')
  })
})

describe('MJsonEditor variant', () => {
  it('passes the standard look down by default', () => {
    const { w } = setup()
    expect(w.findComponent(CodeStub).props('variant')).toBe('standard')
    expect(w.find('[data-json-validity]').exists()).toBe(false)
  })

  it('expressive: a validity pill, format / minify as a connected group, the parse error in a card', async () => {
    const { w, type, text } = setup({ variant: 'expressive' })
    expect(w.findComponent(CodeStub).props('variant')).toBe('expressive')
    expect(w.find('[data-json-validity]').classes()).toContain('bg-success-container')
    const group = w.find('[data-json-tools]')
    expect(group.exists()).toBe(true)
    await type('{"b":[1,  2]}')
    const format = group.findAll('button').find((b) => b.text().includes('Format'))!
    await format.trigger('click')
    expect(text()).toBe('{\n  "b": [\n    1,\n    2\n  ]\n}')
    await type('{bad')
    expect(w.find('[data-json-validity]').classes()).toContain('bg-error-container')
    expect(w.find('[data-json-error]').classes()).toContain('bg-error-container')
  })
})
