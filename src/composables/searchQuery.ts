/*
 * The query language behind MQueryField, usable on its own: `status:open author:ana -label:bug created:>2026-01-01
 * "exact words"`. `parseSearchQuery(text, fields)` reads it, `matchSearchQuery(item, query, fields)` tests one item,
 * `filterBySearchQuery(items, query, fields)` a list, `stringifySearchQuery(items)` writes it back and
 * `searchQueryToFilter(query, fields)` turns it into MFilterBuilder's model.
 *
 * The rules: everything typed has to match (a space is AND), commas inside a filter mean any of them
 * (`label:bug,docs`), a leading `-` excludes, quotes keep spaces together (`author:"Ana López"`), `field:*` is "has a
 * value". Numbers and dates take `>`, `>=`, `<`, `<=` and ranges (`10..20`, `..20`). Filters that can't be read (an
 * unknown field, a value that isn't one of the options, one still being typed) carry an `error` and match everything,
 * so a half-typed query never empties the list.
 */
import type { FilterField, FilterGroup, FilterRule, FilterOperator } from './filterBuilder'
import { createFilter, createGroup } from './filterBuilder'

/** What a field holds: decides its operators, how its values are checked and how they compare. */
export type SearchQueryFieldType = 'text' | 'enum' | 'number' | 'date' | 'boolean'

/** What goes between a field and its value: `:` alone, or `:` followed by one of the others (`..` joins two values). */
export type SearchQueryOperator = ':' | '=' | '>' | '>=' | '<' | '<=' | '..'

/** A value a field suggests. */
export interface SearchQueryOption {
  /** What's written in the query */
  value: string
  /** Its name in the list, when it isn't the value itself */
  label?: string
  /** A second line in the list */
  description?: string
  /** A Material Symbol */
  icon?: string
  /** A dot of this color: a theme role (`error`) or any CSS color */
  color?: string
}

/** A field that can be searched by: `key:value`. */
export interface SearchQueryField {
  /** What's typed before the colon. Also the item's property for `matchSearchQuery` (`address.city` reaches in) */
  key: string
  /** Its name in the list and the messages. Defaults to the key */
  label?: string
  /** A second line in the list */
  description?: string
  /** Other names it answers to (`from` for `author`) */
  aliases?: string[]
  /** A Material Symbol */
  icon?: string
  /** `text` by default (`enum` when it has `options`) */
  type?: SearchQueryFieldType
  /** The values to suggest. For an `enum`, also the only valid ones (unless there's a `loadOptions` too) */
  options?: (string | SearchQueryOption)[]
  /** Looks values up as they're typed (an API); `signal` aborts a replaced lookup */
  loadOptions?: (search: string, signal: AbortSignal) => Promise<(string | SearchQueryOption)[]>
  /** The operators it takes, instead of its type's own */
  operators?: SearchQueryOperator[]
  /** Several values separated by commas, any of which matches (default true) */
  multiple?: boolean
  /** Can be excluded with a leading `-` (default true) */
  negatable?: boolean
  /** An extra check of a value: false marks it as invalid */
  validate?: (value: string) => boolean
  /** Reads the value from an item, instead of `key` */
  accessor?: (item: never) => unknown
}

/**
 * What's wrong with a filter: an unknown field, an operator the field doesn't take, a value it can't have, no value
 * yet, several values or a `-` where the field takes none.
 */
export type SearchQueryError = 'field' | 'operator' | 'value' | 'empty' | 'multiple' | 'negation'

/** One value of a filter, with where it is in the text. */
export interface SearchQueryValue {
  /** As written, without its quotes */
  text: string
  /** By the field's type: a number, a boolean, else the text */
  value: string | number | boolean
  quoted: boolean
  valid: boolean
  start: number
  end: number
}

/** `field:value` in the query. */
export interface SearchQueryFilter {
  kind: 'filter'
  /** The field's key (an alias or another case already resolved); as typed when it's unknown */
  field: string
  operator: SearchQueryOperator
  /** Any of them matches. With `..`, the two ends (an empty one is open) */
  values: SearchQueryValue[]
  negated: boolean
  error?: SearchQueryError
  start: number
  end: number
  /** Where the field's name starts (after the `-`) */
  keyStart: number
  /** Where the values start, after the operator */
  valueStart: number
}

/** A free word, or a "quoted phrase". */
export interface SearchQueryTerm {
  kind: 'text'
  text: string
  quoted: boolean
  negated: boolean
  start: number
  end: number
}

/** A parsed query. */
export interface SearchQuery {
  /** Words and filters, in the order they were written */
  items: (SearchQueryFilter | SearchQueryTerm)[]
  /** Only the filters */
  filters: SearchQueryFilter[]
  /** Only the free words and phrases */
  terms: SearchQueryTerm[]
  /** No filter has an error */
  valid: boolean
}

/** What `stringifySearchQuery` takes: parsed items, or plain objects (`{ field: 'status', values: ['open'] }`). */
export type SearchQueryInput =
  | string
  | { text: string; quoted?: boolean; negated?: boolean }
  | { field: string; operator?: SearchQueryOperator; values: readonly (string | number | boolean | { text: string })[]; negated?: boolean }

/** The operators each type takes, `:` first. */
export const SEARCH_QUERY_OPERATORS: Record<SearchQueryFieldType, SearchQueryOperator[]> = {
  text: [':', '='],
  enum: [':'],
  number: [':', '>', '>=', '<', '<=', '..'],
  date: [':', '>', '>=', '<', '<=', '..'],
  boolean: [':'],
}

export const fieldType = (f: SearchQueryField): SearchQueryFieldType => f.type ?? (f.options || f.loadOptions ? 'enum' : 'text')
export const fieldOperators = (f: SearchQueryField) => f.operators ?? SEARCH_QUERY_OPERATORS[fieldType(f)]
export const fieldOptions = (f: SearchQueryField): SearchQueryOption[] => (f.options ?? []).map(toOption)
export const toOption = (o: string | SearchQueryOption): SearchQueryOption => (typeof o === 'string' ? { value: o } : o)

/** Case and accents don't matter when comparing */
export const foldText = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** The field a typed name means: its key or an alias, whatever the case. */
export function findQueryField(name: string, fields: readonly SearchQueryField[]): SearchQueryField | undefined {
  const n = name.toLowerCase()
  return fields.find((f) => f.key.toLowerCase() === n) ?? fields.find((f) => f.aliases?.some((a) => a.toLowerCase() === n))
}

// ── Dates ──────────────────────────────────────────────────────────────────────────────────────

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const iso = (d: Date) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/**
 * The days a date value covers, as `[first, last]` (`YYYY-MM-DD`): a day, a whole month (`2026-03`) or year (`2026`),
 * `today`, `yesterday`, `tomorrow`, or counted from today (`-7d`, `-2w`, `+1m`, `-1y`). Null when it isn't a date.
 */
export function queryDateRange(text: string, now: Date = new Date()): [string, string] | null {
  const s = text.trim().toLowerCase()
  const at = (days: number): [string, string] => {
    const d = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
    return [d, d]
  }
  if (s === 'today') return at(0)
  if (s === 'yesterday') return at(-1)
  if (s === 'tomorrow') return at(1)
  const rel = /^([+-])(\d{1,5})([dwmy])$/.exec(s)
  if (rel) {
    const n = Number(rel[2]) * (rel[1] === '-' ? -1 : 1)
    if (rel[3] === 'd') return at(n)
    if (rel[3] === 'w') return at(n * 7)
    const months = rel[3] === 'm' ? n : n * 12
    const first = new Date(now.getFullYear(), now.getMonth() + months, 1)
    // The 31st a month ago is that month's last day, not a day of the next one
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
    const d = iso(new Date(first.getFullYear(), first.getMonth(), Math.min(now.getDate(), last)))
    return [d, d]
  }
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(s)
  if (!m) return null
  if (!m[2]) return [`${m[1]}-01-01`, `${m[1]}-12-31`]
  const month = Number(m[2])
  if (month < 1 || month > 12) return null
  const days = new Date(Number(m[1]), month, 0).getDate()
  if (!m[3]) return [`${m[1]}-${m[2]}-01`, `${m[1]}-${m[2]}-${pad(days)}`]
  const day = Number(m[3])
  return day >= 1 && day <= days ? [s, s] : null
}

/** A value of an item as a day, or null */
function dayOf(v: unknown): string | null {
  if (v == null || v === '') return null
  // A date alone is that day anywhere; one with a time is the day it is here
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  const d = v instanceof Date ? v : new Date(v as string | number)
  return Number.isNaN(d.getTime()) ? null : iso(d)
}

const TRUE = ['true', 'yes']
const FALSE = ['false', 'no']
const isNumber = (s: string) => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)
/** `field:*`, the field has a value */
const isAny = (v: { text: string; quoted: boolean }) => v.text === '*' && !v.quoted

// ── Reading ────────────────────────────────────────────────────────────────────────────────────

const KEY = /[\p{L}_][\p{L}\p{N}_.-]*(?=:(?!\/\/))/uy
const OPERATOR = />=|<=|>|<|=/y

interface RawValue { text: string; quoted: boolean; start: number; end: number }

/** A quoted run from `i` (its opening quote): the text, and where it ends. An unclosed one runs to the end */
function readQuoted(s: string, i: number): { text: string; end: number } {
  let text = ''
  let j = i + 1
  for (; j < s.length && s[j] !== '"'; j++) {
    if (s[j] === '\\' && (s[j + 1] === '"' || s[j + 1] === '\\')) j++
    text += s[j]
  }
  return { text, end: Math.min(j + 1, s.length) }
}

function validValue(text: string, quoted: boolean, f: SearchQueryField): boolean {
  if (isAny({ text, quoted })) return true
  const type = fieldType(f)
  if (type === 'number' && !isNumber(text)) return false
  if (type === 'date' && !queryDateRange(text)) return false
  if (type === 'boolean' && ![...TRUE, ...FALSE].includes(text.toLowerCase())) return false
  if (type === 'enum' && f.options && !f.loadOptions && !fieldOptions(f).some((o) => o.value.toLowerCase() === text.toLowerCase())) return false
  return f.validate ? f.validate(text) : true
}

function typedValue(text: string, f: SearchQueryField | undefined): string | number | boolean {
  const type = f ? fieldType(f) : 'text'
  if (type === 'number' && isNumber(text)) return Number(text)
  if (type === 'boolean') {
    if (TRUE.includes(text.toLowerCase())) return true
    if (FALSE.includes(text.toLowerCase())) return false
  }
  return text
}

/**
 * Reads a query. With `fields`, names are resolved (aliases, any case), values typed, and what doesn't fit carries an
 * `error`; without them any `name:value` is a filter. Never throws: every text is a query.
 */
export function parseSearchQuery(text: string, fields?: readonly SearchQueryField[]): SearchQuery {
  const items: SearchQuery['items'] = []
  let i = 0
  while (i < text.length) {
    if (/\s/.test(text[i]!)) { i++; continue }
    const start = i
    const negated = text[i] === '-' && i + 1 < text.length && !/\s/.test(text[i + 1]!)
    if (negated) i++
    KEY.lastIndex = i
    const key = KEY.exec(text)?.[0]
    if (!key) {
      if (text[i] === '"') {
        const q = readQuoted(text, i)
        items.push({ kind: 'text', text: q.text, quoted: true, negated, start, end: q.end })
        i = q.end
      } else {
        let j = i
        while (j < text.length && !/\s/.test(text[j]!)) j++
        items.push({ kind: 'text', text: text.slice(i, j), quoted: false, negated, start, end: j })
        i = j
      }
      continue
    }
    const keyStart = i
    const field = fields && findQueryField(key, fields)
    i += key.length + 1
    OPERATOR.lastIndex = i
    let operator: SearchQueryOperator = (OPERATOR.exec(text)?.[0] as SearchQueryOperator | undefined) ?? ':'
    if (operator !== ':') i += operator.length
    const valueStart = i
    const raw: RawValue[] = []
    for (;;) {
      const at = i
      if (text[i] === '"') {
        const q = readQuoted(text, i)
        i = q.end
        raw.push({ text: q.text, quoted: true, start: at, end: i })
      } else {
        while (i < text.length && !/[\s,]/.test(text[i]!)) i++
        if (i > at) raw.push({ text: text.slice(at, i), quoted: false, start: at, end: i })
      }
      if (text[i] !== ',') break
      i++
    }

    // `10..20`: two ends, for the fields that compare (or, with no field to ask, what looks like numbers or dates)
    const only = raw[0]
    const dots = only && !only.quoted && raw.length === 1 && operator === ':' ? only.text.indexOf('..') : -1
    if (only && dots >= 0) {
      const ends = [only.text.slice(0, dots), only.text.slice(dots + 2)]
      const comparable = (s: string) => s === '' || isNumber(s) || !!queryDateRange(s)
      if (field ? fieldOperators(field).includes('..') : ends.every(comparable) && ends.some(Boolean)) {
        operator = '..'
        raw.splice(0, 1,
          { text: ends[0]!, quoted: false, start: only.start, end: only.start + dots },
          { text: ends[1]!, quoted: false, start: only.start + dots + 2, end: only.end })
      }
    }

    const values = raw.map<SearchQueryValue>((v) => ({
      ...v,
      value: typedValue(v.text, field),
      valid: !field || (operator === '..' && v.text === '') || validValue(v.text, v.quoted, field),
    }))
    const filter: SearchQueryFilter = {
      kind: 'filter', field: field?.key ?? key, operator, values, negated, start, end: i, keyStart, valueStart,
    }
    const error = fields && errorOf(filter, field)
    if (error) filter.error = error
    else if (!fields && !values.some((v) => v.text)) filter.error = 'empty'
    items.push(filter)
  }
  const filters = items.filter((x): x is SearchQueryFilter => x.kind === 'filter')
  return {
    items,
    filters,
    terms: items.filter((x): x is SearchQueryTerm => x.kind === 'text'),
    valid: filters.every((f) => !f.error),
  }
}

function errorOf(f: SearchQueryFilter, field: SearchQueryField | undefined): SearchQueryError | undefined {
  if (!field) return 'field'
  if (f.negated && field.negatable === false) return 'negation'
  if (!fieldOperators(field).includes(f.operator)) return 'operator'
  if (!f.values.some((v) => v.text)) return 'empty'
  if (f.values.some((v) => !v.valid)) return 'value'
  if (f.operator !== '..' && f.values.length > 1 && field.multiple === false) return 'multiple'
}

// ── Writing ────────────────────────────────────────────────────────────────────────────────────

/** A value as the query writes it: quoted when it has spaces, commas or quotes. */
export function quoteQueryValue(value: string, operator: SearchQueryOperator = ':'): string {
  const plain = value !== '' && !/[\s,"]/.test(value) && value !== '*' && !(operator === ':' && /^[<>=]/.test(value))
  return plain ? value : `"${value.replace(/["\\]/g, '\\$&')}"`
}

/** Writes a query from its items: parsed ones, or `{ field, values }`, `{ text }` and plain words. */
export function stringifySearchQuery(items: readonly SearchQueryInput[]): string {
  return items.map((item) => {
    if (typeof item === 'string') return stringifyTerm(item)
    const minus = item.negated ? '-' : ''
    if (!('field' in item)) return minus + stringifyTerm(item.text, item.quoted)
    const op = item.operator ?? ':'
    const values = item.values.map((v) => {
      if (typeof v !== 'object') return quoteQueryValue(String(v), op)
      // `*` typed bare means "any value": only a quoted one is an asterisk
      return v.text === '*' && !(v as { quoted?: boolean }).quoted ? '*' : op === '..' ? v.text : quoteQueryValue(v.text, op)
    })
    if (op === '..') return `${minus}${item.field}:${values[0] ?? ''}..${values[1] ?? ''}`
    return `${minus}${item.field}:${op === ':' ? '' : op}${values.join(',')}`
  }).join(' ')
}

function stringifyTerm(text: string, quoted = false): string {
  KEY.lastIndex = 0
  // Quoted too when it would read back as something else: an exclusion, a filter
  return quoted || text === '' || /[\s"]/.test(text) || text.startsWith('-') || KEY.test(text) ? `"${text.replace(/["\\]/g, '\\$&')}"` : text
}

// ── Matching ───────────────────────────────────────────────────────────────────────────────────

export interface MatchSearchQueryOptions<T = unknown> {
  /** Where the free words are looked for: properties, or a function giving the text. Every text property by default */
  text?: string[] | ((item: T) => string)
  /** The day `today` and `-7d` count from */
  now?: Date
}

function readPath(item: unknown, key: string): unknown {
  if (item == null || typeof item !== 'object') return undefined
  if (key in item) return (item as Record<string, unknown>)[key]
  return key.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), item)
}

const emptyValue = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)

function searchedText(item: unknown, where: MatchSearchQueryOptions<never>['text']): string {
  if (typeof where === 'function') return where(item as never)
  const values = where ? where.map((k) => readPath(item, k)) : item && typeof item === 'object' ? Object.values(item) : [item]
  // One per line, so a phrase can't match across two properties
  return values.flat().filter((v) => typeof v === 'string' || typeof v === 'number').join('\n')
}

function matchFilter(raw: unknown, f: SearchQueryFilter, field: SearchQueryField, now?: Date): boolean {
  const all = Array.isArray(raw) ? raw : [raw]
  const type = fieldType(field)
  const has = !emptyValue(raw)
  if (f.operator === '..' && (type === 'number' || type === 'date')) {
    const [a, b] = f.values
    if (type === 'number') return all.some((v) => !emptyValue(v) && (!a?.text || Number(v) >= Number(a.text)) && (!b?.text || Number(v) <= Number(b.text)))
    const from = a?.text ? queryDateRange(a.text, now)?.[0] : undefined
    const to = b?.text ? queryDateRange(b.text, now)?.[1] : undefined
    return all.some((v) => {
      const d = dayOf(v)
      return d !== null && (!from || d >= from) && (!to || d <= to)
    })
  }
  return f.values.some((want) => {
    if (!want.valid) return false
    if (isAny(want)) return has
    if (type === 'boolean') return all.some(Boolean) === want.value
    return all.some((v) => {
      if (emptyValue(v)) return false
      if (type === 'number') {
        const n = Number(v)
        const w = Number(want.text)
        switch (f.operator) {
          case '>': return n > w
          case '>=': return n >= w
          case '<': return n < w
          case '<=': return n <= w
          default: return n === w
        }
      }
      if (type === 'date') {
        const d = dayOf(v)
        const range = queryDateRange(want.text, now)
        if (d === null || !range) return false
        switch (f.operator) {
          // After March is from April on
          case '>': return d > range[1]
          case '>=': return d >= range[0]
          case '<': return d < range[0]
          case '<=': return d <= range[1]
          default: return d >= range[0] && d <= range[1]
        }
      }
      const s = foldText(String(v))
      const w = foldText(want.text)
      return type === 'enum' || f.operator === '=' ? s === w : s.includes(w)
    })
  })
}

/** Whether an item matches a query (its text, or parsed with the same fields). Filters with an `error` are left out. */
export function matchSearchQuery<T>(item: T, query: string | SearchQuery, fields: readonly SearchQueryField[], options: MatchSearchQueryOptions<T> = {}): boolean {
  const q = typeof query === 'string' ? parseSearchQuery(query, fields) : query
  for (const f of q.filters) {
    // Of `label:bug,nonsense` the valid part still counts
    if (f.error && !(f.error === 'value' && f.operator !== '..' && f.values.some((v) => v.valid))) continue
    const field = findQueryField(f.field, fields)
    if (!field) continue
    const raw = field.accessor ? field.accessor(item as never) : readPath(item, field.key)
    if (matchFilter(raw, f, field, options.now) === f.negated) return false
  }
  if (q.terms.length) {
    const text = foldText(searchedText(item, options.text as MatchSearchQueryOptions<never>['text']))
    for (const t of q.terms) if (t.text && text.includes(foldText(t.text)) === t.negated) return false
  }
  return true
}

/** The items that match a query. */
export function filterBySearchQuery<T>(items: readonly T[], query: string | SearchQuery, fields: readonly SearchQueryField[], options?: MatchSearchQueryOptions<T>): T[] {
  const q = typeof query === 'string' ? parseSearchQuery(query, fields) : query
  return q.items.length ? items.filter((item) => matchSearchQuery(item, q, fields, options)) : [...items]
}

// ── To MFilterBuilder ──────────────────────────────────────────────────────────────────────────

/** The same fields for an `MFilterBuilder` (or `filterRows`). */
export function searchQueryToFilterFields(fields: readonly SearchQueryField[]): FilterField[] {
  return fields.map((f) => {
    const type = fieldType(f)
    const out: FilterField = { key: f.key, label: f.label ?? f.key, type: type === 'enum' ? 'select' : type }
    if (type === 'enum') out.options = fieldOptions(f).map((o) => ({ label: o.label ?? o.value, value: o.value }))
    if (f.accessor) out.accessor = f.accessor as FilterField['accessor']
    return out
  })
}

/**
 * A query as `MFilterBuilder`'s model, to go on editing it as conditions. Filters with an error are left out, and so
 * are the free words unless `textField` says which field they search. Relative dates become the day they mean now. (MFilterBuilder's texts are accent-sensitive,
 * a query's aren't.)
 */
export function searchQueryToFilter(query: string | SearchQuery, fields: readonly SearchQueryField[], options: { textField?: string; now?: Date } = {}): FilterGroup {
  const q = typeof query === 'string' ? parseSearchQuery(query, fields) : query
  type Rule = Omit<FilterRule, 'id'>
  const root = createFilter()
  // Rules of which all (or, with `or`, any) have to match: alone in the root, or a group inside it
  const add = (rules: Rule[], or: boolean) => {
    const made = createFilter(rules).rules
    if (or && made.length > 1) root.rules.push({ ...createGroup('or'), rules: made })
    else root.rules.push(...made)
  }
  for (const item of q.items) {
    if (item.kind === 'text') {
      if (options.textField && item.text) add([{ field: options.textField, operator: item.negated ? 'notContains' : 'contains', value: item.text }], false)
      continue
    }
    const field = !item.error && findQueryField(item.field, fields)
    if (!field) continue
    const type = fieldType(field)
    const not = item.negated
    const key = field.key
    const rule = (operator: FilterOperator, value?: unknown): Rule => ({ field: key, operator, ...(value === undefined ? {} : { value }) })
    // A span of numbers or days; excluded, what's before or after it
    const span = (a: string | number | null, b: string | number | null): { rules: Rule[]; or: boolean } => {
      if (!not) return { rules: a !== null && a === b ? [rule('equals', a)] : [rule('between', [a, b])], or: false }
      return { rules: [...(a !== null ? [rule('lt', a)] : []), ...(b !== null ? [rule('gt', b)] : [])], or: true }
    }
    if (item.values.some(isAny)) add([rule(not ? 'isEmpty' : 'isNotEmpty')], false)
    else if (type === 'boolean') add([rule((item.values[0]!.value === true) !== not ? 'isTrue' : 'isFalse')], false)
    else if (type === 'enum') {
      // The options' own spelling: a select compares exactly
      const known = fieldOptions(field)
      add([rule(not ? 'notIn' : 'in', item.values.map((v) => known.find((o) => o.value.toLowerCase() === v.text.toLowerCase())?.value ?? v.text))], false)
    } else if (type === 'text') {
      const op: FilterOperator = item.operator === '=' ? (not ? 'notEquals' : 'equals') : not ? 'notContains' : 'contains'
      add(item.values.map((v) => rule(op, v.text)), !not)
    } else {
      const ends = (text: string): [string | number, string | number] => (type === 'number' ? [Number(text), Number(text)] : queryDateRange(text, options.now)!)
      if (item.operator === '..') {
        const [a, b] = item.values
        const s = span(a?.text ? ends(a.text)[0] : null, b?.text ? ends(b.text)[1] : null)
        add(s.rules, s.or)
      } else if (item.operator === ':' || item.operator === '=') {
        if (type === 'number' && not) add(item.values.map((v) => rule('notEquals', Number(v.text))), false)
        else if (not) for (const v of item.values) add(span(...ends(v.text)).rules, true)
        else add(item.values.flatMap((v) => span(...ends(v.text)).rules), true)
      } else {
        // Excluding "more than 5" is "5 at most"
        const flip = { '>': '<=', '>=': '<', '<': '>=', '<=': '>' } as const
        const op = not ? flip[item.operator] : item.operator
        const rules = item.values.map((v) => {
          const [first, last] = ends(v.text)
          if (op === '>') return rule('gt', last)
          if (op === '<') return rule('lt', first)
          return type === 'number' ? rule(op === '>=' ? 'gte' : 'lte', first) : rule('between', op === '>=' ? [first, null] : [null, last])
        })
        add(rules, !not)
      }
    }
  }
  return root
}

// ── What to suggest at the caret (MQueryField) ─────────────────────────────────────────────────

/** Where the caret is in the query, and what of the text a pick replaces. */
export type SearchQueryContext =
  /** A free word: a field name being typed, or just text */
  | { part: 'field'; start: number; end: number; typed: string; negated: boolean }
  /** After the colon of a known field: a value (`typed` up to the caret), or the operator when nothing's typed yet */
  | { part: 'value'; start: number; end: number; typed: string; field: SearchQueryField; operator: SearchQueryOperator; filter: SearchQueryFilter }

/** What can be completed at `caret`; null inside a quoted phrase, an unknown field or a finished word. */
export function queryContextAt(text: string, caret: number, fields: readonly SearchQueryField[], query = parseSearchQuery(text, fields)): SearchQueryContext | null {
  const item = query.items.find((x) => caret >= x.start && caret <= x.end)
  if (!item) return { part: 'field', start: caret, end: caret, typed: '', negated: false }
  if (item.kind === 'text') {
    if (item.quoted) return null
    const start = item.start + (item.negated ? 1 : 0)
    if (caret < start) return null
    // A lone "-" is an exclusion about to be written
    if (!item.negated && item.text === '-') return { part: 'field', start: item.end, end: item.end, typed: '', negated: true }
    return { part: 'field', start, end: item.end, typed: text.slice(start, caret), negated: item.negated }
  }
  const colon = text.indexOf(':', item.keyStart)
  if (caret <= colon) {
    if (caret < item.keyStart) return null
    return { part: 'field', start: item.keyStart, end: colon + 1, typed: text.slice(item.keyStart, caret), negated: item.negated }
  }
  const field = findQueryField(item.field, fields)
  if (!field || caret < item.valueStart) return null
  const at = item.values.find((v) => caret >= v.start && caret <= v.end)
  if (!at) return { part: 'value', start: caret, end: caret, typed: '', field, operator: item.operator, filter: item }
  // Past the closing quote the value is done
  const closed = at.quoted && at.end - at.start > 1 && text[at.end - 1] === '"'
  if (closed && caret === at.end) return null
  return {
    part: 'value', start: at.start, end: at.end, field, operator: item.operator, filter: item,
    typed: text.slice(at.start + (at.quoted ? 1 : 0), Math.max(caret, at.start + (at.quoted ? 1 : 0))),
  }
}
