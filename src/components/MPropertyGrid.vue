<script lang="ts">
/** The editor a property gets */
export type PropertyType =
  | 'text' | 'number' | 'boolean' | 'select' | 'color' | 'slider' | 'date' | 'segmented' | 'vector'
  | 'object' | 'array' | 'readonly' | 'custom'

/** A choice of a select or segmented property */
export interface PropertyOption {
  label: string
  value: string | number | boolean
  /** segmented: a Material Symbol */
  icon?: string
  disabled?: boolean
}

/** A schema flag: fixed, or worked out from the whole model on every change */
export type PropertyFlag = boolean | ((model: Record<string, unknown>) => boolean)

/** One property of an MPropertyGrid schema */
export interface PropertyField {
  /** Where the value lives: a key, or a dot path into nested objects and arrays (`style.fill`, `stops.0.color`). Inside an object's `fields`, relative to it */
  key: string
  /** Defaults to the key, humanized (`fontSize` → `Font size`) */
  label?: string
  /** The editor. Inferred from the value when left out */
  type?: PropertyType
  /** Top-level fields with the same group share a collapsible section, placed where the group first appears */
  group?: string
  /** Help under the editor */
  description?: string
  /** select, segmented: the choices (a plain value is its own label) */
  options?: (PropertyOption | string | number)[]
  /** number, slider, vector: limits and step. date: earliest/latest as `YYYY-MM-DD` */
  min?: number | string
  max?: number | string
  step?: number
  /** number, slider, vector, text: a unit shown after the value (`px`, `%`, `°`); a comfortable slider shows its value with it beside the track */
  unit?: string
  placeholder?: string
  /** Can't be edited (true, or a function of the model) */
  disabled?: PropertyFlag
  /** Not shown (true, or a function of the model) */
  hidden?: PropertyFlag
  /** A message when the value isn't valid (anything else, it is). The value is still emitted */
  validate?: (value: unknown, model: Record<string, unknown>) => string | boolean | null | undefined
  /** vector: its components, the object's keys (`['x', 'y']`, `['w', 'h']`) or, for an array value, their names */
  components?: string[]
  /** object: its properties (keys relative to it). array of objects: each item's properties. Inferred when left out */
  fields?: PropertyField[]
  /** array of plain values: the editor of each item (`{ type: 'color' }`) */
  item?: Omit<PropertyField, 'key'>
  /** array: what "add" appends (a value, copied, or a function returning one). Defaults to an empty item shaped like the last */
  newItem?: unknown
  /** object, array: starts collapsed */
  collapsed?: boolean
  /** How the value reads in readonly mode */
  format?: (value: unknown) => string
}

/** What a custom editor slot (`#field-{path}`, `#field`) gets */
export interface PropertyFieldScope {
  field: PropertyField
  /** The property's full dot path */
  path: string
  value: unknown
  /** Sets the value (an immutable update, emitted like any edit) */
  update: (value: unknown) => void
  /** Give it to your control so the row's label is its `<label for>` */
  id: string
  /** The label's id, for `aria-labelledby` */
  labelId: string
  disabled: boolean
  readonly: boolean
  /** The validation message, if `validate` fails */
  error: string | undefined
  density: 'comfortable' | 'compact'
  /** Editing several objects (`objects`) and this value differs across them (`value` is then undefined) */
  mixed: boolean
}
</script>

<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A property editor / inspector, like the property panels of design tools and devtools: edits an object (v-model)
 * through a schema of properties, or one inferred from the object itself (text, numbers, booleans, `#rrggbb`
 * colors, `YYYY-MM-DD` dates, `{ x, y }` vectors, nested objects as collapsible sub-sections, arrays with add /
 * remove / reorder rows). Two columns, label | editor (stacked label over editor when the grid itself is narrow),
 * groups as collapsible sections, search, per-property reset to `defaults`, and a `readonly` inspector mode. Updates
 * are immutable: the object you pass is never changed, every edit emits a copy with only the changed path copied.
 * Comfortable density uses the lib's fields (the same ones MFormRenderer renders); compact density draws
 * design-tool sized 32px boxes. As an object inspector: `meta` tunes inferred properties by path (an enum's options,
 * units, limits) without writing a schema, `objects` (v-model:objects) edits several objects at once (values that
 * differ show as mixed, an edit sets them all), and `drillable` lets nested objects and arrays open on their own,
 * with breadcrumbs back (v-model:path). Not an M3 spec component: a plus built from M3 fields, color roles and type scale.
 *
 * @slot field-{path} Replaces the editor of one property (by its full dot path; use `#[\`field-a.b\`]` for nested
 *   ones). Scope: `{ field, path, value, update, id, labelId, disabled, readonly, error, density, mixed }`: give your
 *   control `id` (or `aria-labelledby="labelId"`) and call `update(value)`
 * @slot field The editor of every `type: 'custom'` property. Same scope
 * @slot group-header A group's header content (inside its toggle button). Scope: `{ group, open, count }`
 * @slot empty Shown when no property is (the search matched nothing, or the schema is empty)
 * @event update:modelValue The new object after an edit (a copy) — powers v-model
 * @event update:objects With `objects`: the new array after an edit (only the objects that changed are copies)
 * @event update:path With `drillable`: the nested object or array on show (`''` is the root) — powers v-model:path
 * @event change A property changed: its path, the new value and the old one (with `objects`, undefined when it was mixed)
 */
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, toRaw, useId, useSlots, watch } from 'vue'
import MSearchField from './MSearchField.vue'
import Rows from './_MPropertyRows.vue'
import { useLocale } from '../composables/useLocale'
import MIcon from './MIcon.vue'
import { vFocusRing } from '../directives/vFocusRing'
import { TOUCH_TARGET } from '../composables/_touchTarget'
import { PROPERTY_GRID_KEY, buildNode, buildNodes, diffPaths, fieldAt, getPath, inferSchema, mergeObjects, sampleObjects, setPath, valuesEqual, type PropertyNode } from '../composables/_propertyGrid'

type Obj = Record<string, unknown>

const props = withDefaults(defineProps<{
  /** The object being edited (v-model). Never mutated. Not needed with `objects` */
  modelValue?: Record<string, unknown>
  /** Several objects edited at once (v-model:objects): values they share show, the rest read as mixed; an edit sets every one. Takes over from `modelValue` */
  objects?: Record<string, unknown>[]
  /** The properties. Left out, it's inferred from `modelValue` (or from all of `objects`) */
  schema?: PropertyField[]
  /** Overrides for single properties by full dot path (array indexes as `*`), merged into the schema or the inferred one: `{ kind: { type: 'select', options: [...] }, size: { unit: 'px', min: 0 } }` */
  meta?: Record<string, Partial<PropertyField>>
  /** Nested objects and arrays get an "open" button that shows only them, with breadcrumbs back to the root */
  drillable?: boolean
  /** With `drillable`: the dot path of the nested object or array on show (v-model:path); `''` is the root */
  path?: string
  /** With `drillable`: the root's breadcrumb. Defaults to the locale's `propertyRoot` */
  rootLabel?: string
  /** Values to reset to: a property whose value differs from its default shows a reset button */
  defaults?: Record<string, unknown>
  /** `comfortable`: the lib's full fields. `compact`: 32px design-tool boxes and smaller rows (for tool panels) */
  density?: 'comfortable' | 'compact'
  /** Comfortable density's fields: their variant (default outlined) */
  variant?: 'filled' | 'outlined'
  /**
   * M3 Expressive's tonal fields (Compose's roundedShape + tonalColors()) in comfortable density; in compact density
   * the boxes take the same 12dp corners
   */
  tonal?: boolean
  /** The label column's width (any CSS length, or px as a number) */
  labelWidth?: string | number
  /** `auto` stacks labels over editors when the grid is narrower than `stackBelow`; `columns` and `stacked` fix it */
  layout?: 'auto' | 'columns' | 'stacked'
  /** With `layout="auto"`, the grid's own width (px) under which labels stack over editors */
  stackBelow?: number
  /** Shows a search field that filters properties by label or key */
  searchable?: boolean
  /** The search field's placeholder. Defaults to the locale's `propertySearch` */
  searchPlaceholder?: string
  /** Shows values without editors (an inspector) */
  readonly?: boolean
  /** Groups (by name) and nested objects/arrays (by path) that start collapsed */
  collapsed?: string[]
  /** The heading level of group headers (nested sections go one deeper each) */
  headingLevel?: 2 | 3 | 4 | 5 | 6
}>(), {
  modelValue: undefined,
  objects: undefined,
  schema: undefined,
  meta: undefined,
  drillable: false,
  path: undefined,
  rootLabel: undefined,
  defaults: undefined,
  density: 'comfortable',
  variant: 'outlined',
  tonal: () => globalDefault('MPropertyGrid', 'tonal', false),
  labelWidth: '40%',
  layout: 'auto',
  stackBelow: 240,
  searchable: false,
  readonly: false,
  collapsed: () => [],
  headingLevel: 3,
})

defineSlots<{
  /** Replaces the editor of one property, by its full dot path */
  [key: `field-${string}`]: (scope: PropertyFieldScope) => unknown
  /** The editor of every `type: 'custom'` property */
  field?: (scope: PropertyFieldScope) => unknown
  /** A group's header content (inside its toggle button) */
  'group-header'?: (scope: { group: string; open: boolean; count: number }) => unknown
  /** Shown when no property is (the search matched nothing, or the schema is empty) */
  empty?: () => unknown
}>()

// Every slot is passed on to the rows (they're named per property). A function: slots aren't reactive, but the
// grid re-renders whenever its parent passes others
const slots = useSlots()
const slotNames = () => Object.keys(slots)

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, unknown>]
  'update:objects': [value: Record<string, unknown>[]]
  'update:path': [path: string]
  change: [path: string, value: unknown, oldValue: unknown]
}>()

const t = useLocale()
const uid = `m3pg-${useId() ?? Math.random().toString(36).slice(2)}`
const query = ref('')
const root = ref<HTMLElement>()

const multi = computed(() => !!props.objects)
const EMPTY: Obj = {}

// The latest model(s), so two edits in one tick (before the parent passes the first back) build on each other
let latest: Obj = props.modelValue ?? EMPTY
let latestObjects: Obj[] = props.objects ?? []
watch(() => props.modelValue, (v) => { latest = v ?? EMPTY })
watch(() => props.objects, (v) => { latestObjects = v ?? [] })

/** With `objects`: what they share, and the paths where they differ */
const merged = computed(() => {
  const mixed = new Set<string>()
  const objs = props.objects ?? []
  const model = objs.length ? mergeObjects(objs.map((o) => toRaw(o)), mixed) : {}
  return { model, mixed }
})
/** The model the rows show and edit */
const model = computed<Obj>(() => (multi.value ? merged.value.model : props.modelValue ?? EMPTY))
const isMixed = (path: string) => {
  if (!multi.value) return false
  // The path, a path inside it (a vector's component) or one it's inside
  for (const m of merged.value.mixed) if (path === m || path.startsWith(`${m}.`) || m.startsWith(`${path}.`)) return true
  return false
}

function set(path: string, value: unknown) {
  if (multi.value) {
    const old = getPath(mergeObjects(latestObjects.map((o) => toRaw(o))), path)
    const wasMixed = latestObjects.some((o) => !valuesEqual(getPath(o, path), getPath(latestObjects[0], path)))
    if (!wasMixed && valuesEqual(old, value)) return
    // Only what the edit changed, leaf by leaf, so a mixed component of a vector or a nested object stays each one's own
    const isPlain = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
    const changes: [string, unknown][] = wasMixed && isPlain(old) && isPlain(value) ? diffPaths(old, value, path) : [[path, value]]
    let changed = false
    latestObjects = latestObjects.map((o) => {
      let next = toRaw(o)
      for (const [p, v] of changes) if (!valuesEqual(getPath(next, p), v)) next = setPath(next, p, v)
      if (next !== toRaw(o)) changed = true
      return next === toRaw(o) ? o : next
    })
    if (!changed) return
    emit('update:objects', latestObjects)
    emit('change', path, value, wasMixed ? undefined : old)
    return
  }
  const old = getPath(latest, path)
  if (valuesEqual(old, value)) return
  // On the raw object, so the copy shares the untouched branches themselves, not reactive proxies of them
  latest = setPath(toRaw(latest), path, value)
  emit('update:modelValue', latest)
  emit('change', path, value, old)
}
function reset(path?: string) {
  if (!props.defaults) return
  if (path === undefined) {
    for (const f of fields.value) if (getPath(props.defaults, f.key) !== undefined) set(f.key, clone(getPath(props.defaults, f.key)))
    return
  }
  const d = getPath(props.defaults, path)
  if (d !== undefined) set(path, clone(d))
}
const clone = <T,>(v: T): T => {
  try { return structuredClone(v) } catch { return v }
}

const fields = computed(() => props.schema ?? inferSchema(multi.value ? sampleObjects((props.objects ?? []).map((o) => toRaw(o))) : model.value))
const buildOpts = computed(() => ({ meta: props.meta, isMixed: multi.value ? isMixed : undefined }))

// ── Drilling into a nested object or array ───────────────────────────────────────────────────────────
const innerPath = ref(props.path ?? '')
watch(() => props.path, (p) => { if (p !== undefined) innerPath.value = p })
function drill(path: string) {
  if (path === innerPath.value) return
  innerPath.value = path
  emit('update:path', path)
}
/** The nested object or array on show, if the path still leads to one */
const drilled = computed(() => {
  if (!props.drillable || !innerPath.value) return null
  const hit = fieldAt(fields.value, model.value, innerPath.value, props.meta)
  if (!hit) return null
  const node = buildNode(hit.field, model.value, innerPath.value, '', undefined, buildOpts.value)
  return node && (node.kind === 'object' || node.kind === 'array') ? { ...hit, node } : null
})
const crumbs = computed(() => [{ path: '', label: props.rootLabel ?? t.propertyRoot }, ...(drilled.value?.trail ?? [])])

const nodes = computed<PropertyNode[]>(() => {
  const q = props.searchable ? query.value : ''
  const d = drilled.value
  if (!d) return buildNodes(fields.value, model.value, '', q, true, buildOpts.value)
  // An object shows its properties; an array keeps its section (it holds the add button)
  const node = buildNode(d.field, model.value, innerPath.value, q, undefined, buildOpts.value)
  if (!node) return []
  return node.kind === 'object' ? node.children : [node]
})

// Open sections: what the user toggled, else open unless `collapsed` (or the field) says so
const toggled = reactive(new Map<string, boolean>())
function startsOpen(id: string): boolean {
  const [kind, ...rest] = id.split(':')
  const name = rest.join(':')
  if (props.collapsed.includes(name)) return false
  if (kind === 'group') return true
  const node = findNode(nodes.value, id)
  return !(node && node.kind !== 'group' && node.field.collapsed)
}
function findNode(list: typeof nodes.value, id: string): (typeof nodes.value)[number] | undefined {
  for (const n of list) {
    if (n.id === id) return n
    const kids = n.kind === 'array' ? n.items : n.kind === 'field' ? [] : n.children
    const hit = findNode(kids, id)
    if (hit) return hit
  }
  return undefined
}
const isOpen = (id: string) => toggled.get(id) ?? startsOpen(id)

function error(path: string, field: PropertyField): string | undefined {
  if (!field.validate) return undefined
  const r = field.validate(getPath(model.value, path), model.value)
  return typeof r === 'string' && r ? r : undefined
}

// Stacked when the grid itself is narrow (a container query in JS, so the threshold is a prop)
const width = ref(0)
let observer: ResizeObserver | undefined
onMounted(() => {
  const el = root.value
  if (!el) return
  width.value = el.offsetWidth
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => { width.value = el.offsetWidth })
  observer.observe(el)
})
onBeforeUnmount(() => observer?.disconnect())
const stacked = computed(() =>
  props.layout === 'stacked' || (props.layout === 'auto' && width.value > 0 && width.value < props.stackBelow))

provide(PROPERTY_GRID_KEY, {
  model: () => model.value,
  defaults: () => props.defaults,
  set,
  reset,
  isOpen,
  toggle: (id: string) => toggled.set(id, !isOpen(id)),
  density: () => props.density,
  variant: () => props.variant,
  tonal: () => props.tonal,
  readonly: () => props.readonly,
  stacked,
  searching: () => props.searchable && query.value.trim() !== '',
  uid,
  headingLevel: () => props.headingLevel,
  error,
  mixed: isMixed,
  drillable: () => props.drillable,
  drill,
})

const labelWidthCss = computed(() => (typeof props.labelWidth === 'number' ? `${props.labelWidth}px` : props.labelWidth))

/** Validation messages by path, for the properties on show */
const errors = computed(() => {
  const out: Record<string, string> = {}
  const walk = (list: typeof nodes.value) => {
    for (const n of list) {
      if (n.kind === 'field') {
        const e = error(n.path, n.field)
        if (e) out[n.path] = e
      } else walk(n.kind === 'array' ? n.items : n.children)
    }
  }
  walk(buildNodes(fields.value, model.value, '', '', true, buildOpts.value))
  return out
})

defineExpose({
  /** Resets one property (by path) to its default, or every top-level property that has one */
  reset,
  /** The validation messages by path */
  errors,
  /** Sets a property by path (an immutable update, emitted like an edit) */
  set,
  /** With `drillable`: shows the nested object or array at a path (`''` for the root) */
  drill,
})
</script>

<template>
  <div
    ref="root"
    class="m3-property-grid"
    :class="[
      `m3-property-grid--${density}`,
      stacked && 'm3-property-grid--stacked',
      density === 'compact' && '[--m3-min-interactive-size:0px]',
    ]"
    :style="{ '--m3-property-grid-label-width': labelWidthCss }"
  >
    <MSearchField
      v-if="searchable"
      v-model="query"
      class="m3-property-grid__search mb-2"
      size="sm"
      :placeholder="searchPlaceholder ?? t.propertySearch"
      :aria-controls="`${uid}-rows`"
    />
    <nav
      v-if="drillable && drilled"
      class="m3-property-grid__breadcrumbs mb-1 flex min-w-0 flex-wrap items-center gap-0.5"
      :aria-label="t.propertyPath"
    >
      <template v-for="(c, i) in crumbs" :key="c.path">
        <MIcon v-if="i > 0" name="chevron_right" :size="16" class="shrink-0 text-on-surface-variant" />
        <button
          v-if="i < crumbs.length - 1"
          v-focus-ring
          type="button"
          class="relative min-h-8 min-w-0 rounded-xs px-1 text-label-large text-primary outline-none hover:underline"
          :class="TOUCH_TARGET"
          :data-property-crumb="c.path"
          @click="drill(c.path)"
        ><span class="block max-w-48 truncate">{{ c.label }}</span></button>
        <span v-else class="min-w-0 max-w-48 truncate px-1 text-label-large text-on-surface" aria-current="location" :data-property-crumb="c.path">{{ c.label }}</span>
      </template>
    </nav>
    <div :id="`${uid}-rows`" class="flex flex-col" :class="density === 'compact' ? 'gap-0.5' : 'gap-1'">
      <Rows v-if="nodes.length" :nodes="nodes">
        <template v-for="name in slotNames()" #[name]="scope"><slot :name="(name as `field-${string}`)" v-bind="(scope as PropertyFieldScope)" /></template>
      </Rows>
      <slot v-else name="empty">
        <p class="px-2 py-3 text-body-medium text-on-surface-variant" role="status">{{ t.noResults }}</p>
      </slot>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-property-grid {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
}
</style>
