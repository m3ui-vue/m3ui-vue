import { describe, expect, it } from 'vitest'
import { formatDuration, parseDuration, readDuration, type DurationStyle } from '../composables/duration'

const LANGS = ['en', 'es', 'fr', 'pt', 'de', 'ja', 'zh', 'ko', 'ar', 'pl']

describe('parseDuration', () => {
  it.each([
    ['1h 30m', 90], ['1h30m', 90], ['1h30', 90], ['1 H 30 MIN', 90], ['90 min', 90], ['90', 90], ['1:30', 90],
    ['1.5h', 90], ['1,5h', 90], ['.5h', 30], ['PT1H30M', 90], ['pt1h30m', 90], ['P1DT2H', 1560], ['P1W', 10080],
    ['1:30:00', 90], ['0:45', 45], ['100:00', 6000], ['1 hour and 30 minutes', 90], ['1 hour, 30 minutes', 90],
    ['1h + 30m', 90], ['2 days', 2880], ['5m30', 5.5], ['30 s', 0.5], ['1:30 min', 1.5], ['-1h', -60], ['0', 0],
    ['1,200 min', 1200], ['1 hr. 5 min.', 65], ['  2h  ', 120], ["5' 30\"", 5.5], ['１：３０', 90], ['0.1h', 6],
  ])('reads %s as %s minutes', (text, minutes) => {
    expect(parseDuration(text)).toBe(minutes)
  })

  it.each(['', '  ', 'abc', 'h', '1x', '1h 2h', '1:75', '1:2:3:4', '1:30 pm', 'P', 'PT', 'P1Y', 'P1M', '1.2.3h', '1h 200', '1ha', '--1h', '9'.repeat(400)])(
    'refuses %s',
    (text) => { expect(parseDuration(text)).toBeNull() },
  )

  it('takes the unit of the result, of a bare number, and what a colon means', () => {
    expect(parseDuration('1h', { unit: 'seconds' })).toBe(3600)
    expect(parseDuration('90', { unit: 'seconds' })).toBe(90)
    expect(parseDuration('2', { unit: 'seconds', bareUnit: 'hours' })).toBe(7200)
    expect(parseDuration('1:30', { unit: 'seconds', colon: 'm:ss' })).toBe(90)
    expect(parseDuration('1:30.5', { unit: 'ms', colon: 'm:ss' })).toBe(90500)
    expect(parseDuration('1:30.5')).toBeNull()
    expect(parseDuration('1:00:00', { unit: 'seconds', colon: 'm:ss' })).toBe(3600)
  })

  it('reads the units and separators of the language, and the common ones in any', () => {
    expect(parseDuration('2 horas y 15 minutos', { lang: 'es' })).toBe(135)
    expect(parseDuration('1.500 min', { lang: 'es' })).toBe(1500)
    expect(parseDuration('2 Stunden und 5 Min.', { lang: 'de' })).toBe(125)
    expect(parseDuration('2時間30分', { lang: 'ja' })).toBe(150)
    expect(parseDuration('1小时30分钟', { lang: 'zh' })).toBe(90)
    expect(parseDuration('2시간 30분', { lang: 'ko' })).toBe(150)
    // Arabic writes "two hours" as one word, and "and" against the next one
    expect(parseDuration('ساعتان و30 دقيقة', { lang: 'ar' })).toBe(150)
    expect(parseDuration('٢ ساعة', { lang: 'ar' })).toBe(120)
    for (const lang of LANGS) expect(parseDuration('1h 30min', { lang }), lang).toBe(90)
  })

  it('says where each piece is in the original text', () => {
    const t = '  1h   30 min'
    const cut = readDuration(t)!.segments.map((s) => [s.unit, t.slice(s.start, s.numberEnd), t.slice(s.start, s.end)])
    expect(cut).toEqual([['hours', '1', '1h'], ['minutes', '30', '30 min']])
    expect(readDuration('PT1H30M')!.segments.map((s) => [s.unit, s.start, s.end])).toEqual([['hours', 2, 4], ['minutes', 4, 7]])
    expect(readDuration('1:30')!.segments.map((s) => [s.unit, s.start, s.end])).toEqual([['hours', 0, 1], ['minutes', 2, 4]])
  })
})

describe('formatDuration', () => {
  it('writes each style', () => {
    expect(formatDuration(90)).toBe('1h 30m')
    expect(formatDuration(90, { style: 'short' })).toBe('1 hr, 30 min')
    expect(formatDuration(90, { style: 'long' })).toBe('1 hour, 30 minutes')
    expect(formatDuration(90, { style: 'digital' })).toBe('1:30')
    expect(formatDuration(90, { style: 'iso' })).toBe('PT1H30M')
    expect(formatDuration(90, { lang: 'es' })).toBe('1h 30min')
  })

  it('handles zero, negatives, days and fractions', () => {
    expect(formatDuration(0)).toBe('0m')
    expect(formatDuration(0, { unit: 'seconds' })).toBe('0s')
    expect(formatDuration(0, { style: 'iso' })).toBe('PT0S')
    expect(formatDuration(0, { style: 'digital' })).toBe('0:00')
    expect(formatDuration(-90)).toBe('-1h 30m')
    expect(formatDuration(2160)).toBe('36h')
    expect(formatDuration(2160, { largest: 'days' })).toBe('1d 12h')
    expect(formatDuration(2160, { largest: 'days', style: 'iso' })).toBe('P1DT12H')
    expect(formatDuration(1500, { unit: 'ms' })).toBe('1s 500ms')
    expect(formatDuration(1500, { unit: 'ms', style: 'iso' })).toBe('PT1.5S')
    expect(formatDuration(65, { unit: 'seconds', style: 'digital', colon: 'm:ss' })).toBe('1:05')
    expect(formatDuration(65, { unit: 'seconds', style: 'digital' })).toBe('0:01:05')
    expect(formatDuration(NaN)).toBe('')
  })

  it('reads back what it wrote, in every language and style', () => {
    const styles: DurationStyle[] = ['narrow', 'short', 'long', 'digital', 'iso']
    for (const lang of LANGS) for (const style of styles) for (const colon of ['h:mm', 'm:ss'] as const) for (const largest of ['hours', 'days'] as const) {
      for (const ms of [0, 1, 1500, 60_000, 90_000, 120_000, 3_600_000, 5_400_000, 7_200_000, 7_320_000, 90_061_005, 180_000_000]) {
        const text = formatDuration(ms, { unit: 'ms', lang, style, colon, largest })
        expect(parseDuration(text, { unit: 'ms', lang, colon }), `${lang} ${style} ${ms}: ${text}`).toBe(ms)
      }
    }
  })
})
