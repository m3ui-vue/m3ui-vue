import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MTable from '../components/MTable.vue'
import MDataTable from '../components/MDataTable.vue'

let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

// happy-dom has no layout: every element is `width` px wide (the table measures its own width)
function setWidth(width: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width)
}

const columns = [
  { key: 'name', label: 'Name', priority: 1 },
  { key: 'email', label: 'Email' },
  { key: 'role', label: 'Role', priority: 2 },
  { key: 'city', label: 'City' },
]
const rows = [
  { id: 1, name: 'Ada', email: 'ada@x.dev', role: 'Admin', city: 'London' },
  { id: 2, name: 'Linus', email: 'linus@x.dev', role: 'Dev', city: 'Portland' },
]

async function mountTable(comp: any, props: Record<string, unknown>, opts: { width?: number; attrs?: Record<string, unknown>; slots?: Record<string, any> } = {}) {
  setWidth(opts.width ?? 360)
  w = mount(comp, { props: { columns, rows, searchable: false, ...props }, attrs: opts.attrs, slots: opts.slots, attachTo: document.body, global: { stubs: { transition: false } } })
  await nextTick()
  await nextTick()
  return w
}
const headers = () => [...document.querySelectorAll('thead th')].map((th) => th.textContent!.trim()).filter(Boolean)

describe.each([['MTable', MTable], ['MDataTable', MDataTable]])('%s mobileLayout', (_name, comp) => {
  it("stays a full table by default, even when narrow", async () => {
    await mountTable(comp, {})
    expect(headers()).toEqual(['Name', 'Email', 'Role', 'City'])
  })

  it('stays a full table when wider than the breakpoint', async () => {
    await mountTable(comp, { mobileLayout: 'priority' }, { width: 900 })
    expect(headers()).toEqual(['Name', 'Email', 'Role', 'City'])
  })

  it('priority keeps the ranked columns; a tap opens the rest and the actions in place', async () => {
    await mountTable(comp, { mobileLayout: 'priority' }, { slots: { 'row-actions': ({ row }: any) => h('button', { class: 'act' }, `Edit ${row.name}`) } })
    expect(headers()).toEqual(['Name', 'Role'])
    const details = document.querySelectorAll('.m3-table-details')
    expect(details).toHaveLength(2)
    expect(details[0]!.textContent).toContain('Email')
    expect(details[0]!.textContent).toContain('ada@x.dev')
    expect(details[0]!.textContent).toContain('Edit Ada')
    expect(details[0]!.classList.contains('m3-table-details-open')).toBe(false)
    ;(document.querySelector('tbody tr') as HTMLElement).click()
    await nextTick()
    expect(document.querySelectorAll('.m3-table-details')[0]!.classList.contains('m3-table-details-open')).toBe(true)
    // The actions left the row for the details
    expect(document.querySelector('tbody tr')!.textContent).not.toContain('Edit Ada')
  })

  it('priority keeps the top mobileColumns ranked columns', async () => {
    const cols = columns.map((c) => (c.key === 'city' ? { ...c, priority: 0 } : c))
    await mountTable(comp, { mobileLayout: 'priority', columns: cols, mobileColumns: 3 })
    expect(headers()).toEqual(['City', 'Name', 'Role'])
  })

  it('priority: with a rowClick listener a tap emits it and only the chevron opens the row', async () => {
    const onRowClick = vi.fn()
    await mountTable(comp, { mobileLayout: 'priority' }, { attrs: { onRowClick } })
    ;(document.querySelector('tbody tr') as HTMLElement).click()
    await nextTick()
    expect(onRowClick).toHaveBeenCalledWith(rows[0])
    expect(document.querySelector('.m3-table-details-open')).toBeNull()
    ;(document.querySelector('tbody tr button[aria-expanded]') as HTMLElement).click()
    await nextTick()
    expect(document.querySelectorAll('.m3-table-details')[0]!.classList.contains('m3-table-details-open')).toBe(true)
  })

  it('list shows headline, supporting and trailing text, and a tap shows every field in a sheet', async () => {
    // Name, Role, City ranked: headline, supporting, trailing
    const cols = columns.map((c) => (c.key === 'city' ? { ...c, priority: 3 } : c))
    await mountTable(comp, { mobileLayout: 'list', columns: cols })
    expect(document.querySelector('table')).toBeNull()
    const item = document.querySelector('li')!
    expect(item.textContent).toContain('Ada')
    expect(item.textContent).toContain('Admin')
    expect(item.textContent).toContain('London')
    expect(item.textContent).not.toContain('ada@x.dev')
    const first = [...document.querySelectorAll<HTMLElement>('li *')].find((el) => el.textContent?.trim() === 'Ada')!
    first.click()
    await nextTick()
    await nextTick()
    const sheet = document.querySelector('[role="dialog"]')!
    expect(sheet).toBeTruthy()
    expect(sheet.textContent).toContain('ada@x.dev')
    expect(sheet.textContent).toContain('Email')
    // Shown, not a collapsed in-place block (a boolean prop left out is false, not undefined)
    expect(sheet.querySelector('.m3-table-details')).toBeNull()
    expect(sheet.querySelector('[inert]')).toBeNull()
  })
})

describe('MDataTable compact extras', () => {
  it('priority opens rows through v-model:expanded and shows #row-expand in the details', async () => {
    await mountTable(MDataTable, { mobileLayout: 'priority', expandable: true }, { slots: { 'row-expand': ({ row }: any) => h('p', `More about ${row.name}`) } })
    // No leading expand column in the priority layout: the chevron is trailing
    expect(document.querySelectorAll('thead th')).toHaveLength(3)
    ;(document.querySelector('tbody tr') as HTMLElement).click()
    await nextTick()
    expect(w!.emitted('update:expanded')?.[0]).toEqual([[1]])
    expect(document.querySelector('.m3-table-details-open')!.textContent).toContain('More about Ada')
  })

  it("list draws cells with the column's render", async () => {
    const cols = [{ key: 'name', label: 'Name', priority: 1, render: (v: string) => h('b', { class: 'rendered' }, v.toUpperCase()) }, { key: 'role', label: 'Role' }]
    await mountTable(MDataTable, { mobileLayout: 'list', columns: cols })
    expect(document.querySelector('.rendered')!.textContent).toBe('ADA')
  })
})
