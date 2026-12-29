// Reading and writing lengths of time as people type them ("1h 30m", "90 min", "1:30", "1,5 h", "PT1H30M"), in the
// app's language. Pure functions: MDurationField is built on them, and they work on a server too.
import { intlList, intlNumber } from './_intl'

/** A unit a duration is measured in. A day is always 24 hours */
export type DurationUnit = 'ms' | 'seconds' | 'minutes' | 'hours' | 'days'

/** What two numbers with a colon mean: `'h:mm'` (1:30 is an hour and a half) or `'m:ss'` (a minute and a half) */
export type DurationColon = 'h:mm' | 'm:ss'

/** `narrow` 1h 30m, `short` 1 hr, 30 min, `long` 1 hour, 30 minutes, `digital` 1:30, `iso` PT1H30M */
export type DurationStyle = 'narrow' | 'short' | 'long' | 'digital' | 'iso'

export interface ParseDurationOptions {
  /** The unit of the number returned */
  unit?: DurationUnit
  /** What a number with no unit is ("90"). Defaults to `unit` */
  bareUnit?: DurationUnit
  /** How "1:30" reads. "1:30:00" is always hours, minutes and seconds */
  colon?: DurationColon
  /** Language whose unit names and number separators are understood, besides h / min / s and the English names */
  lang?: string
}

export interface FormatDurationOptions {
  /** The unit `value` is in */
  unit?: DurationUnit
  /** How it's written */
  style?: DurationStyle
  /** `digital`: the same choice as when parsing, so what's written reads back as the same value */
  colon?: DurationColon
  /** The largest unit used: with `'days'`, 36 hours is "1d 12h" */
  largest?: Exclude<DurationUnit, 'ms'>
  /** Language it's written in */
  lang?: string
}

/** @internal A piece of the text and the unit it counts (`start` / `end` index the original text) */
export interface DurationSegment { unit: DurationUnit | 'weeks'; start: number; end: number; numberEnd: number }

/** @internal */
export const UNIT_MS: Record<DurationUnit | 'weeks', number> = {
  ms: 1, seconds: 1000, minutes: 60_000, hours: 3_600_000, days: 86_400_000, weeks: 604_800_000,
}
const ORDER: DurationUnit[] = ['days', 'hours', 'minutes', 'seconds', 'ms']
const INTL: Record<DurationUnit | 'weeks', string> = {
  ms: 'millisecond', seconds: 'second', minutes: 'minute', hours: 'hour', days: 'day', weeks: 'week',
}

// Understood in every language: the international symbols, the English names and common informal ones
const COMMON: Record<DurationUnit | 'weeks', string[]> = {
  ms: ['ms', 'msec', 'msecs', 'millisecond', 'milliseconds'],
  seconds: ['s', 'sec', 'secs', 'seg', 'segs', 'second', 'seconds', '"'],
  minutes: ['m', 'min', 'mins', 'minute', 'minutes', "'"],
  hours: ['h', 'hr', 'hrs', 'hs', 'hour', 'hours'],
  days: ['d', 'day', 'days'],
  weeks: ['w', 'wk', 'wks', 'week', 'weeks'],
}

interface Words {
  /** Unit names, longest first */
  units: [name: string, unit: DurationUnit | 'weeks'][]
  /** Names that carry their own number: Arabic writes "two hours" as one word, with no digit */
  counted: [name: string, unit: DurationUnit | 'weeks', count: number][]
  /** "and" */
  joiners: string[]
  group: string
}

const BIDI = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/
// Arabic-Indic and Persian digits as ASCII ones; the Arabic decimal and grouping marks as . and ,
function plainChar(ch: string): string {
  const c = ch.charCodeAt(0)
  if (c >= 0x660 && c <= 0x669) return String(c - 0x660)
  if (c >= 0x6f0 && c <= 0x6f9) return String(c - 0x6f0)
  if (ch === '٫') return '.'
  if (ch === '٬') return ','
  if (/\s/.test(ch)) return ' '
  if (BIDI.test(ch)) return ''
  return ch.normalize('NFKC').toLowerCase()
}

/** The text in a plain form (ASCII digits, lower case, single spaces) and where each character came from */
function normalize(text: string): { s: string; at: number[] } {
  let s = ''
  const at: number[] = []
  for (let i = 0; i < text.length; i++) {
    for (const ch of plainChar(text[i]!)) {
      if (ch === ' ' && (s === '' || s.endsWith(' '))) continue
      s += ch
      at.push(i)
    }
  }
  if (s.endsWith(' ')) { s = s.slice(0, -1); at.pop() }
  return { s, at }
}
const plain = (t: string) => normalize(t).s

const cache = new Map<string, Words>()
function wordsOf(lang: string): Words {
  const known = cache.get(lang)
  if (known) return known
  const units = new Map<string, DurationUnit | 'weeks'>()
  const counted = new Map<string, [DurationUnit | 'weeks', number]>()
  const all = Object.keys(INTL) as (DurationUnit | 'weeks')[]
  // One sample per plural category any language has
  const samples = [1, 2, 3, 5, 11, 100, 1.5]
  for (const unit of all) {
    for (const unitDisplay of ['narrow', 'short', 'long'] as const) {
      for (const n of samples) {
        const parts = intlNumber(lang, { style: 'unit', unit: INTL[unit], unitDisplay }).formatToParts(n)
        const hasNumber = parts.some((p) => p.type === 'integer')
        const name = plain(parts.filter((p) => (p.type as string) === 'unit').map((p) => p.value).join('')).replace(/\.$/, '')
          || (hasNumber ? '' : plain(parts.map((p) => p.value).join('')))
        if (!name) continue
        if (!hasNumber) counted.set(name, [unit, n])
        if (!units.has(name)) units.set(name, unit)
      }
    }
  }
  // The language's own names win over the common ones
  for (const unit of all) for (const name of COMMON[unit]) if (!units.has(name)) units.set(name, unit)
  const joiners = new Set(['and'])
  for (const type of ['conjunction', 'unit'] as const) {
    for (const style of ['long', 'short', 'narrow'] as const) {
      for (const p of intlList(lang, { type, style }).formatToParts(['A', 'B', 'C'])) {
        const word = p.type === 'literal' ? plain(p.value).replace(/^[,،、\s]+/, '') : ''
        if (word) joiners.add(word)
      }
    }
  }
  const words: Words = {
    units: [...units].sort((a, b) => b[0].length - a[0].length),
    counted: [...counted].map(([name, [unit, n]]): [string, DurationUnit | 'weeks', number] => [name, unit, n]).sort((a, b) => b[0].length - a[0].length),
    joiners: [...joiners].sort((a, b) => b.length - a.length),
    group: plain(intlNumber(lang).formatToParts(1234567).find((p) => p.type === 'group')?.value ?? ','),
  }
  if (cache.size > 40) cache.clear()
  cache.set(lang, words)
  return words
}

/** "1.5", "1,5", "1,200" (a thousand in English, 1.2 in Spanish): NaN when it isn't one number */
function toNumber(raw: string, group: string): number {
  const seps = raw.match(/[.,]/g) ?? []
  if (!seps.length) return Number(raw)
  const last = seps[seps.length - 1]!
  const grouped = (sep: string, int: string) => new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(int)
  if (new Set(seps).size > 1) {
    const cut = raw.lastIndexOf(last)
    const int = raw.slice(0, cut)
    const sep = last === '.' ? ',' : '.'
    return grouped(sep, int) ? Number(`${int.split(sep).join('')}.${raw.slice(cut + 1)}`) : NaN
  }
  if (seps.length > 1 || (last === group && /^[1-9]\d{0,2}[.,]\d{3}$/.test(raw))) {
    return grouped(last, raw) ? Number(raw.split(last).join('')) : NaN
  }
  return Number(raw.replace(',', '.'))
}

const ISO = /^p(?=.)(?:(\d+(?:[.,]\d+)?)w)?(?:(\d+(?:[.,]\d+)?)d)?(?:t(?=.)(?:(\d+(?:[.,]\d+)?)h)?(?:(\d+(?:[.,]\d+)?)m)?(?:(\d+(?:[.,]\d+)?)s)?)?$/
const LETTER = /\p{L}/u
// Scripts written without spaces: a unit can be followed directly by more text there
const NO_SPACES = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/

/** @internal The text as milliseconds and the pieces it's made of; null when it isn't a duration */
export function readDuration(text: string, options: ParseDurationOptions = {}): { ms: number; segments: DurationSegment[] } | null {
  const bare = options.bareUnit ?? options.unit ?? 'minutes'
  const colon = options.colon ?? 'h:mm'
  const { s, at } = normalize(text)
  if (!s) return null
  let i = 0
  let sign = 1
  if (/^[-−+]/.test(s)) {
    if (s[0] !== '+') sign = -1
    i = s[1] === ' ' ? 2 : 1
  }
  const segments: DurationSegment[] = []
  const orig = (k: number) => (k < at.length ? at[k]! : text.length)
  // The end of a piece is just after its last character, not where the next one starts (spaces lie between)
  const add = (unit: DurationSegment['unit'], start: number, numberEnd: number, end: number) =>
    segments.push({ unit, start: orig(start), numberEnd: orig(numberEnd - 1) + 1, end: orig(end - 1) + 1 })
  // Whole milliseconds: 0.1 h is 360000, not 360000.00000000006
  const done = (ms: number) => (Number.isFinite(ms) ? { ms: ms ? sign * Math.round(ms) : 0, segments } : null)

  const iso = ISO.exec(s.slice(i))
  if (iso) {
    const units = ['weeks', 'days', 'hours', 'minutes', 'seconds'] as const
    let ms = 0
    let pos = i
    units.forEach((unit, k) => {
      const n = iso[k + 1]
      if (n === undefined) return
      const start = s.indexOf(n, pos)
      pos = start + n.length + 1
      add(unit, start, pos - 1, pos)
      ms += Number(n.replace(',', '.')) * UNIT_MS[unit]
    })
    return done(ms)
  }

  const { units, counted, joiners, group } = wordsOf(options.lang || 'en')
  /** The unit name at `p`: whole words only, except in scripts that don't separate them */
  function match<T extends [string, ...unknown[]]>(list: T[], p: number): T | undefined {
    return list.find(([name]) => {
      if (!s.startsWith(name, p)) return false
      const next = s[p + name.length]
      return !next || !LETTER.test(next) || NO_SPACES.test(name)
    })
  }

  const clock = /^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:[.,](\d+))?/.exec(s.slice(i))
  if (clock) {
    let rest = i + clock[0].length
    let kind: DurationColon = colon
    // "1:30 h", "1:30 min": the unit says which it is
    if (rest < s.length) {
      const p = s[rest] === ' ' ? rest + 1 : rest
      const u = match(units, p)
      if (!u || clock[3] !== undefined || (u[1] !== 'hours' && u[1] !== 'minutes')) return null
      kind = u[1] === 'hours' ? 'h:mm' : 'm:ss'
      rest = p + u[0].length
      if (s[rest] === '.') rest++
      if (rest < s.length) return null
    }
    const names: DurationUnit[] = clock[3] !== undefined ? ['hours', 'minutes', 'seconds'] : kind === 'h:mm' ? ['hours', 'minutes'] : ['minutes', 'seconds']
    // A fraction only makes sense on seconds: 1:30.5 as hours and minutes would be a typo
    if (clock[4] !== undefined && names[names.length - 1] !== 'seconds') return null
    let ms = 0
    let pos = i
    for (let k = 0; k < names.length; k++) {
      const digits = clock[k + 1]!
      if (k && Number(digits) > 59) return null
      const fraction = k === names.length - 1 && clock[4] !== undefined ? clock[4] : ''
      const end = pos + digits.length + (fraction ? fraction.length + 1 : 0)
      add(names[k]!, pos, end, end)
      ms += Number(fraction ? `${digits}.${fraction}` : digits) * UNIT_MS[names[k]!]
      pos = end + 1
    }
    return done(ms)
  }

  let ms = 0
  const seen = new Set<string>()
  while (i < s.length) {
    // Between two pieces: a comma, a plus, "and" in the language
    if (segments.length) {
      while (/[\s,;،、+&]/.test(s[i] ?? '')) i++
      const word = joiners.find((w) => {
        const next = s[i + w.length]
        // Arabic's "and" is written against the next word
        return s.startsWith(w, i) && !!next && (/[\s\d]/.test(next) || w === 'و' || NO_SPACES.test(w))
      })
      if (word) i += word.length
      if (s[i] === ' ') i++
    }
    const start = i
    const num = /^(?:\d[\d.,]*|[.,]\d+)/.exec(s.slice(i))?.[0].replace(/[.,]+$/, '')
    if (!num) {
      const c = match(counted, i)
      if (!c || seen.has(c[1])) return null
      i += c[0].length
      add(c[1], start, i, i)
      seen.add(c[1])
      ms += c[2] * UNIT_MS[c[1]]
      continue
    }
    const n = toNumber(num, group)
    if (Number.isNaN(n)) return null
    i += num.length
    const numberEnd = i
    const p = s[i] === ' ' ? i + 1 : i
    const u = match(units, p)
    let unit: DurationSegment['unit']
    if (u) {
      unit = u[1]
      i = p + u[0].length
      if (s[i] === '.') i++
    } else if (i < s.length) return null
    else if (!segments.length) unit = bare
    else {
      // "1h30", "5m30": the number left over counts the next unit down
      const before = ORDER.indexOf(segments[segments.length - 1]!.unit as DurationUnit)
      if (before < 0 || before > 2 || !/^\d{1,2}$/.test(num)) return null
      unit = ORDER[before + 1]!
    }
    if (seen.has(unit)) return null
    seen.add(unit)
    add(unit, start, numberEnd, i)
    ms += n * UNIT_MS[unit]
  }
  return segments.length ? done(ms) : null
}

/**
 * Reads a length of time: "1h 30m", "90 min", "1h30", "1.5h" (or "1,5h"), "1:30", ISO 8601 "PT1H30M", and the unit
 * names of `lang` ("2 horas y 15 minutos"). Returns it in `unit` (minutes by default), or null when it isn't one.
 * "1:30" is an hour and a half unless `colon` is `'m:ss'`; "1:30:00" is always h:mm:ss. ISO years and months are
 * refused: they have no fixed length
 */
export function parseDuration(text: string, options: ParseDurationOptions = {}): number | null {
  const read = readDuration(text, options)
  return read && read.ms / UNIT_MS[options.unit ?? 'minutes']
}

/** @internal `keep`: units written even when they're 0 (the one being stepped with the arrows) */
export function writeDuration(ms: number, options: FormatDurationOptions, keep?: DurationUnit): string {
  if (!Number.isFinite(ms)) return ''
  const { unit = 'minutes', style = 'narrow', colon = 'h:mm', largest = 'hours', lang = 'en' } = options
  let left = Math.round(Math.abs(ms))
  const sign = ms < 0 && left ? '-' : ''
  const parts: Partial<Record<DurationUnit, number>> = {}
  for (const u of ORDER.slice(style === 'digital' ? 1 : ORDER.indexOf(largest))) {
    parts[u] = Math.floor(left / UNIT_MS[u])
    left -= parts[u]! * UNIT_MS[u]
  }
  const secondsText = () => {
    const f = parts.ms ? `.${String(parts.ms).padStart(3, '0').replace(/0+$/, '')}` : ''
    return `${parts.seconds ?? 0}${f}`
  }
  if (style === 'iso') {
    const time = `${parts.hours ? `${parts.hours}H` : ''}${parts.minutes ? `${parts.minutes}M` : ''}${parts.seconds || parts.ms ? `${secondsText()}S` : ''}`
    const day = parts.days ? `${parts.days}D` : ''
    return day || time ? `${sign}P${day}${time ? `T${time}` : ''}` : 'PT0S'
  }
  if (style === 'digital') {
    const two = (t: string | number) => String(t).replace(/^(\d)(?!\d)/, '0$1')
    const { hours = 0, minutes = 0 } = parts
    const seconds = !!(parts.seconds || parts.ms)
    if (colon === 'h:mm' && !seconds) return `${sign}${hours}:${two(minutes)}`
    return colon === 'h:mm' || hours ? `${sign}${hours}:${two(minutes)}:${two(secondsText())}` : `${sign}${minutes}:${two(secondsText())}`
  }
  const shown = ORDER.filter((u) => parts[u] || (u === keep && parts[u] !== undefined))
  if (!shown.length) shown.push(unit)
  const text = shown.map((u) =>
    intlNumber(lang, { style: 'unit', unit: INTL[u], unitDisplay: style, useGrouping: false }).format(parts[u] ?? 0))
  // Intl's narrow lists add an "and" in some languages (German); a compact duration is just its parts in a row
  const joined = style === 'narrow' ? text.join(/^zh/.test(lang) ? '' : ' ') : intlList(lang, { type: 'unit', style }).format(text)
  return sign + joined.replace(/[\u00a0\u202f]/g, ' ')
}

/**
 * Writes a length of time given in `unit` (minutes by default): "1h 30m" (`narrow`), "1 hr, 30 min" (`short`),
 * "1 hour, 30 minutes" (`long`), "1:30" (`digital`) or "PT1H30M" (`iso`), in the language `lang`. Parts that are 0
 * are left out and nothing is rounded away (down to the millisecond), so `parseDuration` reads the same value back
 */
export function formatDuration(value: number, options: FormatDurationOptions = {}): string {
  return writeDuration(value * UNIT_MS[options.unit ?? 'minutes'], options)
}
