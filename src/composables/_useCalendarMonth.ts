import { computed, type Ref } from 'vue'

/*
 * Internal (not exported from index.ts): the month grid MDatePicker, MDatePickerModal, MDateRangePicker and
 * MDateRangePickerModal each built by hand, line for line the same. Six weeks starting on the locale's first day, the days of the
 * months around it included, as ISO dates (YYYY-MM-DD) with whether min/max or the
 * selectableDates / selectableYears predicates leave them out.
 */

export interface CalendarDay {
  /** Day of the month */
  date: number
  /** In the month shown (not the neighbors' days filling its first and last week) */
  current: boolean
  iso: string
  disabled: boolean
}

/** YYYY-MM-DD for a year, a 0-based month and a day; months and days past their range roll over, as Date does */
export function isoDate(y: number, m: number, d: number) {
  const dt = new Date(y, m, d)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/** A day passes the consumer's predicates (Compose's SelectableDates: a year left out leaves out all its days) */
export function isSelectableIso(
  iso: string,
  selectableDates?: (iso: string) => boolean,
  selectableYears?: (year: number) => boolean,
) {
  if (selectableYears && !selectableYears(Number(iso.slice(0, 4)))) return false
  return !selectableDates || selectableDates(iso)
}

// CLDR weekData firstDay by region, for engines without Intl.Locale weekInfo (Firefox): the Sunday and Saturday
// regions, Friday for MV, Monday everywhere else (CLDR's 001 default)
const SUNDAY_FIRST = new Set('AG AS BD BR BS BT BW BZ CA CN CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'.split(' '))
const SATURDAY_FIRST = new Set('AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' '))

/**
 * The locale's first day of the week, as Date.getDay() (0 = Sunday): Compose's CalendarModel.firstDayOfWeek
 * (WeekFields.of(locale)). Intl.Locale's weekInfo / getWeekInfo() where the engine has it, else CLDR's table by the
 * locale's (likely) region
 */
export function firstDayOfWeek(locale: string): number {
  try {
    const loc = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }
    const info = loc.getWeekInfo?.() ?? loc.weekInfo
    if (info?.firstDay) return info.firstDay % 7
    const region = loc.maximize().region
    if (region === 'MV') return 5
    if (region && SATURDAY_FIRST.has(region)) return 6
    if (region && SUNDAY_FIRST.has(region)) return 0
  } catch { /* not a locale */ }
  return 1
}

export function useCalendarMonth(
  viewDate: Ref<Date>,
  opts: {
    locale: () => string
    min: () => string | undefined
    max: () => string | undefined
    /** First and last year the year grid offers (DatePickerDefaults.YearRange: 1900–2100); min/max disable years in it */
    yearRange?: () => [number, number] | undefined
    /** Compose's SelectableDates.isSelectableDate: false disables the day (on top of min/max) */
    selectableDates?: () => ((iso: string) => boolean) | undefined
    /** Compose's SelectableDates.isSelectableYear: false disables the year in the grid and every day in it */
    selectableYears?: () => ((year: number) => boolean) | undefined
  },
) {
  // The week starts on the locale's first day (Compose's CalendarModel.firstDayOfWeek)
  const firstDay = computed(() => firstDayOfWeek(opts.locale()))
  // Compose's WeekDays: the narrow name shown, the full one read (7 Jan 2024 was a Sunday)
  const weekdayFormat = (style: 'narrow' | 'long') => {
    const f = new Intl.DateTimeFormat(opts.locale(), { weekday: style })
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 7 + ((i + firstDay.value) % 7))))
  }
  const weekdays = computed(() => weekdayFormat('narrow'))
  const weekdayNames = computed(() => weekdayFormat('long'))

  const monthLabel = computed(() =>
    new Intl.DateTimeFormat(opts.locale(), { month: 'long', year: 'numeric' }).format(viewDate.value),
  )

  function isOutOfRange(iso: string) {
    const min = opts.min()
    const max = opts.max()
    return (!!min && iso < min) || (!!max && iso > max)
  }

  /** Whether a day can't be picked: outside min/max, or left out by selectableDates / selectableYears */
  function isUnselectable(iso: string) {
    return isOutOfRange(iso) || !isSelectableIso(iso, opts.selectableDates?.(), opts.selectableYears?.())
  }

  const days = computed(() => {
    const y = viewDate.value.getFullYear()
    const m = viewDate.value.getMonth()
    const startDay = (new Date(y, m, 1).getDay() - firstDay.value + 7) % 7
    const daysInMonth = new Date(y, m + 1, 0).getDate()
    const out: CalendarDay[] = []
    const day = (yy: number, mm: number, d: number, current: boolean) => {
      const iso = isoDate(yy, mm, d)
      out.push({ date: d, current, iso, disabled: isUnselectable(iso) })
    }
    const prevDays = new Date(y, m, 0).getDate()
    for (let i = startDay - 1; i >= 0; i--) day(y, m - 1, prevDays - i, false)
    for (let d = 1; d <= daysInMonth; d++) day(y, m, d, true)
    for (let d = 1; out.length < 42; d++) day(y, m + 1, d, false)
    return out
  })

  const isToday = (iso: string) => {
    const now = new Date()
    return iso === isoDate(now.getFullYear(), now.getMonth(), now.getDate())
  }

  // Through the 1st: setMonth(month ± 1) on the 31st rolled over (31 March + 1 month = 1 May, skipping April)
  function shiftMonth(by: number) {
    viewDate.value = new Date(viewDate.value.getFullYear(), viewDate.value.getMonth() + by, 1)
  }
  const prevMonth = () => shiftMonth(-1)
  const nextMonth = () => shiftMonth(1)

  // The year grid (Compose's YearPicker): every year of yearRange, the ones min/max leave no day in disabled
  // (Compose's selectableDates.isSelectableYear)
  const years = computed(() => {
    const [from, to] = opts.yearRange?.() ?? [1900, 2100]
    const min = opts.min()
    const max = opts.max()
    const minYear = min ? Number(min.slice(0, 4)) : -Infinity
    const maxYear = max ? Number(max.slice(0, 4)) : Infinity
    const selectableYear = opts.selectableYears?.()
    const out: { year: number; disabled: boolean }[] = []
    for (let year = from; year <= to; year++) {
      out.push({ year, disabled: year < minYear || year > maxYear || (!!selectableYear && !selectableYear(year)) })
    }
    return out
  })

  // Shows a year keeping the month on view, as Compose's year grid does; brought inside min/max when that month
  // falls outside them (min 15 June 2020 and March on view: June 2020)
  function showYear(year: number) {
    let month = viewDate.value.getMonth()
    const min = opts.min()
    const max = opts.max()
    if (min && isoDate(year, month + 1, 0) < min && Number(min.slice(0, 4)) === year) month = Number(min.slice(5, 7)) - 1
    if (max && isoDate(year, month, 1) > max && Number(max.slice(0, 4)) === year) month = Number(max.slice(5, 7)) - 1
    viewDate.value = new Date(year, month, 1)
  }

  // The month grid (`monthPicker`, not in M3): the twelve months of the year on view, the ones min/max leave no day
  // in, or the whole year when selectableYears leaves it out, disabled. Short names shown, the full ones read
  const months = computed(() => {
    const y = viewDate.value.getFullYear()
    const min = opts.min()
    const max = opts.max()
    const selectableYear = opts.selectableYears?.()
    const yearOut = !!selectableYear && !selectableYear(y)
    const short = new Intl.DateTimeFormat(opts.locale(), { month: 'short' })
    const long = new Intl.DateTimeFormat(opts.locale(), { month: 'long' })
    return Array.from({ length: 12 }, (_, m) => {
      const first = new Date(y, m, 1)
      return {
        month: m,
        label: short.format(first).replace(/\.$/, ''),
        name: long.format(first),
        disabled: yearOut || (!!min && isoDate(y, m + 1, 0) < min) || (!!max && isoDate(y, m, 1) > max),
      }
    })
  })

  /** Shows a month (0-based) of the year on view */
  function showMonth(month: number) {
    viewDate.value = new Date(viewDate.value.getFullYear(), month, 1)
  }

  // The header's two buttons with `monthPicker`: the month's name and the year apart
  const monthName = computed(() => new Intl.DateTimeFormat(opts.locale(), { month: 'long' }).format(viewDate.value))
  const yearName = computed(() => new Intl.DateTimeFormat(opts.locale(), { year: 'numeric' }).format(viewDate.value))

  return { weekdays, weekdayNames, firstDay, monthLabel, days, isOutOfRange, isUnselectable, isToday, prevMonth, nextMonth, years, showYear, months, showMonth, monthName, yearName }
}
