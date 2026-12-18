import { useLocale } from './useLocale'
import { intlDate, intlList, intlNumber, intlPlural, intlRelative, relativeParts } from './_intl'
import { formatMoney } from './_money'
import { formatBytes } from './fileIcons'
import { findUnit, formatUnit } from './units'

/** A date the formatters take: a Date, epoch milliseconds or an ISO string */
export type DateInput = Date | number | string

/** The date presets: Intl's date styles, a time, or both */
export type DatePreset = 'short' | 'medium' | 'long' | 'full' | 'time' | 'datetime'

const DATE_PRESETS: Record<DatePreset, Intl.DateTimeFormatOptions> = {
  short: { dateStyle: 'short' },
  medium: { dateStyle: 'medium' },
  long: { dateStyle: 'long' },
  full: { dateStyle: 'full' },
  time: { timeStyle: 'short' },
  datetime: { dateStyle: 'medium', timeStyle: 'short' },
}

export interface Formatter {
  /** The language it writes in (BCP-47) */
  readonly lang: string
  /** A number as the language writes it; Intl.NumberFormat's options pass through */
  number(value: number, options?: Intl.NumberFormatOptions): string
  /**
   * An amount of money. With a currency the dollar-sign ones say their country (AR$, MX$, US$) unless `display` is
   * set (`narrowSymbol` writes a plain $); without one, a number with two decimals. `trimZeros` drops the decimals of
   * a whole amount
   */
  money(value: number, currency?: string, options?: { display?: Intl.NumberFormatOptions['currencyDisplay']; trimZeros?: boolean }): string
  /** A fraction as a percentage: 0.2 → "20 %" / "20%"; `digits` decimals (0) */
  percent(fraction: number, options?: { digits?: number }): string
  /** A short form for big numbers: 1250000 → "1.3M" / "1,3 M"; `display: 'long'` → "1.3 million" */
  compact(value: number, options?: { display?: 'short' | 'long' }): string
  /** A byte count in the largest unit that keeps it ≥ 1: "5.3 MB" */
  bytes(bytes: number): string
  /**
   * A value with its unit: any unit of the units helpers (`km`, `°C`, `m²`…, see `convertUnit`) or an Intl unit
   * name (`kilometer-per-hour`, `liter`)
   */
  unit(value: number, unit: string, options?: { display?: 'short' | 'long' | 'narrow'; digits?: number }): string
  /** A date or time: a preset (`medium`) or Intl.DateTimeFormat's options. An invalid date gives '' */
  date(value: DateInput, format?: DatePreset | Intl.DateTimeFormatOptions): string
  /** How long ago or from now, in the unit a person would use: "3 minutes ago", "tomorrow", "in 2 weeks" */
  relative(value: DateInput, options?: { now?: DateInput; numeric?: 'auto' | 'always'; style?: 'long' | 'short' | 'narrow' }): string
  /**
   * A duration in seconds: "1 hour, 30 minutes" (`long`), "1 hr, 30 min" (`short`, default), "1h 30m" (`narrow`) or
   * "1:30:00" (`digital`). Zero parts are left out
   */
  duration(seconds: number, options?: { style?: 'long' | 'short' | 'narrow' | 'digital' }): string
  /** A list: "a, b and c"; `type: 'or'` → "a, b or c"; `type: 'unit'` → "a, b, c" */
  list(items: readonly string[], options?: { type?: 'and' | 'or' | 'unit'; style?: 'long' | 'short' | 'narrow' }): string
  /**
   * The form of a word for a count, by the language's plural rules: `plural(n, { one: '# file', other: '# files' })`.
   * `#` is the count as the language writes it; `zero` (exactly 0) is used when given
   */
  plural(count: number, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }): string
}

const toDate = (v: DateInput) => (v instanceof Date ? v : new Date(v))

/** Formatters for one language, without Vue: for stores, workers, the server */
export function createFormatter(lang: string): Formatter {
  const number = (value: number, options: Intl.NumberFormatOptions = {}) => intlNumber(lang, options).format(value)
  return {
    lang,
    number,
    money: (value, currency, o = {}) => formatMoney(value, lang, { currency, currencyDisplay: o.display, trimZeros: o.trimZeros }),
    percent: (fraction, o = {}) => number(fraction, { style: 'percent', minimumFractionDigits: o.digits ?? 0, maximumFractionDigits: o.digits ?? 0 }),
    compact: (value, o = {}) => number(value, { notation: 'compact', compactDisplay: o.display ?? 'short', maximumFractionDigits: 1 }),
    bytes: (bytes) => formatBytes(bytes, lang),
    unit(value, unit, o = {}) {
      const digits = o.digits != null ? { maximumFractionDigits: o.digits, minimumFractionDigits: o.digits } : {}
      if (findUnit(unit)) return formatUnit(value, unit, { locale: lang, unitDisplay: o.display, ...digits })
      return number(value, { style: 'unit', unit, unitDisplay: o.display ?? 'short', ...(o.digits != null ? digits : { maximumFractionDigits: 2 }) })
    },
    date(value, format = 'medium') {
      const d = toDate(value)
      if (Number.isNaN(d.getTime())) return ''
      return intlDate(lang, typeof format === 'string' ? DATE_PRESETS[format] : format).format(d)
    },
    relative(value, o = {}) {
      const d = toDate(value).getTime()
      if (Number.isNaN(d)) return ''
      const { value: amount, unit } = relativeParts(d, o.now != null ? toDate(o.now).getTime() : Date.now())
      return intlRelative(lang, { numeric: o.numeric ?? 'auto', style: o.style ?? 'long' }).format(amount, unit)
    },
    duration(seconds, o = {}) {
      const style = o.style ?? 'short'
      const total = Math.round(Math.abs(seconds))
      const sign = seconds < 0 ? '-' : ''
      const parts = { days: Math.floor(total / 86400), hours: Math.floor(total / 3600) % 24, minutes: Math.floor(total / 60) % 60, seconds: total % 60 }
      if (style === 'digital') {
        const h = parts.days * 24 + parts.hours
        const two = (n: number) => String(n).padStart(2, '0')
        return `${sign}${h ? `${h}:${two(parts.minutes)}` : parts.minutes}:${two(parts.seconds)}`
      }
      const DurationFormat = (Intl as unknown as { DurationFormat?: new (lang: string, o: object) => { format(d: object): string } }).DurationFormat
      if (DurationFormat && total) {
        try { return sign + new DurationFormat(lang, { style }).format(parts) } catch { /* below */ }
      }
      const units = [['day', parts.days], ['hour', parts.hours], ['minute', parts.minutes], ['second', parts.seconds]] as const
      const shown = units.filter(([, n]) => n > 0).map(([u, n]) => number(n, { style: 'unit', unit: u, unitDisplay: style }))
      return sign + (shown.length ? intlList(lang, { type: 'unit', style }).format(shown) : number(0, { style: 'unit', unit: 'second', unitDisplay: style }))
    },
    list: (items, o = {}) => intlList(lang, { type: o.type === 'or' ? 'disjunction' : o.type === 'unit' ? 'unit' : 'conjunction', style: o.style ?? 'long' }).format(items),
    plural(count, forms) {
      const form = (count === 0 && forms.zero) || forms[intlPlural(lang).select(count)] || forms.other
      return form.replace(/#/g, number(count))
    },
  }
}

/**
 * Formatters in the app's language (the `lang` of the locale given to `createM3UI({ locale })`, English without one).
 * Templates that call them follow a change of language by themselves
 */
export function useFormat(): Formatter {
  const locale = useLocale()
  const current = () => createFormatter(locale.lang || 'en')
  return {
    get lang() { return locale.lang || 'en' },
    number: (...a) => current().number(...a),
    money: (...a) => current().money(...a),
    percent: (...a) => current().percent(...a),
    compact: (...a) => current().compact(...a),
    bytes: (...a) => current().bytes(...a),
    unit: (...a) => current().unit(...a),
    date: (...a) => current().date(...a),
    relative: (...a) => current().relative(...a),
    duration: (...a) => current().duration(...a),
    list: (...a) => current().list(...a),
    plural: (...a) => current().plural(...a),
  }
}
