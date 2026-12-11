// Internal: MPropertyGrid's pure logic (paths, immutable updates, schema inference, the tree of rows it renders) and
// the context its rows share. Plain functions, so they're testable without mounting.
import type { InjectionKey, Ref } from 'vue'
import type { PropertyField, PropertyOption, PropertyType } from '../components/MPropertyGrid.vue'

type Obj = Record<string, unknown>

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A dot path's segments (`'a.b.0'` → `['a', 'b', '0']`) */
export const splitPath = (path: string) => (path === '' ? [] : path.split('.'))

export const joinPath = (base: string, key: string) => (base ? `${base}.${key}` : key)

/** The value at a dot path, or undefined when any step is missing */
export function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj
  for (const seg of splitPath(path)) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = (cur as Obj)[seg]
  }
  return cur
}

/**
 * A copy of `obj` with `value` at the dot path: every object and array along the way is copied, everything else is
 * shared, and `obj` itself is never changed. Missing steps are created (an array when the next segment is a number)
 */
export function setPath<T>(obj: T, path: string, value: unknown): T {
  const segs = splitPath(path)
  if (!segs.length) return value as T
  const step = (cur: unknown, i: number): unknown => {
    const seg = segs[i]!
    const last = i === segs.length - 1
    const nextIsIndex = !last && /^\d+$/.test(segs[i + 1] ?? '')
    if (Array.isArray(cur)) {
      const copy = cur.slice()
      const idx = Number(seg)
      copy[idx] = last ? value : step(copy[idx] ?? (nextIsIndex ? [] : {}), i + 1)
      return copy
    }
    const base: Obj = isObject(cur) ? { ...cur } : {}
    base[seg] = last ? value : step(base[seg] ?? (nextIsIndex ? [] : {}), i + 1)
    return base
  }
  return step(obj, 0) as T
}

/** Structural equality for plain data (what a property holds) */
export function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  const ka = Object.keys(a as Obj)
  const kb = Object.keys(b as Obj)
  if (ka.length !== kb.length) return false
  return ka.every((k) => valuesEqual((a as Obj)[k], (b as Obj)[k]))
}

/** `fontSize` / `font_size` / `font-size` → `Font size` */
export function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return words ? words[0]!.toUpperCase() + words.slice(1) : key
}

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const VECTORS = [['x', 'y', 'z'], ['x', 'y'], ['w', 'h'], ['width', 'height']]

/** The components of an object that reads as a vector (`{ x, y }`, `{ x, y, z }`, `{ w, h }`, `{ width, height }`) */
export function vectorKeys(v: unknown): string[] | undefined {
  if (!isObject(v)) return undefined
  const keys = Object.keys(v)
  if (!keys.length || !keys.every((k) => typeof v[k] === 'number')) return undefined
  return VECTORS.find((set) => set.length === keys.length && set.every((k) => k in v))
}

/** The editor a value gets when the schema doesn't say */
export function inferType(v: unknown): PropertyType {
  if (typeof v === 'boolean') return 'boolean'
  if (typeof v === 'number') return 'number'
  if (typeof v === 'string') return HEX.test(v) ? 'color' : ISO_DATE.test(v) ? 'date' : 'text'
  if (Array.isArray(v)) return 'array'
  if (vectorKeys(v)) return 'vector'
  if (isObject(v)) return 'object'
  return 'readonly'
}

/** A field for a value of the object, as `inferSchema` makes it */
export function inferField(key: string, value: unknown): PropertyField {
  const type = inferType(value)
  const field: PropertyField = { key, label: humanize(key), type }
  if (type === 'vector') field.components = vectorKeys(value)
  if (type === 'object') field.fields = inferSchema(value)
  if (type === 'array') {
    const first = (value as unknown[]).find((v) => v != null)
    if (isObject(first) && !vectorKeys(first)) field.fields = inferSchema(first)
    else if (first !== undefined) {
      const item = inferField('', first)
      field.item = { type: item.type, components: item.components }
    }
  }
  return field
}

/** A schema read off a plain object: text, number, boolean, color (`#rrggbb`), date (`YYYY-MM-DD`), vectors, nested objects and arrays */
export function inferSchema(obj: unknown): PropertyField[] {
  if (!isObject(obj)) return []
  return Object.keys(obj).map((k) => inferField(k, obj[k]))
}

/** A boolean-or-function schema flag, for the model */
export const flag = (v: boolean | ((model: Obj) => boolean) | undefined, model: Obj) =>
  typeof v === 'function' ? !!v(model) : !!v

/** A field's options as `{ label, value }` */
export const propertyOptions = (o: PropertyField['options']): PropertyOption[] =>
  (o ?? []).map((x) => (typeof x === 'object' ? x : { label: String(x), value: x }))

/** One row (or section) MPropertyGrid renders, with its absolute path */
export type PropertyNode =
  | { kind: 'field'; id: string; path: string; field: PropertyField; type: PropertyType; label: string; index?: number; arrayPath?: string; arrayLength?: number }
  | { kind: 'object'; id: string; path: string; field: PropertyField; label: string; children: PropertyNode[]; index?: number; arrayPath?: string; arrayLength?: number }
  | { kind: 'array'; id: string; path: string; field: PropertyField; label: string; items: PropertyNode[] }
  | { kind: 'group'; id: string; name: string; children: PropertyNode[] }

const matches = (q: string, ...texts: (string | undefined)[]) => texts.some((t) => t?.toLowerCase().includes(q))

/** Per-path field overrides (`meta`), and the paths whose value differs across the edited objects */
export interface BuildOptions {
  /** By full dot path; array indexes may be written `*` (`stops.*.color`) */
  meta?: Record<string, Partial<PropertyField>>
  /** A path whose value isn't the same in every edited object */
  isMixed?: (path: string) => boolean
}

/** A field with its `meta` override for a path (exact path first, then with indexes as `*`) */
export function withMeta(f: PropertyField, path: string, meta?: BuildOptions['meta']): PropertyField {
  if (!meta) return f
  const m = meta[path] ?? meta[splitPath(path).map((s) => (/^\d+$/.test(s) ? '*' : s)).join('.')]
  return m ? { ...f, ...m, key: f.key } : f
}

/**
 * The rows for `fields` under `base` (the model's root for ''), skipping hidden fields, and, with a `query`, the
 * ones whose label or key doesn't contain it (a section whose own label matches keeps all it holds)
 */
export function buildNodes(fields: PropertyField[], model: Obj, base = '', query = '', root = true, opts: BuildOptions = {}): PropertyNode[] {
  const q = query.trim().toLowerCase()
  const out: PropertyNode[] = []
  const groups = new Map<string, Extract<PropertyNode, { kind: 'group' }>>()
  for (const f of fields) {
    if (flag(f.hidden, model)) continue
    // A group whose name matches the search shows all its fields
    const groupMatch = root && !!f.group && !!q && matches(q, f.group)
    const node = buildNode(f, model, joinPath(base, f.key), groupMatch ? '' : q, undefined, opts)
    if (!node) continue
    if (root && f.group) {
      let g = groups.get(f.group)
      if (!g) {
        g = { kind: 'group', id: `group:${f.group}`, name: f.group, children: [] }
        groups.set(f.group, g)
        out.push(g)
      }
      g.children.push(node)
    } else out.push(node)
  }
  return out
}

/** The row (or section) of one field at its absolute path */
export function buildNode(field: PropertyField, model: Obj, path: string, q: string, extra?: { index: number; arrayPath: string; arrayLength: number }, opts: BuildOptions = {}): PropertyNode | null {
  const f = withMeta(field, path, opts.meta)
  const value = getPath(model, path)
  let type = f.type ?? inferType(value)
  const label = f.label ?? humanize(f.key)
  const selfMatch = !q || matches(q, label, f.key, path)
  // An array that differs across the edited objects can't be shown item by item: one mixed row
  if (type === 'array' && opts.isMixed?.(path)) type = 'readonly'
  if (type === 'object') {
    const children = buildNodes(f.fields ?? inferSchema(value), model, path, selfMatch ? '' : q, false, opts)
    if (!selfMatch && !children.length) return null
    return { kind: 'object', id: `object:${path}`, path, field: f, label, children, ...extra }
  }
  if (type === 'array') {
    const list = Array.isArray(value) ? value : []
    const items: PropertyNode[] = []
    list.forEach((item, i) => {
      const itemPath = joinPath(path, String(i))
      const pos = { index: i, arrayPath: path, arrayLength: list.length }
      const itemField: PropertyField = f.fields || (isObject(item) && !vectorKeys(item) && !f.item?.type)
        ? { key: String(i), label: `${i + 1}`, type: 'object', fields: f.fields }
        : { ...(f.item ?? {}), key: String(i), label: `${i + 1}` }
      const node = buildNode(itemField, model, itemPath, selfMatch ? '' : q, pos, opts)
      if (node) items.push(node)
    })
    if (!selfMatch && !items.length) return null
    return { kind: 'array', id: `array:${path}`, path, field: f, label, items }
  }
  if (!selfMatch) return null
  return { kind: 'field', id: `field:${path}`, path, field: f, type, label, ...extra }
}

/** The field at a dot path of the schema (or inferred from the model), with the labels of each step down to it */
export function fieldAt(fields: PropertyField[], model: Obj, path: string, meta?: BuildOptions['meta']): { field: PropertyField; trail: { path: string; label: string }[] } | null {
  const segs = splitPath(path)
  let list: PropertyField[] = fields
  let field: PropertyField | null = null
  let cur = ''
  const trail: { path: string; label: string }[] = []
  let i = 0
  while (i < segs.length) {
    const value = field ? getPath(model, cur) : model
    const type = field ? (field.type ?? inferType(value)) : 'object'
    if (type === 'array') {
      const idx = segs[i]!
      if (!/^\d+$/.test(idx) || !Array.isArray(value) || Number(idx) >= value.length) return null
      const item = value[Number(idx)]
      field = field!.fields || (isObject(item) && !vectorKeys(item) && !field!.item?.type)
        ? { key: idx, label: `${Number(idx) + 1}`, type: 'object', fields: field!.fields }
        : { ...(field!.item ?? {}), key: idx, label: `${Number(idx) + 1}` }
      i++
    } else if (type === 'object') {
      if (field) list = field.fields ?? inferSchema(value)
      // A schema key can itself be a dot path (`style.fill`): the longest one that matches
      let hit: PropertyField | undefined
      let n = 0
      for (let k = segs.length - i; k > 0 && !hit; k--) {
        const key = segs.slice(i, i + k).join('.')
        hit = list.find((x) => x.key === key)
        if (hit) n = k
      }
      if (!hit) return null
      field = hit
      i += n
    } else return null
    cur = segs.slice(0, i).join('.')
    field = withMeta(field, cur, meta)
    trail.push({ path: cur, label: field.label ?? humanize(field.key) })
  }
  return field ? { field, trail } : null
}

/**
 * The model several objects share: a value that's the same in all of them, nested plain objects merged key by key,
 * and `undefined` where they differ (those paths go in `mixed`)
 */
export function mergeObjects(objects: Obj[], mixed: Set<string> = new Set(), base = ''): Obj {
  const out: Obj = {}
  const keys: string[] = []
  for (const o of objects) for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k)
  for (const k of keys) {
    const path = joinPath(base, k)
    const values = objects.map((o) => o[k])
    if (values.every((v) => valuesEqual(v, values[0]))) out[k] = values[0]
    else if (values.every((v) => isObject(v))) out[k] = mergeObjects(values as Obj[], mixed, path)
    else {
      out[k] = undefined
      mixed.add(path)
    }
  }
  return out
}

/** One object shaped like all of them, to infer a schema from: per key, the first value set (plain objects merged) */
export function sampleObjects(objects: Obj[]): Obj {
  const out: Obj = {}
  const keys: string[] = []
  for (const o of objects) for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k)
  for (const k of keys) {
    const set = objects.map((o) => o[k]).filter((v) => v !== undefined && v !== null)
    out[k] = set.length > 1 && set.every((v) => isObject(v)) ? sampleObjects(set as Obj[]) : set[0] ?? objects.find((o) => k in o)![k]
  }
  return out
}

/** The leaf changes from `before` to `after` as [path, value] pairs: plain objects are compared key by key */
export function diffPaths(before: unknown, after: unknown, base = ''): [string, unknown][] {
  if (isObject(before) && isObject(after)) {
    const out: [string, unknown][] = []
    for (const k of Object.keys(after)) out.push(...diffPaths(before[k], after[k], joinPath(base, k)))
    return out
  }
  return valuesEqual(before, after) ? [] : [[base, after]]
}

/** What a new row of an array field starts as */
export function newArrayItem(f: PropertyField, list: unknown[]): unknown {
  if (f.newItem !== undefined) return typeof f.newItem === 'function' ? (f.newItem as () => unknown)() : structuredCloneSafe(f.newItem)
  const sample = list[list.length - 1]
  if (f.fields) return Object.fromEntries(f.fields.map((c) => [c.key, emptyFor(c.type, getPath(sample, c.key))]))
  const type = f.item?.type ?? inferType(sample)
  return emptyFor(type, sample)
}

function emptyFor(type: PropertyType | undefined, sample: unknown): unknown {
  switch (type) {
    case 'number': case 'slider': return 0
    case 'boolean': return false
    case 'color': return '#000000'
    case 'date': return null
    case 'vector': return isObject(sample) ? Object.fromEntries(Object.keys(sample).map((k) => [k, 0])) : Array.isArray(sample) ? sample.map(() => 0) : { x: 0, y: 0 }
    case 'object': return isObject(sample) ? Object.fromEntries(Object.keys(sample).map((k) => [k, emptyFor(inferType(sample[k]), sample[k])])) : {}
    case 'array': return []
    default: return ''
  }
}

function structuredCloneSafe<T>(v: T): T {
  try { return structuredClone(v) } catch { return v }
}

/** How a value that differs across the edited objects reads */
export const MIXED = '—'

/** Whether a type's editor shows the mixed state as its placeholder (else the row draws a dash beside it) */
export const mixedInPlaceholder = (type: PropertyType, compact: boolean) =>
  ['text', 'readonly', 'custom'].includes(type) || (compact && ['number', 'select', 'vector', 'color', 'date'].includes(type))

/** A value as the readonly inspector shows it */
export function formatValue(v: unknown): string {
  if (v === null) return 'null'
  if (v === undefined) return '—'
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return `[${v.length}]`
  try { return JSON.stringify(v) } catch { return String(v) }
}

/** What the rows of one grid share */
export interface PropertyGridContext {
  model: () => Obj
  defaults: () => Obj | undefined
  set: (path: string, value: unknown) => void
  reset: (path: string) => void
  isOpen: (id: string) => boolean
  toggle: (id: string) => void
  density: () => 'comfortable' | 'compact'
  variant: () => 'filled' | 'outlined'
  tonal: () => boolean
  readonly: () => boolean
  stacked: Ref<boolean>
  searching: () => boolean
  uid: string
  headingLevel: () => number
  /** The value differs across the edited objects */
  mixed: (path: string) => boolean
  /** Nested sections get a button that shows only them (with breadcrumbs back) */
  drillable: () => boolean
  drill: (path: string) => void
  /** The validation message of a path, if its `validate` fails */
  error: (path: string, field: PropertyField) => string | undefined
}

export const PROPERTY_GRID_KEY: InjectionKey<PropertyGridContext> = Symbol('m3-property-grid')

/** An id safe for HTML from a path */
export const pathId = (uid: string, path: string, suffix: string) => `${uid}-${path.replace(/[^\w-]/g, '_')}-${suffix}`
