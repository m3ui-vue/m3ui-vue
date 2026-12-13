import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MHexEditor from '../components/MHexEditor.vue'
import { inspectBytes, parseHexOffset } from '../composables/hexInspect'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(240)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const text = new TextEncoder().encode('Hello, hex world!\0\x01\x02 tail')

async function setup(props: Record<string, unknown> = {}) {
  // A v-model parent: each emitted array is written back
  const w: any = mount(MHexEditor, {
    props: { modelValue: text, 'onUpdate:modelValue': (v: Uint8Array) => w.setProps({ modelValue: v }), ...props },
    attachTo: document.body,
  })
  await nextTick()
  return w
}
const grid = (w: any) => w.find('[role="grid"]')
const hexCell = (w: any, o: number) => w.find(`[data-pane="hex"][data-offset="${o}"]`)

describe('inspectBytes / parseHexOffset', () => {
  it('reads every type in both byte orders', () => {
    const b = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x00, 0x00, 0x80, 0x3f])
    const le = inspectBytes(b, 0, true)
    expect(le.uint8).toBe(1)
    expect(le.uint16).toBe(0x0201)
    expect(le.uint32).toBe(0x04030201)
    expect(inspectBytes(b, 0, false).uint16).toBe(0x0102)
    expect(inspectBytes(b, 4, true).float32).toBe(1)
    expect(le.int64).toBe(0x3f80000004030201n)
    expect(le.binary).toBe('00000001')
    expect(inspectBytes(new Uint8Array([0xff]), 0).int8).toBe(-1)
    // Not enough bytes left
    expect(inspectBytes(b, 6).uint32).toBeNull()
    expect(inspectBytes(new TextEncoder().encode('hi\0x'), 0).utf8).toBe('hi')
  })

  it('reads typed offsets', () => {
    expect(parseHexOffset('0x1f')).toBe(31)
    expect(parseHexOffset('1Fh')).toBe(31)
    expect(parseHexOffset('$10')).toBe(16)
    expect(parseHexOffset('42')).toBe(42)
    expect(parseHexOffset('ff')).toBe(255)
    expect(parseHexOffset('zz')).toBeNull()
  })
})

describe('MHexEditor', () => {
  it('shows offsets, hex and ASCII', async () => {
    const w = await setup()
    expect(w.findAll('[data-hex-offset]').map((o: any) => o.text()).slice(0, 2)).toEqual(['00000000', '00000010'])
    expect(hexCell(w, 0).text()).toBe('48')
    expect(w.find('[data-pane="ascii"][data-offset="0"]').text()).toBe('H')
    // Non-printable bytes are dots
    expect(w.find('[data-pane="ascii"][data-offset="17"]').text()).toBe('.')
  })

  it('follows the bytes-per-row prop', async () => {
    const w = await setup({ bytesPerRow: 8 })
    expect(w.findAll('[data-hex-offset]').map((o: any) => o.text()).slice(0, 2)).toEqual(['00000000', '00000008'])
  })

  it('moves and extends the selection with the keys', async () => {
    const w = await setup()
    await grid(w).trigger('keydown', { key: 'ArrowRight' })
    await grid(w).trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    expect(w.emitted('update:selection')!.at(-1)).toEqual([{ start: 1, end: 17 }])
    expect(w.find('[data-hex-status]').text()).toContain('17 bytes selected')
    await grid(w).trigger('keydown', { key: 'End', ctrlKey: true })
    expect(w.emitted('update:selection')!.at(-1)).toEqual([{ start: text.length - 1, end: text.length - 1 }])
  })

  it('selects with the pointer and shift-click', async () => {
    const w = await setup()
    await hexCell(w, 2).trigger('pointerdown', { button: 0 })
    window.dispatchEvent(new PointerEvent('pointerup'))
    await w.find('[data-pane="ascii"][data-offset="5"]').trigger('pointerdown', { button: 0, shiftKey: true })
    window.dispatchEvent(new PointerEvent('pointerup'))
    expect(w.emitted('update:selection')!.at(-1)).toEqual([{ start: 2, end: 5 }])
  })

  it('overwrites a byte nibble by nibble in the hex pane and advances', async () => {
    const w = await setup()
    await grid(w).trigger('keydown', { key: 'a' })
    await nextTick()
    expect(hexCell(w, 0).text()).toBe('A8')
    await grid(w).trigger('keydown', { key: 'F' })
    await nextTick()
    await nextTick()
    expect(hexCell(w, 0).text()).toBe('AF')
    expect(w.emitted('edit')!.at(-1)).toEqual([{ offset: 0, value: 0xaf, previous: 0xa8 }])
    // The cursor moved on to the next byte
    expect(grid(w).attributes('aria-activedescendant')).toBe(hexCell(w, 1).attributes('id'))
    // The edited byte is marked
    expect(hexCell(w, 0).classes()).toContain('text-tertiary')
  })

  it('types characters in the ASCII pane', async () => {
    const w = await setup()
    await grid(w).trigger('keydown', { key: 'Tab' })
    await grid(w).trigger('keydown', { key: 'J' })
    await nextTick()
    expect(w.find('[data-pane="ascii"][data-offset="0"]').text()).toBe('J')
  })

  it('does not edit when readonly', async () => {
    const w = await setup({ readonly: true })
    await grid(w).trigger('keydown', { key: 'a' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('goes to a typed offset', async () => {
    const w = await setup()
    const input = w.find('[data-hex-goto]')
    await input.setValue('0x10')
    await w.find('form').trigger('submit')
    expect(w.emitted('update:selection')!.at(-1)).toEqual([{ start: 16, end: 16 }])
    await input.setValue('99999')
    await w.find('form').trigger('submit')
    expect(input.attributes('aria-invalid')).toBe('true')
  })

  it('shows the data inspector at the cursor, in the chosen byte order', async () => {
    const w = await setup({ modelValue: new Uint8Array([0x34, 0x12, 0, 0]), inspector: true })
    expect(w.find('[data-inspect="uint16"]').text()).toBe(String(0x1234))
    await w.setProps({ endian: 'big' })
    expect(w.find('[data-inspect="uint16"]').text()).toBe(String(0x3412))
    await w.find('[data-hex-inspector-toggle]').trigger('click')
    expect(w.emitted('update:inspector')![0]).toEqual([false])
    expect(w.find('[data-hex-inspector]').exists()).toBe(false)
  })

  it('renders only the rows in view of large data', async () => {
    const w = await setup({ modelValue: new Uint8Array(1 << 20) })
    const n = w.findAll('[data-hex-offset]').length
    expect(n).toBeGreaterThan(5)
    expect(n).toBeLessThan(40)
  })
})
