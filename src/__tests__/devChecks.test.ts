import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createApp, h } from 'vue'
import MIconButton from '../components/MIconButton.vue'
import MFab from '../components/MFab.vue'
import MToggleButton from '../components/MToggleButton.vue'
import MDialog from '../components/MDialog.vue'
import MTextField from '../components/MTextField.vue'
import MSelect from '../components/MSelect.vue'
import MTabs from '../components/MTabs.vue'
import MKanban from '../components/MKanban.vue'
import MTree from '../components/MTree.vue'
import { createM3UI } from '../plugin'
import { __resetDevWarnings, __setDevChecks } from '../composables/_devWarn'
import { checkDefaults, checkLocaleKeys, checkSingleCopy, checkStylesheets } from '../composables/_devChecks'
import { checkPalette, useColorPalette } from '../composables/useColorPalette'

let warn: ReturnType<typeof vi.spyOn>
const warnings = () => warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('[m3ui]'))
// Which component warned (inside a component the message comes through Vue's warn, after its `[Vue warn]:` prefix)
const sources = () => warnings().map((m) => /\[m3ui\] ([\w().]+):/.exec(m)?.[1])

beforeEach(() => {
  __resetDevWarnings()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  warn.mockRestore()
  document.body.innerHTML = ''
})

describe('dev checks: accessible names', () => {
  it('warns once for an icon button with no label, not for a labelled one', () => {
    mount(MIconButton, { props: { icon: 'add', label: 'Add' } })
    mount(MIconButton, { props: { icon: 'add' }, attrs: { 'aria-label': 'Add' } })
    expect(warnings()).toEqual([])
    mount(MIconButton, { props: { icon: 'add' } })
    mount(MIconButton, { props: { icon: 'remove' } })
    expect(warnings()).toHaveLength(1)
    expect(warnings()[0]).toContain('MIconButton: has no accessible name')
  })

  it('names an icon-only FAB by label or ariaLabel', () => {
    mount(MFab, { props: { icon: 'add', ariaLabel: 'Compose' } })
    mount(MFab, { props: { icon: 'add', label: 'Compose' } })
    expect(warnings()).toEqual([])
    mount(MFab, { props: { icon: 'add' } })
    expect(warnings()[0]).toContain('MFab')
  })

  it('names a toggle button by its text', () => {
    mount(MToggleButton, { props: { checked: false, icon: 'star' }, slots: { default: 'Star' } })
    expect(warnings()).toEqual([])
    mount(MToggleButton, { props: { checked: false, icon: 'star' } })
    expect(warnings()[0]).toContain('MToggleButton')
  })

  it('checks a dialog when it opens', async () => {
    const w = mount(MDialog, { props: { modelValue: false }, attachTo: document.body })
    expect(warnings()).toEqual([])
    await w.setProps({ modelValue: true })
    expect(warnings()[0]).toContain('MDialog: has no accessible name')
    expect(warnings()[0]).toContain('`title`')
    w.unmount()
  })

  it('warns for a field with an empty label, by the component it is', () => {
    mount(MTextField, { props: { modelValue: '', label: 'Name' }, attachTo: document.body })
    mount(MTextField, { props: { modelValue: '', label: '' }, attrs: { 'aria-label': 'Name' }, attachTo: document.body })
    expect(warnings()).toEqual([])
    mount(MTextField, { props: { modelValue: '', label: '' }, attachTo: document.body })
    mount(MSelect, { props: { modelValue: null, label: '', options: [] }, attachTo: document.body })
    expect(sources()).toEqual(['MTextField', 'MSelect'])
  })

  it('stays quiet with devChecks: false', () => {
    __setDevChecks(false)
    mount(MIconButton, { props: { icon: 'add' } })
    expect(warnings()).toEqual([])
  })
})

describe('dev checks: repeated ids', () => {
  it('warns when two options share a value', () => {
    mount(MSelect, { props: { modelValue: null, label: 'Fruit', options: [{ label: 'A', value: 1 }, { label: 'B', value: 2 }] }, attachTo: document.body })
    expect(warnings()).toEqual([])
    mount(MSelect, { props: { modelValue: null, label: 'Fruit', options: [{ label: 'A', value: 1 }, { label: 'B', value: 1 }] }, attachTo: document.body })
    expect(warnings()[0]).toContain('MSelect: two items share the value 1')
  })

  it('checks tabs when the list changes', async () => {
    const w = mount(MTabs, { props: { modelValue: 'a', tabs: [{ label: 'A', value: 'a' }] } })
    expect(warnings()).toEqual([])
    await w.setProps({ tabs: [{ label: 'A', value: 'a' }, { label: 'B', value: 'a' }] })
    expect(warnings()[0]).toContain('MTabs: two items share the value "a"')
  })

  it('checks kanban cards across columns and tree nodes across levels', () => {
    mount(MKanban, { props: { modelValue: [{ id: 'x', title: 'X', cards: [{ id: 1, title: 'a' }] }, { id: 'y', title: 'Y', cards: [{ id: 1, title: 'b' }] }] } })
    mount(MTree, { props: { nodes: [{ id: 'r', label: 'R', children: [{ id: 'r', label: 'again' }] }] } })
    expect(sources()).toEqual(['MKanban', 'MTree'])
  })
})

describe('dev checks: setup', () => {
  it('names a missing theme stylesheet, then a missing component stylesheet', () => {
    checkStylesheets()
    expect(warnings()[0]).toContain("@import '@m3ui-vue/m3ui-vue/theme'")
    __resetDevWarnings()
    warn.mockClear()
    document.documentElement.style.setProperty('--color-primary', '#6750a4')
    checkStylesheets()
    expect(warnings()[0]).toContain("@import '@m3ui-vue/m3ui-vue/styles'")
    __resetDevWarnings()
    warn.mockClear()
    document.documentElement.style.setProperty('--m3-styles', '1')
    checkStylesheets()
    expect(warnings()).toEqual([])
    document.documentElement.style.removeProperty('--color-primary')
    document.documentElement.style.removeProperty('--m3-styles')
  })

  it('warns when the library is loaded twice', () => {
    checkSingleCopy(false)
    expect(warnings()).toEqual([])
    checkSingleCopy(true)
    expect(warnings()[0]).toContain('loaded twice')
  })

  it('warns for a palette nothing defines, from the plugin or from set()', () => {
    checkPalette('createM3UI', 'teal')
    checkPalette('createM3UI', 'seed')
    expect(warnings()).toEqual([])
    useColorPalette().set('tael')
    expect(warnings()[0]).toContain('useColorPalette().set: there\'s no palette "tael"')
    useColorPalette().set('purple')
  })

  it('lists locale keys the library does not use', () => {
    checkLocaleKeys({ close: 'Cerrar', clsoe: 'x', foo: 'y' })
    expect(warnings()).toHaveLength(1)
    expect(warnings()[0]).toContain('"clsoe", "foo"')
    expect(warnings()[0]).not.toContain('"close"')
  })

  it('flags defaults no component reads', () => {
    checkDefaults({ MButton: { morph: true }, fields: { tonal: true }, MDatePicker: { monthPicker: true } })
    expect(warnings()).toEqual([])
    checkDefaults({ MButon: { morph: true }, MButton: { tonal: true } } as never)
    expect(warnings()).toHaveLength(2)
    expect(warnings()[0]).toContain('"MButon"')
    expect(warnings()[1]).toContain('`defaults.MButton.tonal` isn\'t read: MButton takes `morph`')
  })

  it('createM3UI checks the locale and defaults it is given, unless devChecks is false', () => {
    createApp({ render: () => h('div') }).use(createM3UI({ locale: { clsoe: 'x' } as never, defaults: { MButon: {} } as never }))
    expect(warnings()).toHaveLength(2)
    __resetDevWarnings()
    warn.mockClear()
    createApp({ render: () => h('div') }).use(createM3UI({ devChecks: false, locale: { clsoe: 'x' } as never }))
    expect(warnings()).toEqual([])
    __setDevChecks(true)
  })
})

describe('dev checks: production', () => {
  it('are off when the app is built for production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.resetModules()
    try {
      const dev = await import('../composables/_devWarn')
      expect(dev.DEV).toBe(false)
      dev.devWarn('MIconButton', 'has no accessible name')
      expect(warnings()).toEqual([])
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })
})
