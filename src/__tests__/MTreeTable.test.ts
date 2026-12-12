import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import MTreeTable, { type TreeTableRow } from '../components/MTreeTable.vue'

const columns = [
  { key: 'name', label: 'Name' },
  { key: 'size', label: 'Size', align: 'right' as const, width: '80px' },
]
const rows = (): TreeTableRow[] => [
  { id: 1, name: 'docs', children: [{ id: 2, name: 'a.md', size: '1 KB' }, { id: 3, name: 'img', children: [{ id: 4, name: 'b.png', size: '9 KB' }] }] },
  { id: 5, name: 'README', size: '2 KB' },
]
const names = (w: ReturnType<typeof mount>) => w.findAll('tbody tr').map((tr) => tr.find('td').text().replace(/chevron_right/g, '').trim())

describe('MTreeTable', () => {
  it('renders headers with width and alignment, and only the root rows', () => {
    const w = mount(MTreeTable, { props: { columns, rows: rows() } })
    const ths = w.findAll('th')
    expect(ths.map((t) => t.text())).toEqual(['Name', 'Size'])
    expect(ths[1]!.classes()).toContain('text-end')
    expect((ths[1]!.element as HTMLElement).style.width).toBe('80px')
    expect(names(w)).toEqual(['docs', 'README'])
  })

  it('a missing value shows a dash', () => {
    const w = mount(MTreeTable, { props: { columns, rows: rows() } })
    expect(w.findAll('tbody tr')[0]!.findAll('td')[1]!.text()).toBe('—')
  })

  it('the toggle expands and collapses a row without emitting rowClick', async () => {
    const w = mount(MTreeTable, { props: { columns, rows: rows() } })
    const toggle = w.find('button[aria-label="Expand"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(names(w)).toEqual(['docs', 'a.md', 'img', 'README'])
    expect(w.find('button[aria-label="Collapse"]').attributes('aria-expanded')).toBe('true')
    expect(w.emitted('rowClick')).toBeUndefined()
    await w.find('button[aria-label="Collapse"]').trigger('click')
    expect(names(w)).toEqual(['docs', 'README'])
  })

  it('defaultExpanded opens every branch', () => {
    const w = mount(MTreeTable, { props: { columns, rows: rows(), defaultExpanded: true } })
    expect(names(w)).toEqual(['docs', 'a.md', 'img', 'b.png', 'README'])
  })

  it('indents each depth by the indent prop, on the inline-start side', () => {
    const w = mount(MTreeTable, { props: { columns, rows: rows(), defaultExpanded: true, indent: 16 } })
    const pads = w.findAll('tbody tr').map((tr) => (tr.find('td > div').element as HTMLElement).style.paddingInlineStart)
    expect(pads).toEqual(['0px', '16px', '16px', '32px', '0px'])
  })

  it('emits rowClick with the row', async () => {
    const w = mount(MTreeTable, { props: { columns, rows: rows() } })
    await w.findAll('tbody tr')[1]!.trigger('click')
    expect(w.emitted('rowClick')![0]![0]).toMatchObject({ id: 5 })
  })

  it('cell slots get the row, value and depth', () => {
    const w = mount(MTreeTable, {
      props: { columns, rows: rows(), defaultExpanded: true },
      slots: { 'cell-size': ({ value, depth }: { value: string; depth: number }) => h('b', `${value ?? '-'}@${depth}`) },
    })
    expect(w.findAll('b').map((b) => b.text())).toEqual(['-@0', '1 KB@1', '-@1', '9 KB@2', '2 KB@0'])
  })

  it('the toolbar slot gets expandAll/collapseAll', async () => {
    const w = mount(MTreeTable, {
      props: { columns, rows: rows() },
      slots: {
        toolbar: ({ expandAll, collapseAll }: { expandAll: () => void; collapseAll: () => void }) => [
          h('button', { class: 'all', onClick: expandAll }, 'all'),
          h('button', { class: 'none', onClick: collapseAll }, 'none'),
        ],
      },
    })
    await w.find('.all').trigger('click')
    expect(names(w)).toHaveLength(5)
    await w.find('.none').trigger('click')
    expect(names(w)).toHaveLength(2)
  })

  it('shows the empty text across all columns', () => {
    const w = mount(MTreeTable, { props: { columns, rows: [], emptyText: 'Empty' } })
    const td = w.find('tbody td')
    expect(td.attributes('colspan')).toBe('2')
    expect(td.find('p').text()).toBe('Empty')
  })
})
