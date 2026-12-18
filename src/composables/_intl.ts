/*
 * Internal: cached Intl formatters, shared by useFormat, the money helpers and MRelativeTime. Building an Intl
 * formatter is far slower than using one (a product grid formats hundreds of prices per render), so each language +
 * options pair is built once. A language Intl doesn't know falls back to English rather than throwing.
 */

type Ctor<T> = new (lang: string, options?: never) => T
const caches = new Map<unknown, Map<string, unknown>>()

function cached<T>(Kind: Ctor<T>, lang: string, options: object = {}): T {
  let cache = caches.get(Kind)
  if (!cache) caches.set(Kind, (cache = new Map()))
  const key = `${lang}|${JSON.stringify(options)}`
  let f = cache.get(key) as T | undefined
  if (!f) {
    try { f = new Kind(lang, options as never) } catch { f = new Kind('en', options as never) }
    if (cache.size > 200) cache.clear()
    cache.set(key, f)
  }
  return f
}

export const intlNumber = (lang: string, o: Intl.NumberFormatOptions = {}) => cached(Intl.NumberFormat as unknown as Ctor<Intl.NumberFormat>, lang, o)
export const intlDate = (lang: string, o: Intl.DateTimeFormatOptions = {}) => cached(Intl.DateTimeFormat as unknown as Ctor<Intl.DateTimeFormat>, lang, o)
export const intlRelative = (lang: string, o: Intl.RelativeTimeFormatOptions = {}) => cached(Intl.RelativeTimeFormat as unknown as Ctor<Intl.RelativeTimeFormat>, lang, o)
export const intlList = (lang: string, o: Intl.ListFormatOptions = {}) => cached(Intl.ListFormat as unknown as Ctor<Intl.ListFormat>, lang, o)
export const intlPlural = (lang: string, o: Intl.PluralRulesOptions = {}) => cached(Intl.PluralRules as unknown as Ctor<Intl.PluralRules>, lang, o)

/** Seconds → the largest unit that keeps the amount under its next step; with how often it's worth re-checking */
const DIVISIONS: { amount: number; unit: Intl.RelativeTimeFormatUnit; tick: number }[] = [
  { amount: 60, unit: 'seconds', tick: 1_000 },
  { amount: 60, unit: 'minutes', tick: 30_000 },
  { amount: 24, unit: 'hours', tick: 60_000 },
  { amount: 7, unit: 'days', tick: 3_600_000 },
  { amount: 4.34524, unit: 'weeks', tick: 3_600_000 },
  { amount: 12, unit: 'months', tick: 3_600_000 },
  { amount: Infinity, unit: 'years', tick: 0 },
]

/** How far `date` is from `now`, in the unit a person would say it in ("3 hours", not "10800 seconds") */
export function relativeParts(date: number, now: number): { value: number; unit: Intl.RelativeTimeFormatUnit; tick: number } {
  let duration = (date - now) / 1000
  for (const d of DIVISIONS) {
    if (Math.abs(duration) < d.amount) return { value: Math.round(duration), unit: d.unit, tick: d.tick }
    duration /= d.amount
  }
  return { value: 0, unit: 'seconds', tick: 1_000 }
}
