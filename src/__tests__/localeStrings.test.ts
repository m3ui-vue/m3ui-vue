import { describe, it, expect, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { __setAppLocale } from '../composables/useLocale'
import { mount } from '@vue/test-utils'
import { createM3UI } from '../plugin'
import { esLocale, jaLocale } from '../locales'
import MTerminal from '../components/MTerminal.vue'
import MEmojiButton from '../components/MEmojiButton.vue'
import MDashboardGrid from '../components/MDashboardGrid.vue'
import MInfiniteCanvas from '../components/MInfiniteCanvas.vue'
import MFormBuilder from '../components/MFormBuilder.vue'
import MStepper from '../components/MStepper.vue'
import MVirtualTable from '../components/MVirtualTable.vue'
import MBar from '../components/MBar.vue'
import MCopyButton from '../components/MCopyButton.vue'
import MExportButton from '../components/MExportButton.vue'
import MBreadcrumbs from '../components/MBreadcrumbs.vue'
import MPinInput from '../components/MPinInput.vue'
import MPasswordMeter from '../components/MPasswordMeter.vue'
import MRating from '../components/MRating.vue'
import MFloorPlan from '../components/MFloorPlan.vue'
import MOrderBook from '../components/MOrderBook.vue'
import MMortgageCalculator from '../components/MMortgageCalculator.vue'

// Built-in text that used to be hard-coded (Spanish in MStepper/MVirtualTable, English elsewhere) follows the app's
// locale, and props still win.
const es = { global: { plugins: [createM3UI({ locale: esLocale })] } }

describe('built-in text follows the locale', () => {
  afterEach(() => __setAppLocale(null))

  it('MStepper marks optional steps in the app language', () => {
    const steps = [{ label: 'A', optional: true }]
    expect(mount(MStepper, { props: { steps, modelValue: 0 } }).text()).toContain('Optional')
    expect(mount(MStepper, { props: { steps, modelValue: 0 }, ...es }).text()).toContain('Opcional')
  })

  it('MVirtualTable counts its rows with the locale', () => {
    const rows = Array.from({ length: 1200 }, (_, i) => ({ id: i }))
    const footer = mount(MVirtualTable, { props: { columns: [{ key: 'id', label: 'Id' }], rows } }).text()
    expect(footer).toMatch(/1,200 records/)
    expect(footer).not.toMatch(/filas|mostrando/)
    expect(mount(MVirtualTable, { props: { columns: [{ key: 'id', label: 'Id' }], rows: [{ id: 1 }] } }).text()).toMatch(/1 record\b/)
    expect(mount(MVirtualTable, { props: { columns: [{ key: 'id', label: 'Id' }], rows: Array.from({ length: 12000 }, (_, i) => ({ id: i })) }, ...es }).text()).toMatch(/12\.000 registros/)
  })

  it('MBar, MCopyButton, MExportButton and MBreadcrumbs label themselves from the locale', () => {
    const bar = mount(MBar, { props: { title: 'T', controls: true, minimizable: true, maximizable: true, closable: true }, ...es })
    const labels = bar.findAll('button').map((b) => b.attributes('aria-label'))
    expect(labels).toEqual(expect.arrayContaining([esLocale.windowMinimize, esLocale.windowMaximize, esLocale.close]))
    expect(mount(MCopyButton, { props: { value: 'x' }, ...es }).find('button').attributes('aria-label')).toBe(esLocale.copy)
    expect(mount(MCopyButton, { props: { value: 'x', label: 'Mine' }, ...es }).find('button').attributes('aria-label')).toBe('Mine')
    expect(mount(MExportButton, { props: { data: [] }, ...es }).text()).toContain(esLocale.export)
    expect(mount(MBreadcrumbs, { props: { items: [{ label: 'Home' }] }, ...es }).find('nav').attributes('aria-label')).toBe(esLocale.breadcrumb)
  })

  it('MPinInput, MPasswordMeter, MRating and MFloorPlan take their default text from the locale', () => {
    expect(mount(MPinInput, { props: { modelValue: '', length: 4 }, ...es }).find('input').attributes('aria-label')).toBe('Dígito 1 de 4')
    expect(mount(MPasswordMeter, { props: { value: 'a' }, ...es }).text()).toBe('Muy débil')
    expect(mount(MPasswordMeter, { props: { value: 'a', labels: ['x', 'x', 'x', 'x', 'x'] }, ...es }).text()).toBe('x')
    expect(mount(MRating, { props: { modelValue: 3.5, readonly: true }, ...es }).find('[aria-label]').attributes('aria-label')).toBe('3,5 de 5')
    const plan = mount(MFloorPlan, { props: { tables: [{ id: 1, label: 'T1', x: 100, y: 100, status: 'bill' }] }, ...es })
    expect(plan.find('[role="button"]').attributes('aria-label')).toContain('Cuenta pedida')
  })

  it('MOrderBook and MMortgageCalculator format percentages with the locale', () => {
    const book = mount(MOrderBook, { props: { bids: [[99.5, 1]], asks: [[100.5, 1]] }, ...es }).text()
    expect(book).toMatch(/1,000\s?%/)
    const mortgage = mount(MMortgageCalculator, { props: { modelValue: { price: 300000, down: 45000, rate: 5, years: 30 } }, ...es }).text()
    expect(mortgage).toMatch(/15,0\s?%/)
  })

  it('MTerminal, MEmojiButton, MDashboardGrid and MInfiniteCanvas name themselves in the app language', async () => {
    const items = [{ id: 'a', x: 0, y: 0, w: 1, h: 1, label: 'A' }]
    const role = (c: any, props: any, opts = {}) => mount(c, { props, ...opts }).find('[aria-roledescription]').attributes('aria-roledescription')
    expect(mount(MTerminal, { ...es }).text()).toContain('Terminal')
    expect(mount(MTerminal, { props: { title: 'zsh' }, ...es }).text()).toContain('zsh')
    expect(mount(MTerminal, { global: { plugins: [createM3UI({ locale: jaLocale })] } }).text()).toContain('ターミナル')
    __setAppLocale(null)
    expect(mount(MEmojiButton, { props: { emoji: '🎉' } }).attributes('aria-label')).toBe('Emoji 🎉')
    expect(mount(MEmojiButton, { props: { emoji: '🎉' }, global: { plugins: [createM3UI({ locale: jaLocale })] } }).attributes('aria-label')).toBe('絵文字 🎉')
    // Wide enough for the grid: a narrow one stacks its tiles, which can't be dragged
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
    const grid = mount(MDashboardGrid, { props: { modelValue: items }, attachTo: document.body, ...es })
    await nextTick()
    expect(grid.find('[aria-roledescription]').attributes('aria-roledescription')).toBe('arrastrable')
    grid.unmount()
    width.mockRestore()
    expect(role(MInfiniteCanvas, { items: [] }, es)).toBe('lienzo')
  })

  it('MFormBuilder starts a select with options in the app language', async () => {
    const w = mount(MFormBuilder, { props: { modelValue: { fields: [] } }, ...es })
    const add = w.findAll('button').find((b) => b.text().includes(esLocale.formFieldSelect!))
    await add!.trigger('click')
    const last = w.emitted('update:modelValue')!.at(-1)![0] as { fields: { options?: string[] }[] }
    expect(last.fields[0]!.options).toEqual(['Opción 1', 'Opción 2', 'Opción 3'])
  })
})
