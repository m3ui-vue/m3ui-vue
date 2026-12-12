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
