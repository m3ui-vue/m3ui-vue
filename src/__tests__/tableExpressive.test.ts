import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTable from '../components/MTable.vue'
import MDataTable from '../components/MDataTable.vue'
import MVirtualTable from '../components/MVirtualTable.vue'
import MTreeTable from '../components/MTreeTable.vue'

const columns = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'age', label: 'Age' },
]
const rows = [
  { id: 1, name: 'Ana', age: 30 },
  { id: 2, name: 'Beto', age: 25 },
  { id: 3, name: 'Caro', age: 41 },
]

const radius = (el: Element, v: 'rt' | 'rb') => (el as HTMLElement).style.getPropertyValue(`--m3-row-${v}`)

describe('tables: expressive variants', () => {
  it('standard keeps the outlined table with plain rows', () => {
    const w = mount(MTable, { props: { columns, rows, searchable: false } })
    expect(w.classes()).toContain('border-outline-variant')
    expect(w.find('tbody tr').classes()).toContain('border-t')
    expect(w.find('.m3-table-xrow').exists()).toBe(false)
    expect(radius(w.find('tbody tr').element, 'rt')).toBe('')
  })

  it('expressive draws segmented tiles with large corners at the ends of the run', () => {
    const w = mount(MTable, { props: { columns, rows, searchable: false, variant: 'expressive' } })
    expect(w.classes()).toContain('m3-table-x')
    expect(w.classes()).not.toContain('border-outline-variant')
    const trs = w.findAll('tbody tr')
    expect(trs).toHaveLength(3)
    trs.forEach((tr) => expect(tr.classes()).toContain('m3-table-xrow'))
    expect(radius(trs[0]!.element, 'rt')).toBe('16px')
    expect(radius(trs[0]!.element, 'rb')).toBe('4px')
    expect(radius(trs[1]!.element, 'rt')).toBe('4px')
    expect(radius(trs[1]!.element, 'rb')).toBe('4px')
    expect(radius(trs[2]!.element, 'rb')).toBe('16px')
  })

  it('expressive-contained adds the tonal frame', () => {
    const w = mount(MTable, { props: { columns, rows, variant: 'expressive-contained' } })
    expect(w.classes()).toContain('m3-table-x-contained')
    expect(w.classes()).toContain('bg-surface-container')
  })

  it('a selected row gets the SecondaryContainer tile', () => {
    const w = mount(MTable, { props: { columns, rows, selectable: true, modelValue: [rows[1]!], variant: 'expressive' } })
    const trs = w.findAll('tbody tr')
    expect(trs[1]!.classes()).toContain('m3-table-xrow-selected')
    expect(trs[0]!.classes()).not.toContain('m3-table-xrow-selected')
    expect(trs[1]!.classes()).not.toContain('bg-primary/6')
  })

  it('the sorted column header sits in a pill', async () => {
    const w = mount(MTable, { props: { columns, rows, searchable: false, variant: 'expressive' } })
    await w.find('thead th').trigger('click')
    expect(w.find('thead th span').classes()).toContain('bg-secondary-container')
  })

  it('MDataTable: striped rows alternate tiles and a closed expand row takes no gap', () => {
    const w = mount(MDataTable, {
      props: { columns, rows, searchable: false, striped: true, expandable: true, variant: 'expressive' },
      slots: { 'row-expand': '<p>detail</p>' },
    })
    const tiles = w.findAll('tbody tr.m3-table-xrow-hover')
    expect(tiles).toHaveLength(3)
    expect(tiles[1]!.classes()).toContain('m3-table-xrow-alt')
    expect(tiles[0]!.classes()).not.toContain('m3-table-xrow-alt')
    expect(w.findAll('tbody tr.m3-table-xrow-collapsed')).toHaveLength(3)
  })

  it('MDataTable: an open expand row keeps the row and its detail joined', async () => {
    const w = mount(MDataTable, {
      props: { columns, rows, searchable: false, expandable: true, variant: 'expressive', expanded: [3] },
      slots: { 'row-expand': '<p>detail</p>' },
    })
    await nextTick()
    const last = w.findAll('tbody tr.m3-table-xrow-hover')[2]!
    expect(radius(last.element, 'rb')).toBe('4px')
    const detail = w.findAll('tbody tr').at(-1)!
    expect(detail.classes()).not.toContain('m3-table-xrow-collapsed')
    expect(radius(detail.element, 'rt')).toBe('4px')
    expect(radius(detail.element, 'rb')).toBe('16px')
  })

  it('MVirtualTable: rows are tiles', () => {
    const w = mount(MVirtualTable, { props: { columns, rows, variant: 'expressive' } })
    const tiles = w.findAll('.m3-table-xrow-box')
    expect(tiles.length).toBeGreaterThan(0)
    expect(radius(tiles[0]!.element, 'rt')).toBe('16px')
  })

  it('MTreeTable: rows are tiles', () => {
    const w = mount(MTreeTable, {
      props: { columns, rows: [{ id: 1, name: 'root', children: [{ id: 2, name: 'leaf' }] }], defaultExpanded: true, variant: 'expressive-contained' },
    })
    const trs = w.findAll('tbody tr')
    expect(trs).toHaveLength(2)
    expect(radius(trs[0]!.element, 'rt')).toBe('16px')
    expect(radius(trs[1]!.element, 'rb')).toBe('16px')
  })
})
