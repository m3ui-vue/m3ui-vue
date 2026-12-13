import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MJsonViewer from '../components/MJsonViewer.vue'

const data = { name: 'Ada', age: 36, admin: true, nick: null, tags: ['x', 'y'], address: { city: 'London', geo: { lat: 51.5 } } }
const text = (w: ReturnType<typeof mount>) => w.text().replace(/\s+/g, ' ')

describe('MJsonViewer', () => {
  it('shows a primitive root as its formatted value', () => {
    expect(mount(MJsonViewer, { props: { data: 'hi' } }).text()).toBe('"hi"')
    expect(mount(MJsonViewer, { props: { data: 42 } }).find('span').classes()).toContain('text-primary')
    expect(mount(MJsonViewer, { props: { data: null } }).text()).toBe('null')
  })

  it('expands two levels by default and colors values by type', () => {
    const w = mount(MJsonViewer, { props: { data } })
    const t = text(w)
    expect(t).toContain('root')
    expect(t).toContain('"name":"Ada"')
    expect(t).toContain('"city":"London"')
    // The third level stays collapsed with a field count
    expect(t).toContain('1 field')
    expect(t).not.toContain('"lat"')
    const values = w.findAll('span').filter((s) => ['"Ada"', '36', 'true', 'null'].includes(s.text()))
    expect(values.map((v) => v.classes().find((c) => c.startsWith('text-')))).toEqual(['text-success', 'text-primary', 'text-tertiary', 'text-on-surface-variant'])
  })

  it('toggles a node by clicking its header', async () => {
    const w = mount(MJsonViewer, { props: { data, expandDepth: 0 } })
    expect(text(w)).toContain('6 fields')
    expect(text(w)).not.toContain('"name"')
    await w.find('button').trigger('click')
    expect(text(w)).toContain('"name":"Ada"')
    await w.find('button').trigger('click')
    expect(text(w)).not.toContain('"name"')
  })

  it('counts array elements and takes custom labels', () => {
    const w = mount(MJsonViewer, { props: { data: [1, 2, 3], expandDepth: 0 } })
    expect(text(w)).toContain('[3 elements]')
    const l = mount(MJsonViewer, { props: { data: [1, 2, 3], expandDepth: 0, labels: { elements: '{count} items' } } })
    expect(text(l)).toContain('3 items')
  })

  it('uses rootName for the root, and is laid out left to right', () => {
    const w = mount(MJsonViewer, { props: { data: {}, rootName: 'payload' } })
    expect(w.text()).toContain('payload')
    expect(w.attributes('dir')).toBe('ltr')
  })
})

describe('MJsonViewer variant', () => {
  it('keeps the outlined box by default', () => {
    const w = mount(MJsonViewer, { props: { data } })
    expect(w.classes()).toEqual(expect.arrayContaining(['rounded-lg', 'border', 'bg-surface-container-lowest']))
    expect(w.find('[data-json-toggle]').exists()).toBe(false)
  })

  it('expressive: a tonal tile, pill toggles with a turning chevron, count pills, tonal booleans', async () => {
    const w = mount(MJsonViewer, { props: { data, variant: 'expressive', expandDepth: 1 } })
    expect(w.classes()).toEqual(expect.arrayContaining(['m3-editor-x', 'rounded-xl', 'bg-surface-container-low']))
    expect(w.attributes('data-variant')).toBe('expressive')
    const chevron = w.find('[data-json-chevron]').element as HTMLElement
    expect(chevron.style.transform).toBe('rotate(90deg)')
    // Nested nodes are expressive too; the collapsed ones show a count pill
    expect(w.find('[data-json-count]').exists()).toBe(true)
    const bool = w.findAll('span').find((s) => s.text() === 'true')!
    expect(bool.classes()).toContain('bg-tertiary-container')
    await w.find('[data-json-toggle]').trigger('click')
    expect(text(w)).toContain('6 fields')
  })

  it('expressive-contained: the tree is a surface tile inside a tonal frame', () => {
    const w = mount(MJsonViewer, { props: { data, variant: 'expressive-contained' } })
    expect(w.classes()).toEqual(expect.arrayContaining(['m3-editor-x-contained', 'bg-surface-container', 'p-2']))
    const tile = w.find('.rounded-lg-increased')
    expect(tile.classes()).toContain('bg-surface')
    expect(w.findAll('.m3-editor-x-contained')).toHaveLength(1)
    expect(text(w)).toContain('"name":"Ada"')
  })
})
