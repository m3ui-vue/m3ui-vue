import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MDrawCanvas from '../components/MDrawCanvas.vue'
import MDrawLayers from '../components/MDrawLayers.vue'
import type { DrawItem, DrawLayer } from '../composables/drawGeometry'

const rect = (id: string, layer?: string): DrawItem => ({ id, type: 'shape', shape: 'rect', from: [0, 0], to: [10, 10], size: 2, color: '#000', ...(layer && { layer }) })

function setup(props: Record<string, unknown> = {}) {
  const w: any = mount(MDrawCanvas, {
    props: {
      modelValue: [] as DrawItem[],
      ...Object.fromEntries(['modelValue', 'layers', 'layer'].map((k) => [`onUpdate:${k}`, (v: unknown) => w.setProps({ [k]: v })])),
      ...props,
    },
    slots: { default: () => h(MDrawLayers) },
    attachTo: document.body,
  })
  const panel = () => w.find('.m3-draw-layers')
  const names = () => panel().findAll('button[aria-pressed]').map((b: any) => b.text())
  const row = (name: string) => panel().findAll('.group').find((r: any) => r.text().includes(name))!
  return { w, panel, names, row }
}

describe('MDrawLayers', () => {
  it('throws outside an MDrawCanvas', () => {
    expect(() => mount(MDrawLayers)).toThrow(/inside <MDrawCanvas>/)
  })

  it('shows one implicit layer until there are layers; adding one makes both real and picks the new one', async () => {
    const { w, panel, names } = setup()
    expect(names()).toEqual(['Layer 1'])
    // The only layer can't be deleted
    expect(panel().find('[aria-label="Delete layer"]').exists()).toBe(false)
    await panel().find('[aria-label="Add layer"]').trigger('click')
    const layers = w.props('layers') as DrawLayer[]
    expect(layers.map((l) => l.name)).toEqual(['Layer 1', 'Layer 2'])
    // Top layer first
    expect(names()).toEqual(['Layer 2', 'Layer 1'])
    expect(w.props('layer')).toBe(layers[1]!.id)
    w.unmount()
  })

  it('picks, hides, locks and reorders layers', async () => {
    const layers: DrawLayer[] = [{ id: 'a', name: 'Sketch' }, { id: 'b', name: 'Ink' }]
    const { w, row, names } = setup({ layers })
    await row('Sketch').find('button[aria-pressed]').trigger('click')
    expect(w.props('layer')).toBe('a')
    expect(row('Sketch').find('button[aria-pressed]').attributes('aria-pressed')).toBe('true')
    await row('Sketch').find('[aria-label="Hide layer"]').trigger('click')
    expect((w.props('layers') as DrawLayer[])[0]).toMatchObject({ id: 'a', visible: false })
    await row('Sketch').find('[aria-label="Show layer"]').trigger('click')
    expect((w.props('layers') as DrawLayer[])[0]!.visible).toBe(true)
    await row('Ink').find('[aria-label="Lock layer"]').trigger('click')
    expect((w.props('layers') as DrawLayer[])[1]).toMatchObject({ id: 'b', locked: true })
    // Up moves it toward the top of the list (the end of the array)
    await row('Sketch').find('[aria-label="Move layer up"]').trigger('click')
    expect((w.props('layers') as DrawLayer[]).map((l) => l.id)).toEqual(['b', 'a'])
    expect(names()).toEqual(['Sketch', 'Ink'])
    // Already on top: nothing
    await row('Sketch').find('[aria-label="Move layer up"]').trigger('click')
    expect((w.props('layers') as DrawLayer[]).map((l) => l.id)).toEqual(['b', 'a'])
    w.unmount()
  })

  it('renames on double-click; Enter keeps the name, Escape and an empty one don\'t', async () => {
    const { w, row, panel } = setup({ layers: [{ id: 'a', name: 'Sketch' }, { id: 'b', name: 'Ink' }] })
    await row('Ink').find('button[aria-pressed]').trigger('dblclick')
    const input = panel().find('input')
    expect(input.exists()).toBe(true)
    ;(input.element as HTMLInputElement).value = '  Colour  '
    await input.trigger('keydown', { key: 'Enter' })
    expect((w.props('layers') as DrawLayer[])[1]!.name).toBe('Colour')
    await row('Colour').find('button[aria-pressed]').trigger('dblclick')
    const again = panel().find('input')
    ;(again.element as HTMLInputElement).value = '   '
    await again.trigger('keydown', { key: 'Enter' })
    expect((w.props('layers') as DrawLayer[])[1]!.name).toBe('Colour')
    w.unmount()
  })

  it('deleting a layer deletes what is on it, items without a layer belonging to the first', async () => {
    const { w, row } = setup({
      layers: [{ id: 'a', name: 'Sketch' }, { id: 'b', name: 'Ink' }],
      layer: 'b',
      modelValue: [rect('loose'), rect('onA', 'a'), rect('onB', 'b')],
    })
    await row('Ink').find('[aria-label="Delete layer"]').trigger('click')
    await nextTick()
    expect((w.props('modelValue') as DrawItem[]).map((i) => i.id)).toEqual(['loose', 'onA'])
    expect((w.props('layers') as DrawLayer[]).map((l) => l.id)).toEqual(['a'])
    // The active layer moves to one that's left
    expect(w.props('layer')).toBe('a')
    w.unmount()
  })
})
