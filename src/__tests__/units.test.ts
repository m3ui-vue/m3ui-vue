import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import {
  bestUnit, convertAll, convertUnit, findUnit, formatUnit, parseQuantity, unitCategories, units, unitsOf,
} from '../composables/units'
import { useUnits } from '../composables/useUnits'
import { M3_LOCALE_KEY } from '../composables/useLocale'

describe('convertUnit', () => {
  it('converts within every category', () => {
    expect(convertUnit(1, 'km', 'm')).toBe(1000)
    expect(convertUnit(1, 'mi', 'km')).toBeCloseTo(1.609344, 9)
    expect(convertUnit(12, 'in', 'ft')).toBe(1)
    expect(convertUnit(1, 'lb', 'g')).toBeCloseTo(453.59237, 9)
    expect(convertUnit(1, 'gal', 'l')).toBeCloseTo(3.785411784, 9)
    expect(convertUnit(1, 'cup', 'tbsp')).toBe(16)
    expect(convertUnit(3, 'tsp', 'tbsp')).toBe(1)
    expect(convertUnit(90, 'min', 'h')).toBe(1.5)
    expect(convertUnit(1, 'wk', 'd')).toBe(7)
    expect(convertUnit(100, 'km/h', 'm/s')).toBeCloseTo(27.7778, 4)
    expect(convertUnit(1, 'kn', 'km/h')).toBeCloseTo(1.852, 9)
    expect(convertUnit(1, 'ha', 'm2')).toBe(10000)
    expect(convertUnit(1, 'ac', 'ft2')).toBeCloseTo(43560, 6)
    expect(convertUnit(1, 'GiB', 'MiB')).toBe(1024)
    expect(convertUnit(1, 'GB', 'MB')).toBe(1000)
    expect(convertUnit(8, 'bit', 'B')).toBe(1)
    expect(convertUnit(100, 'Mbit', 'MB')).toBe(12.5)
  })

  it('converts temperatures with their offsets', () => {
    expect(convertUnit(100, 'degC', 'degF')).toBe(212)
    expect(convertUnit(32, 'degF', 'degC')).toBe(0)
    expect(convertUnit(-40, 'degF', 'degC')).toBe(-40)
    expect(convertUnit(0, 'K', 'degC')).toBe(-273.15)
    expect(convertUnit(72, '°F', '°C')).toBeCloseTo(22.2222, 4)
  })

  it('drops floating point noise and round-trips', () => {
    expect(convertUnit(0.1 + 0.2, 'm', 'm')).toBe(0.1 + 0.2)
    expect(convertUnit(30, 'cm', 'm')).toBe(0.3)
    for (const id of Object.keys(units)) {
      const d = units[id]!
      const other = unitsOf(d.category).at(-1)!
      expect(convertUnit(convertUnit(3.7, d, other), other, d)).toBeCloseTo(3.7, 9)
    }
  })

  it('throws for unknown units and across categories', () => {
    expect(() => convertUnit(1, 'kg', 'm')).toThrow(/mass.*length/)
    expect(() => convertUnit(1, 'parsec', 'm')).toThrow(/Unknown unit/)
  })

  it('convertAll lists the rest of the category', () => {
    const all = convertAll(1, 'm')
    expect(all.map((x) => x.unit.id)).toContain('ft')
    expect(all.every((x) => x.unit.category === 'length' && x.unit.id !== 'm')).toBe(true)
  })
})

describe('units table', () => {
  it('finds units by id, symbol and alias', () => {
    expect(findUnit('kilometres')!.id).toBe('km')
    expect(findUnit('°C')!.id).toBe('degC')
    expect(findUnit('Feet')!.id).toBe('ft')
    expect(findUnit('MB')!.id).toBe('MB')
    expect(findUnit('L')!.id).toBe('l')
    expect(findUnit('nope')).toBeUndefined()
    expect(unitCategories).toHaveLength(8)
    for (const c of unitCategories) expect(unitsOf(c).length).toBeGreaterThan(2)
  })
})

describe('bestUnit', () => {
  it('climbs and descends its ladder', () => {
    expect(bestUnit(1500, 'm')).toMatchObject({ value: 1.5, unit: { id: 'km' } })
    expect(bestUnit(0.02, 'm')).toMatchObject({ value: 2, unit: { id: 'cm' } })
    expect(bestUnit(5e6, 'B')).toMatchObject({ value: 5, unit: { id: 'MB' } })
    expect(bestUnit(3 * 1024 ** 3, 'B', { system: 'binary' })).toMatchObject({ value: 3, unit: { id: 'GiB' } })
    expect(bestUnit(7200, 's')).toMatchObject({ value: 2, unit: { id: 'h' } })
    expect(bestUnit(30, 'in')).toMatchObject({ value: 2.5, unit: { id: 'ft' } })
    expect(bestUnit(5000, 'm', { system: 'imperial' }).unit.id).toBe('mi')
  })

  it('leaves temperatures, speeds and zero alone', () => {
    expect(bestUnit(5000, 'degC').unit.id).toBe('degC')
    expect(bestUnit(500, 'km/h').unit.id).toBe('km/h')
    expect(bestUnit(0, 'm').unit.id).toBe('m')
  })
})

describe('formatUnit', () => {
  it('uses Intl units where Intl has them', () => {
    expect(formatUnit(5, 'km', { locale: 'en' })).toBe('5 km')
    expect(formatUnit(5.5, 'km', { locale: 'en', unitDisplay: 'long' })).toBe('5.5 kilometers')
    expect(formatUnit(5.5, 'km', { locale: 'es', unitDisplay: 'long' })).toBe('5,5 kilómetros')
    expect(formatUnit(1234.567, 'm', { locale: 'de' })).toBe('1.234,57 m')
  })

  it('falls back to the symbol', () => {
    expect(formatUnit(12, 'm2', { locale: 'en' })).toBe('12 m²')
    expect(formatUnit(300, 'K', { locale: 'en' })).toBe('300 K')
    expect(formatUnit(3, 'KiB', { locale: 'en', unitDisplay: 'long' })).toBe('3 KiB')
  })

  it('keeps small values readable', () => {
    expect(formatUnit(0.000123, 'km', { locale: 'en' })).toBe('0.000123 km')
    expect(formatUnit(2 / 3, 'm', { locale: 'en', maximumFractionDigits: 1 })).toBe('0.7 m')
  })
})

describe('parseQuantity', () => {
  it('reads what people type', () => {
    expect(parseQuantity('5 km')).toMatchObject({ value: 5, unit: { id: 'km' } })
    expect(parseQuantity('3.2kg')).toMatchObject({ value: 3.2, unit: { id: 'kg' } })
    expect(parseQuantity('72 °F')).toMatchObject({ value: 72, unit: { id: 'degF' } })
    expect(parseQuantity('1,5 l')).toMatchObject({ value: 1.5, unit: { id: 'l' } })
    expect(parseQuantity('1,500 m')).toMatchObject({ value: 1500, unit: { id: 'm' } })
    expect(parseQuantity('1.234,5 g')).toMatchObject({ value: 1234.5, unit: { id: 'g' } })
    expect(parseQuantity('−4 C')).toMatchObject({ value: -4, unit: { id: 'degC' } })
    expect(parseQuantity('two km')).toBeNull()
    expect(parseQuantity('5 parsecs')).toBeNull()
  })
})

describe('useUnits', () => {
  it("formats in the app's language", () => {
    let api!: ReturnType<typeof useUnits>
    mount(defineComponent({ setup() { api = useUnits({ unitDisplay: 'long' }); return () => h('div') } }), {
      global: { provide: { [M3_LOCALE_KEY as symbol]: { lang: 'es' } } },
    })
    expect(api.lang.value).toBe('es')
    expect(api.format(2, 'km')).toBe('2 kilómetros')
    expect(api.format(api.best(1500, 'm'))).toBe('1,5 kilómetros')
    expect(api.formatAs(100, 'degC', 'degF', { unitDisplay: 'short' })).toBe('212 °F')
    expect(api.convert(1, 'km', 'm')).toBe(1000)
  })
})
