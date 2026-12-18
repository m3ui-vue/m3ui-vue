import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { createFormatter, useFormat } from '../composables/useFormat'
import { M3_LOCALE_KEY } from '../composables/useLocale'

// Intl puts narrow no-break spaces in some formats: compare with plain spaces
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')

describe('createFormatter', () => {
  const en = createFormatter('en')
  const es = createFormatter('es')

  it('numbers, money, percent, compact', () => {
    expect(en.number(1234.5)).toBe('1,234.5')
    expect(es.number(12345.5)).toBe('12.345,5')
    expect(en.number(0.256, { style: 'percent' })).toBe('26%')
    expect(plain(es.money(15000, 'ARS'))).toContain('15.000,00')
    expect(es.money(1500, 'ARS')).toContain('AR$')
    expect(plain(en.money(1500, 'USD', { trimZeros: true }))).toBe('US$1,500')
    expect(en.money(12.5)).toBe('12.50')
    expect(en.percent(0.2)).toBe('20%')
    expect(en.percent(0.1234, { digits: 1 })).toBe('12.3%')
    expect(en.compact(1250000)).toBe('1.3M')
    expect(en.compact(1250000, { display: 'long' })).toBe('1.3 million')
  })

  it('bytes and units, ours and Intl\'s', () => {
    expect(en.bytes(5_300_000)).toBe('5.3 MB')
    expect(en.unit(12, 'kilometer-per-hour')).toBe('12 km/h')
    expect(en.unit(5.5, 'km', { display: 'long' })).toBe('5.5 kilometers')
    expect(plain(es.unit(3, 'liter', { display: 'long' }))).toBe('3 litros')
  })

  it('dates by preset or options; an invalid one is empty', () => {
    const d = new Date(2026, 11, 18, 15, 30)
    expect(en.date(d)).toBe('Dec 18, 2026')
    expect(en.date(d, 'short')).toBe('12/18/26')
    expect(plain(en.date(d, 'time'))).toBe('3:30 PM')
    expect(es.date(d, 'long')).toBe('18 de diciembre de 2026')
    expect(en.date(d, { month: 'long' })).toBe('December')
    expect(en.date(d.getTime(), 'short')).toBe('12/18/26')
    expect(en.date('nope')).toBe('')
  })

  it('relative times in the unit a person would use', () => {
    const now = new Date(2026, 11, 18, 12, 0).getTime()
    expect(en.relative(now - 3 * 60_000, { now })).toBe('3 minutes ago')
    expect(en.relative(now + 24 * 3600_000, { now })).toBe('tomorrow')
    expect(es.relative(now - 2 * 3600_000, { now })).toBe('hace 2 horas')
    expect(en.relative(now + 24 * 3600_000, { now, numeric: 'always' })).toBe('in 1 day')
  })

  it('durations leave zero parts out', () => {
    expect(en.duration(5400, { style: 'digital' })).toBe('1:30:00')
    expect(en.duration(75, { style: 'digital' })).toBe('1:15')
    const long = en.duration(5400, { style: 'long' })
    expect(long).toContain('1 hour')
    expect(long).toContain('30 minutes')
    expect(long).not.toContain('second')
    expect(en.duration(0)).toMatch(/^0/)
  })

  it('lists and plurals', () => {
    expect(en.list(['a', 'b', 'c'])).toBe('a, b, and c')
    expect(es.list(['a', 'b', 'c'])).toBe('a, b y c')
    expect(es.list(['a', 'b'], { type: 'or' })).toBe('a o b')
    const files = { one: '# file', other: '# files' }
    expect(en.plural(1, files)).toBe('1 file')
    expect(en.plural(1200, files)).toBe('1,200 files')
    expect(en.plural(0, { ...files, zero: 'No files' })).toBe('No files')
    expect(en.plural(0, files)).toBe('0 files')
  })

  it('an unknown language falls back to English instead of throwing', () => {
    expect(createFormatter('not a language!').number(1234)).toBe('1,234')
  })
})

describe('useFormat', () => {
  it('writes in the app\'s language and follows a change of it', async () => {
    const locale = ref({ lang: 'es' })
    const w = mount(defineComponent({
      setup() {
        const f = useFormat()
        return () => h('p', `${f.lang} ${f.number(1234.5)}`)
      },
    }), { global: { provide: { [M3_LOCALE_KEY as symbol]: locale } } })
    expect(w.text()).toBe('es 1234,5')
    locale.value = { lang: 'en' }
    await nextTick()
    expect(w.text()).toBe('en 1,234.5')
  })
})
