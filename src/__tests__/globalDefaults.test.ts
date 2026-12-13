import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createSSRApp, h, nextTick, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createM3UI, type M3UIOptions } from '../plugin'
import type { M3Defaults } from '../composables/_useDefaults'
import MButton from '../components/MButton.vue'
import MIconButton from '../components/MIconButton.vue'
import MTextField from '../components/MTextField.vue'
import MSelect from '../components/MSelect.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MMenu from '../components/MMenu.vue'
import MTimePickerModal from '../components/MTimePickerModal.vue'
import MPropertyGrid from '../components/MPropertyGrid.vue'
import MTable from '../components/MTable.vue'
import MCalendar from '../components/MCalendar.vue'
import MCodeEditor from '../components/MCodeEditor.vue'
import MJsonEditor from '../components/MJsonEditor.vue'
import MDiffViewer from '../components/MDiffViewer.vue'
import MJsonViewer from '../components/MJsonViewer.vue'
import MTerminal from '../components/MTerminal.vue'
import MLogViewer from '../components/MLogViewer.vue'
import MRichTextEditor from '../components/MRichTextEditor.vue'
import MSpreadsheet from '../components/MSpreadsheet.vue'
import MMarkdown from '../components/MMarkdown.vue'

const withPlugin = (options: M3UIOptions) => ({ global: { plugins: [createM3UI(options)] } })

afterEach(() => {
  const root = document.documentElement.dataset
  delete root.m3MotionScheme
  delete root.m3ColorScheme
})

describe('createM3UI defaults', () => {
  it('leaves the components standard without the plugin', () => {
    expect(mount(MButton).props('morph')).toBe(false)
    expect(mount(MTextField).props('tonal')).toBe(false)
    expect(mount(MMenu).props('variant')).toBe('standard')
    expect(mount(MSelect).props('expressiveMenu')).toBe(true)
  })

  it('leaves them standard with a plugin that sets no defaults', () => {
    expect(mount(MButton, withPlugin({})).props('morph')).toBe(false)
    expect(mount(MTextField, withPlugin({})).props('tonal')).toBe(false)
  })

  it('applies a component default', () => {
    const opts = withPlugin({ defaults: { MButton: { morph: true } } })
    expect(mount(MButton, opts).props('morph')).toBe(true)
    // only that component
    expect(mount(MIconButton, { ...opts, props: { icon: 'add' } }).props('morph')).toBe(false)
  })

  it('lets an explicit prop win, in camel or kebab case', () => {
    const opts = withPlugin({ expressive: true, defaults: { MButton: { morph: true }, fields: { tonal: true } } })
    expect(mount(MButton, { ...opts, props: { morph: false } }).props('morph')).toBe(false)
    expect(mount(MTextField, { ...opts, props: { tonal: false } }).props('tonal')).toBe(false)
    const kebab = mount({ render: () => h(MSelect, { 'expressive-menu': false }) }, opts)
    expect(kebab.findComponent(MSelect).props('expressiveMenu')).toBe(false)
  })

  it('applies a group default to every field, pickers and selects included', () => {
    const opts = withPlugin({ defaults: { fields: { tonal: true } } })
    expect(mount(MTextField, opts).props('tonal')).toBe(true)
    expect(mount(MSelect, opts).props('tonal')).toBe(true)
    expect(mount(MDatePicker, opts).props('tonal')).toBe(true)
    expect(mount(MButton, opts).props('morph')).toBe(false)
  })

  it('reaches the fields a composite draws', () => {
    const grid = mount(MPropertyGrid, {
      ...withPlugin({ defaults: { fields: { tonal: true } } }),
      props: { schema: [{ key: 'name', type: 'text' }], modelValue: { name: 'a' } },
    })
    expect(grid.props('tonal')).toBe(true)
  })

  it('puts a component default over its group', () => {
    const opts = withPlugin({ defaults: { fields: { tonal: true }, MSelect: { tonal: false } } })
    expect(mount(MSelect, opts).props('tonal')).toBe(false)
    expect(mount(MTextField, opts).props('tonal')).toBe(true)
  })

  it('turns on every expressive option with the shorthand', () => {
    const opts = withPlugin({ expressive: true })
    expect(mount(MButton, opts).props('morph')).toBe(true)
    expect(mount(MIconButton, { ...opts, props: { icon: 'add' } }).props('morph')).toBe(true)
    expect(mount(MTextField, opts).props('tonal')).toBe(true)
    expect(mount(MSelect, opts).props('tonal')).toBe(true)
    expect(mount(MMenu, opts).props('variant')).toBe('expressive')
    expect(mount(MTimePickerModal, opts).props('vibrant')).toBe(true)
    expect(document.documentElement.dataset.m3MotionScheme).toBe('expressive')
    expect(document.documentElement.dataset.m3ColorScheme).toBe('expressive')
  })

  it('makes tables and the calendar expressive with the shorthand', () => {
    const table = mount(MTable, { props: { columns: [], rows: [] }, ...withPlugin({ expressive: true }) })
    expect(table.props('variant')).toBe('expressive')
    expect(mount(MCalendar, withPlugin({ expressive: true })).props('variant')).toBe('expressive')
    expect(mount(MTable, { props: { columns: [], rows: [] } }).props('variant')).toBe('standard')
    const contained = mount(MTable, { props: { columns: [], rows: [] }, ...withPlugin({ expressive: true, defaults: { MTable: { variant: 'expressive-contained' } } }) })
    expect(contained.props('variant')).toBe('expressive-contained')
  })

  it('makes the editor family expressive with the shorthand', () => {
    const editors: [unknown, Record<string, unknown>][] = [
      [MCodeEditor, { modelValue: '' }],
      [MJsonEditor, { modelValue: {} }],
      [MDiffViewer, { original: '', modified: '' }],
      [MJsonViewer, { data: {} }],
      [MTerminal, {}],
      [MLogViewer, {}],
      [MRichTextEditor, { modelValue: '' }],
      [MSpreadsheet, {}],
      [MMarkdown, { source: '' }],
    ]
    for (const [comp, props] of editors) {
      expect(mount(comp as any, { props, ...withPlugin({ expressive: true }) }).props('variant')).toBe('expressive')
      expect(mount(comp as any, { props }).props('variant')).toBe('standard')
      expect(mount(comp as any, { props: { ...props, variant: 'standard' }, ...withPlugin({ expressive: true }) }).props('variant')).toBe('standard')
    }
    const contained = mount(MCodeEditor, { props: { modelValue: '' }, ...withPlugin({ expressive: true, defaults: { MCodeEditor: { variant: 'expressive-contained' } } }) })
    expect(contained.props('variant')).toBe('expressive-contained')
  })

  it('puts defaults (component and group) over the shorthand', () => {
    const opts = withPlugin({ expressive: true, defaults: { MButton: { morph: false }, fields: { tonal: false } } })
    expect(mount(MButton, opts).props('morph')).toBe(false)
    expect(mount(MTextField, opts).props('tonal')).toBe(false)
    expect(mount(MMenu, opts).props('variant')).toBe('expressive')
  })

  it('keeps an explicit motion or color scheme over the shorthand', () => {
    mount(MButton, withPlugin({ expressive: true, motionScheme: 'standard' }))
    expect(document.documentElement.dataset.m3MotionScheme).toBeUndefined()
    expect(document.documentElement.dataset.m3ColorScheme).toBe('expressive')
  })

  it('follows refs live, leaving explicit props alone', async () => {
    const defaults = ref<M3Defaults>({})
    const expressive = ref(false)
    const opts = withPlugin({ defaults, expressive })
    const button = mount(MButton, opts)
    const pinned = mount(MButton, { ...opts, props: { morph: false } })
    const field = mount(MTextField, opts)
    expect(button.props('morph')).toBe(false)

    defaults.value = { MButton: { morph: true } }
    await nextTick()
    expect(button.props('morph')).toBe(true)
    expect(pinned.props('morph')).toBe(false)
    expect(field.props('tonal')).toBe(false)

    expressive.value = true
    await nextTick()
    expect(field.props('tonal')).toBe(true)
    expect(document.documentElement.dataset.m3MotionScheme).toBe('expressive')

    defaults.value.MButton = { morph: false }
    await nextTick()
    expect(button.props('morph')).toBe(false)

    expressive.value = false
    await nextTick()
    expect(field.props('tonal')).toBe(false)
    expect(document.documentElement.dataset.m3MotionScheme).toBeUndefined()

    // A parent re-render keeps the live value (Vue reads it back from its defaults cache)
    expressive.value = true
    await nextTick()
    await field.setProps({ label: 'Name' })
    expect(field.props('tonal')).toBe(true)
  })

  it('renders on the server with the defaults', async () => {
    const app = createSSRApp({ render: () => h(MButton, null, () => 'Go') })
    app.use(createM3UI({ defaults: { MButton: { morph: true } }, expressive: ref(true) }))
    const html = await renderToString(app)
    expect(html).toContain('Go')
  })
})
