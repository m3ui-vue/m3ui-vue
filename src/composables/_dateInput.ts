/*
 * Internal (not exported from index.ts): the typed date of the date pickers' input mode, Compose's DateInput /
 * DateRangeInput (DateInput.kt). The field holds digits only, at most as many as the pattern has (8); the locale's
 * delimiter is drawn between the parts as they're typed (DateOutputTransformation), and once every digit is in, the
 * date is checked in Compose's order (DateInputValidator): a real date in the pattern, inside the year range, allowed
 * by min/max and the selectable predicates, and for a range, not after its end / before its start.
 */
import { isSelectableIso } from './_useCalendarMonth'

export type DatePart = 'day' | 'month' | 'year'

export interface DateInputFormat {
  /** The parts in the locale's order */
  order: DatePart[]
  /** One character between the parts ('/', '.', '-') */
  delimiter: string
  /** What the field shows as its placeholder and in its pattern error: DD/MM/YYYY in the locale's order */
  pattern: string
  /** How many digits a whole date has (8) */
  length: number
}

const PART_LENGTH: Record<DatePart, number> = { day: 2, month: 2, year: 4 }
const PART_PATTERN: Record<DatePart, string> = { day: 'DD', month: 'MM', year: 'YYYY' }

/**
 * The locale's numeric date, from Intl: DD/MM/YYYY in Spain, MM/DD/YYYY in the US, YYYY.MM.DD in Korea… (Compose's
 * CalendarModel.getDateInputFormat: the short date pattern with a single-character delimiter)
 */
export function dateInputFormat(locale: string): DateInputFormat {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(2026, 5, 23))
  } catch {
    parts = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(2026, 5, 23))
  }
  const found = parts.map((p) => p.type).filter((t): t is DatePart => t === 'day' || t === 'month' || t === 'year')
  const order: DatePart[] = found.length === 3 ? found : ['day', 'month', 'year']
  const literal = parts.find((p) => p.type === 'literal')?.value ?? '/'
  // The first visible character: Korean's ". " is '.', Arabic's has a right-to-left mark before its '/'
  const delimiter = literal.match(/[^\s‎‏؜]/)?.[0] ?? '/'
  return { order, delimiter, pattern: order.map((p) => PART_PATTERN[p]).join(delimiter), length: 8 }
}

/** The digits a date is typed as (23 June 2026 → 23062026 in DD/MM/YYYY) */
export function isoToDigits(iso: string, fmt: DateInputFormat) {
  const [year, month, day] = iso.split('-')
  const parts: Record<DatePart, string | undefined> = { year, month, day }
  return fmt.order.map((p) => parts[p] ?? '').join('')
}

/**
 * The digits as shown, with the delimiter after each whole part (Compose inserts it as soon as the part before it is
 * complete: "23" → "23/", "2306" → "23/06/")
 */
export function formatDigits(digits: string, fmt: DateInputFormat) {
  let out = ''
  let at = 0
  fmt.order.forEach((part, i) => {
    const len = PART_LENGTH[part]
    out += digits.slice(at, at + len)
    at += len
    if (i < fmt.order.length - 1 && digits.length >= at) out += fmt.delimiter
  })
  return out
}

/** The date the digits name, or null when they don't name one (31/02/2026) or aren't all there */
export function digitsToIso(digits: string, fmt: DateInputFormat) {
  if (digits.length !== fmt.length || /\D/.test(digits)) return null
  const parts = {} as Record<DatePart, string>
  let at = 0
  for (const part of fmt.order) {
    parts[part] = digits.slice(at, at + PART_LENGTH[part])
    at += PART_LENGTH[part]
  }
  const y = Number(parts.year)
  const m = Number(parts.month)
  const d = Number(parts.day)
  if (m < 1 || m > 12 || d < 1) return null
  const date = new Date(y, m - 1, d)
  if (date.getMonth() !== m - 1 || date.getDate() !== d) return null
  return `${parts.year}-${parts.month}-${parts.day}`
}

export interface DateInputRules {
  yearRange?: [number, number]
  min?: string
  max?: string
  selectableDates?: (iso: string) => boolean
  selectableYears?: (year: number) => boolean
  /** Which field of a range this is; its other end is checked against it */
  role?: 'single' | 'start' | 'end'
  /** The range's start (checked by the end field) */
  start?: string | null
  /** The range's end (checked by the start field) */
  end?: string | null
}

export interface DateInputMessages {
  /** {pattern} */
  invalidPattern: string
  /** {start}, {end} */
  invalidYearRange: string
  /** {date} */
  notAllowed: string
  invalidRange: string
}

/**
 * Compose's DateInputValidator.validate for a whole input: '' when the date is fine, else the message to show.
 * `iso` is what digitsToIso made of the digits (null: not a date in the pattern).
 */
export function validateDateInput(
  iso: string | null,
  fmt: DateInputFormat,
  rules: DateInputRules,
  messages: DateInputMessages,
  locale: string,
) {
  if (!iso) return messages.invalidPattern.replace('{pattern}', fmt.pattern)
  const [from, to] = rules.yearRange ?? [1900, 2100]
  const year = Number(iso.slice(0, 4))
  if (year < from || year > to) {
    let nf: Intl.NumberFormat
    try { nf = new Intl.NumberFormat(locale, { useGrouping: false }) } catch { nf = new Intl.NumberFormat(undefined, { useGrouping: false }) }
    return messages.invalidYearRange.replace('{start}', nf.format(from)).replace('{end}', nf.format(to))
  }
  const outside = (!!rules.min && iso < rules.min) || (!!rules.max && iso > rules.max)
  if (outside || !isSelectableIso(iso, rules.selectableDates, rules.selectableYears)) {
    return messages.notAllowed.replace('{date}', formatHeadlineDate(iso, locale))
  }
  if ((rules.role === 'start' && rules.end && iso > rules.end) || (rules.role === 'end' && rules.start && iso < rules.start)) {
    return messages.invalidRange
  }
  return ''
}

/** A picked date as the pickers' headline shows it, Compose's selectedDateSkeleton yMMMd ("Mar 27, 2021") */
export function formatHeadlineDate(iso: string, locale: string) {
  const opts: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }
  const date = new Date(`${iso}T00:00:00`)
  try { return new Intl.DateTimeFormat(locale, opts).format(date) } catch { return new Intl.DateTimeFormat(undefined, opts).format(date) }
}
