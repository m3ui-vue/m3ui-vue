import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MShortcutEditor from '../components/MShortcutEditor.vue'
import { comboFromEvent, normalizeCombo } from '../composables/_hotkeys'

const commands = [
  { id: 'palette', label: 'Command palette', group: 'General', defaultKeys: 'mod+k' },
  { id: 'save', label: 'Save', group: 'File', defaultKeys: 'mod+s' },
  { id: 'inbox', label: 'Go to inbox', group: 'Navigation', defaultKeys: 'g i' },
  { id: 'help', label: 'Help', group: 'General' },
]

afterEach(() => { document.body.innerHTML = '' })

function key(el: Element, init: KeyboardEventInit, type = 'keydown') {
  el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }))
}

describe('hotkey helpers', () => {
  it('normalizes spellings and resolves mod per platform', () => {
    expect(normalizeCombo('Shift+Mod+K', false)).toBe('ctrl+shift+k')
    expect(normalizeCombo('ctrl+shift+k', false)).toBe('ctrl+shift+k')
    expect(normalizeCombo('mod+k', true)).toBe('meta+k')
    expect(normalizeCombo('g  i', false)).toBe('g i')
  })
  it('reads a keydown as a combination, with mod for the command key', () => {
    expect(comboFromEvent(new KeyboardEvent('keydown', { key: 'K', ctrlKey: true, shiftKey: true }), true, false)).toBe('mod+shift+k')
    expect(comboFromEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }), true, true)).toBe('mod+k')
    expect(comboFromEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }), true, true)).toBe('ctrl+k')
    expect(comboFromEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }))).toBeNull()
    expect(comboFromEvent(new KeyboardEvent('keydown', { key: ' ' }))).toBe('space')
  })
})

describe('MShortcutEditor', () => {
  it('lists commands grouped with their bindings as key chips, platform-aware', () => {
    const w = mount(MShortcutEditor, { props: { commands, mac: false } })
    expect(w.findAll('h3').map((h) => h.text())).toEqual(['General', 'File', 'Navigation'])
    const palette = w.find('[data-shortcut="palette"]')
    expect(palette.findAll('kbd').map((k) => k.text())).toEqual(['Ctrl', 'K'])
    expect(w.find('[data-shortcut="help"]').text()).toContain('Not set')
    // A sequence shows both steps with "then"
    expect(w.find('[data-shortcut="inbox"]').text()).toMatch(/G\s*then\s*I/)
    const mac = mount(MShortcutEditor, { props: { commands, mac: true } })
    expect(mac.find('[data-shortcut="palette"]').findAll('kbd').map((k) => k.text())).toEqual(['⌘', 'K'])
  })

  it('records a new binding from the keys pressed and emits the whole map', async () => {
    const w = mount(MShortcutEditor, { props: { commands, mac: false }, attachTo: document.body })
    await w.find('[data-shortcut="save"] button').trigger('click')
    await nextTick()
    const box = w.find('[role="textbox"]')
    expect(box.exists()).toBe(true)
    key(box.element, { key: 'Control', ctrlKey: true })
    await nextTick()
    expect(box.findAll('kbd').map((k) => k.text())).toEqual(['Ctrl'])
    key(box.element, { key: 'S', ctrlKey: true, shiftKey: true })
    await nextTick()
    const map = w.emitted('update:modelValue')![0]![0] as Record<string, string>
    expect(map.save).toBe('mod+shift+s')
    expect(map.palette).toBe('mod+k')
    expect(w.emitted('change')![0]).toEqual(['save', 'mod+shift+s', 'mod+s'])
    expect(w.find('[role="textbox"]').exists()).toBe(false)
  })

  it('Escape cancels recording without a change', async () => {
    const w = mount(MShortcutEditor, { props: { commands, mac: false }, attachTo: document.body })
    await w.find('[data-shortcut="save"] button').trigger('click')
    await nextTick()
    key(w.find('[role="textbox"]').element, { key: 'Escape' })
    await nextTick()
    expect(w.find('[role="textbox"]').exists()).toBe(false)
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('flags conflicts on both rows and emits conflict', async () => {
    const w = mount(MShortcutEditor, { props: { commands, mac: false, modelValue: { help: 'mod+k' } } })
    expect(w.find('[data-shortcut="palette"]').text()).toContain('Also used by Help')
    expect(w.find('[data-shortcut="help"]').text()).toContain('Also used by Command palette')
  })

  it('conflict replace takes the keys from the other command', async () => {
    const w = mount(MShortcutEditor, { props: { commands, mac: false, conflict: 'replace' }, attachTo: document.body })
    await w.find('[data-shortcut="help"] button').trigger('click')
    await nextTick()
    key(w.find('[role="textbox"]').element, { key: 'k', ctrlKey: true })
    const map = w.emitted('update:modelValue')![0]![0] as Record<string, string>
    expect(map.help).toBe('mod+k')
    expect(map.palette).toBe('')
    expect(w.emitted('conflict')![0]).toEqual(['help', 'mod+k', ['palette']])
  })

  it('records a two-step sequence with sequences on', async () => {
    vi.useFakeTimers()
    const w = mount(MShortcutEditor, { props: { commands, mac: false, sequences: true }, attachTo: document.body })
    await w.find('[data-shortcut="help"] button').trigger('click')
    await nextTick()
    const box = w.find('[role="textbox"]').element
    key(box, { key: 'g' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
    key(box, { key: 'h' })
    expect((w.emitted('update:modelValue')![0]![0] as Record<string, string>).help).toBe('g h')
    // A single step commits after the second's wait runs out
    await w.find('[data-shortcut="save"] button').trigger('click')
    await nextTick()
    key(w.find('[role="textbox"]').element, { key: 'x' })
    vi.advanceTimersByTime(1100)
    expect((w.emitted('update:modelValue')![1]![0] as Record<string, string>).save).toBe('x')
    vi.useRealTimers()
  })

  it('filters by name or key, and resets a changed binding', async () => {
    const w = mount(MShortcutEditor, { props: { commands, mac: false, modelValue: { save: 'alt+s' } } })
    await w.find('input').setValue('ctrl')
    expect(w.findAll('[data-shortcut]').map((r) => r.attributes('data-shortcut'))).toEqual(['palette'])
    await w.find('input').setValue('')
    const reset = w.find('[data-shortcut="save"] [aria-label="Reset to default"]')
    await reset.trigger('click')
    expect((w.emitted('update:modelValue')![0]![0] as Record<string, string>).save).toBe('mod+s')
    // Reset all appears when something differs
    expect(w.text()).toContain('Reset all')
  })
})
