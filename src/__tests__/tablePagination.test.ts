import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MTable from '../components/MTable.vue'
import MDataTable from '../components/MDataTable.vue'
import MPagination from '../components/MPagination.vue'

const columns = [{ key: 'name', label: 'Name' }]
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}` }))

describe('tables: pagination prop', () => {
  it('true (default) always shows the paginator', () => {
    const w = mount(MTable, { props: { columns, rows: rows(3), searchable: false } })
    expect(w.findComponent(MPagination).exists()).toBe(true)
  })

  it("'auto' hides it with a single page and shows it with more", async () => {
    const w = mount(MDataTable, { props: { columns, rows: rows(3), searchable: false, pagination: 'auto' } })
    expect(w.findComponent(MPagination).exists()).toBe(false)
    await w.setProps({ rows: rows(25) })
    expect(w.findComponent(MPagination).exists()).toBe(true)
  })

  it('false shows every row without a paginator', () => {
    const w = mount(MTable, { props: { columns, rows: rows(25), searchable: false, pagination: false } })
    expect(w.findComponent(MPagination).exists()).toBe(false)
    expect(w.findAll('tbody tr')).toHaveLength(25)
  })
})

describe('MPagination compact', () => {
  it('simple drops the page text', () => {
    const w = mount(MPagination, { props: { page: 1, perPage: 10, total: 30, compact: true } })
    expect(w.text()).not.toContain('Page 1 of 3')
    expect(w.text()).toContain('30')
  })

  it('pages shows no siblings', () => {
    const w = mount(MPagination, { props: { page: 10, perPage: 10, total: 200, variant: 'pages', compact: true } })
    const nums = w.findAll('.m3-pagination-page').map((b) => b.text())
    expect(nums).toEqual(['1', '10', '20'])
  })
})
