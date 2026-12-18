import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useHotkeys, useHotkeyRegistry, __resetHotkeys, type HotkeyOptions } from '../composables/useHotkeys'
import MDialog from '../components/MDialog.vue'
import MCommandPalette from '../components/MCommandPalette.vue'
import { press } from '../testing'

afterEach(() => {
  __resetHotkeys()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

/** A component that registers `bindings` and renders a button and an input */
function host(bindings: Parameters<typeof useHotkeys>[0], options: Parameters<typeof useHotkeys>[1] = {}) {
  return mount(defineComponent({
    setup() {
      useHotkeys(bindings, options)
      return () => h('div', [h('button', 'B'), h('input')])
    },
  }), { attachTo: document.body })
}

describe('useHotkeys', () => {
  it('fires combinations and releases them on unmount', async () => {
    const save = vi.fn()
    const w = host({ 'mod+s': save })
    const e = await press('s', { ctrl: true, target: document.body })
    expect(save).toHaveBeenCalledTimes(1)
    expect(e.defaultPrevented).toBe(true)
    w.unmount()
    await press('s', { ctrl: true, target: document.body })
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('runs sequences, and a plain key is text inside a field unless allowed', async () => {
    const inbox = vi.fn()
    const slash = vi.fn()
    const w = host({ 'g i': inbox, '/': slash })
    await press('g', { target: document.body })
    await press('i', { target: document.body })
    expect(inbox).toHaveBeenCalledTimes(1)
    const input = w.find('input').element
    await press('/', { target: input })
    expect(slash).not.toHaveBeenCalled()

    const anywhere = vi.fn()
    host({ k: { run: anywhere, allowInInputs: true } })
    await press('k', { target: input })
    expect(anywhere).toHaveBeenCalledTimes(1)
  })

  it('a symbol key fires however Shift was needed to type it', async () => {
    const help = vi.fn()
    host({ '?': help })
    await press('?', { shift: true, target: document.body })
    expect(help).toHaveBeenCalledTimes(1)
  })

  it('the newest registration wins, and enabled / target limit a call', async () => {
    const page = vi.fn()
    const panel = vi.fn()
    host({ escape: page })
    const enabled = ref(true)
    const p = host({ escape: panel }, { enabled })
    await press('Escape', { target: document.body })
    expect(panel).toHaveBeenCalledTimes(1)
    expect(page).not.toHaveBeenCalled()
    enabled.value = false
    await press('Escape', { target: document.body })
    expect(page).toHaveBeenCalledTimes(1)

    const inside = vi.fn()
    const box = ref<HTMLElement | null>(null)
    host({ 'mod+b': inside }, { target: box })
    await press('b', { ctrl: true, target: document.body })
    expect(inside).not.toHaveBeenCalled()
    box.value = p.element as HTMLElement
    await press('b', { ctrl: true, target: p.find('button').element })
    expect(inside).toHaveBeenCalledTimes(1)
  })

  it('under an open dialog only the dialog\'s own shortcuts (and global ones) fire', async () => {
    const page = vi.fn()
    const always = vi.fn()
    const inDialog = vi.fn()
    host({ 'mod+e': page, 'mod+g': { run: always, global: true } })
    const Inner = defineComponent({
      setup() {
        useHotkeys({ 'mod+e': inDialog })
        return () => h('button', 'Inside')
      },
    })
    const d = mount(MDialog, { props: { modelValue: true, title: 'D' }, slots: { default: () => h(Inner) }, attachTo: document.body })
    await nextTick()
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Inside')!
    btn.focus()
    await press('e', { ctrl: true, target: btn })
    expect(inDialog).toHaveBeenCalledTimes(1)
    expect(page).not.toHaveBeenCalled()
    await press('g', { ctrl: true, target: btn })
    expect(always).toHaveBeenCalledTimes(1)
    // Closed, the page's shortcuts are back
    d.unmount()
    await press('e', { ctrl: true, target: document.body })
    expect(page).toHaveBeenCalledTimes(1)
  })

  it('the registry lists what has a description, and overrides rebind by id', async () => {
    const open = vi.fn()
    const bindings = ref<Record<string, HotkeyOptions>>({
      'mod+k': { run: open, description: 'Search', group: 'General', id: 'search' },
      'mod+j': { run: () => {} },
    })
    host(bindings)
    const { hotkeys, commands, overrides } = useHotkeyRegistry()
    expect(hotkeys.value.map((h) => h.id)).toEqual(['search', 'mod+j'])
    expect(commands.value).toEqual([{ id: 'search', label: 'Search', group: 'General', icon: undefined, defaultKeys: 'mod+k' }])

    overrides.value = { search: 'mod+p' }
    await press('k', { ctrl: true, target: document.body })
    expect(open).not.toHaveBeenCalled()
    await press('p', { ctrl: true, target: document.body })
    expect(open).toHaveBeenCalledTimes(1)
    expect(hotkeys.value[0]!.keys).toBe('mod+p')

    // The bindings are reactive
    bindings.value = { 'mod+l': { run: open, description: 'Later' } }
    await nextTick()
    expect(hotkeys.value.map((h) => h.description)).toEqual(['Later'])
  })

  it('MCommandPalette lists the registered shortcuts with `hotkeys`', async () => {
    const run = vi.fn()
    host({ 'mod+shift+d': { run, description: 'Toggle dark mode', group: 'View' } })
    const w = mount(MCommandPalette, { props: { modelValue: true, items: [{ id: 'a', label: 'Open file' }], hotkeys: true }, attachTo: document.body })
    await nextTick()
    const text = document.body.textContent!
    expect(text).toContain('Open file')
    expect(text).toContain('Toggle dark mode')
    const item = [...document.querySelectorAll('.cmd-box button')].find((o) => o.textContent!.includes('Toggle dark mode')) as HTMLElement
    item.click()
    expect(run).toHaveBeenCalledTimes(1)
    w.unmount()
  })
})
