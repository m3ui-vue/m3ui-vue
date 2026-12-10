import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import type * as Maplibre from 'maplibre-gl'
import MMapFeatureInfo from '../components/MMapFeatureInfo.vue'
import { fieldLabel, identifyFeatures, type MapIdentifyResult, type MapLayerInfo, type MapLayerModel } from '../composables/mapAdapters'

const layer = (id: string, identify: MapLayerInfo['identify']) => ({ id, title: id.toUpperCase(), identify }) as MapLayerInfo

describe('fieldLabel', () => {
  it('the format\'s label, else the key capitalized', () => {
    expect(fieldLabel('population')).toBe('Population')
    expect(fieldLabel('pop', { label: 'Inhabitants' })).toBe('Inhabitants')
    expect(fieldLabel('')).toBe('')
  })
})

describe('identifyFeatures', () => {
  const features = [
    { layer: { id: 'cities' }, properties: { name: 'Rosario', pop: 1300000, secret: 'x', layerId: 'internal', empty: '' } },
    { layer: { id: 'rivers' }, properties: { name: 'Paraná' } },
    { layer: { id: 'cities' }, properties: { secret: 'only hidden' } },
  ]
  const map = {
    getLayer: (id: string) => (id === 'gone' ? undefined : { id }),
    queryRenderedFeatures: (_p: unknown, o: { layers: string[] }) => features.filter((f) => o.layers.includes(f.layer.id)),
  } as unknown as Maplibre.Map

  it('lists the identify layers\' features with their properties formatted, internals and hidden ones left out', () => {
    const model = {
      layers: [
        layer('cities', { format: { pop: { label: 'Population', mask: '#,###', suffix: 'people' }, secret: { hidden: true } }, exclude: ['empty'] }),
        layer('rivers', false),
        layer('gone', { format: {}, exclude: [] }),
      ],
    } as unknown as MapLayerModel
    const results = identifyFeatures(map, [0, 0], model)
    // Rivers isn't identifiable; the feature with only hidden properties gives nothing
    expect(results).toHaveLength(1)
    expect(results[0]!.layer.id).toBe('cities')
    expect(results[0]!.fields).toEqual([
      { key: 'name', label: 'Name', value: 'Rosario' },
      { key: 'pop', label: 'Population', value: `${new Intl.NumberFormat(undefined, { useGrouping: true }).format(1300000)} people` },
    ])
  })

  it('nothing without a model or identify layers', () => {
    expect(identifyFeatures(map, [0, 0], undefined)).toEqual([])
    expect(identifyFeatures(map, [0, 0], { layers: [layer('rivers', false)] } as unknown as MapLayerModel)).toEqual([])
  })
})

describe('MMapFeatureInfo', () => {
  const results = [
    { layer: { id: 'cities', title: 'Cities' }, feature: {}, fields: [{ key: 'name', label: 'Name', value: 'Rosario' }, { key: 'zip', label: 'ZIP', value: '' }] },
    { layer: { id: 'parks', title: 'Parks' }, feature: {}, fields: [{ key: 'area', label: 'Area', value: '0' }] },
  ] as unknown as MapIdentifyResult[]

  it('a card per result: its layer\'s title and a term per field, "not available" for empty values', () => {
    const w = mount(MMapFeatureInfo, { props: { results } })
    const cards = w.findAll('.rounded-2xl')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.text()).toContain('Cities')
    expect(cards[0]!.findAll('dt').map((d) => d.text())).toEqual(['Name', 'ZIP'])
    expect(cards[0]!.findAll('dd').map((d) => d.text())).toEqual(['Rosario', 'Not available'])
    // "0" is a value
    expect(cards[1]!.find('dd').text()).toBe('0')
  })

  it('#value replaces how a value is shown', () => {
    const w = mount(MMapFeatureInfo, {
      props: { results },
      slots: { value: ({ field, result }: { field: { value: string }; result: MapIdentifyResult }) => h('a', { href: '#' }, `${result.layer.title}:${field.value}`) },
    })
    expect(w.findAll('a').map((a) => a.text())).toEqual(['Cities:Rosario', 'Cities:', 'Parks:0'])
  })

  it('renders nothing for no results', () => {
    expect(mount(MMapFeatureInfo, { props: { results: [] } }).findAll('dl')).toHaveLength(0)
  })
})
