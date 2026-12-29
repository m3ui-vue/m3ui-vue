<script lang="ts">
import type { SearchQueryField, SearchQueryOption } from '../composables/searchQuery'

/** A search the user keeps, listed while the field is empty. */
export interface SavedQuery {
  /** Its name in the list */
  label: string
  /** The query it runs */
  query: string
  /** A Material Symbol (`bookmark` by default) */
  icon?: string
}

/** One entry of the suggestion list, as the `#suggestion` slot gets it. */
export interface QuerySuggestion {
  /**
   * What it completes: a field's name, a value, an operator, a whole `field:value` from a free word, or a recent or
   * saved search
   */
  kind: 'field' | 'value' | 'operator' | 'filter' | 'recent' | 'saved'
  label: string
  /** What's written into the query */
  insert: string
  description?: string
  icon?: string
  color?: string
  /** The field it belongs to (values, operators, fields) */
  field?: SearchQueryField
  /** The option behind it (values) */
  option?: SearchQueryOption
}
</script>

<script setup lang="ts">
/**
 * A search field with a small query language, like a code host's or a mail app's: `status:open author:ana -label:bug
 * created:>2026-01-01 "exact words"`. You declare the fields; it completes their names, operators and values at the
 * caret (Arrow keys and Enter or Tab), colors the filters in place while the text stays plain editable text (undo,
 * selection, copy and paste, IME), and marks what it can't read without blocking the search. With `chips`, finished
 * filters become chips instead. The v-model is the text; `v-model:query` is what it means, and `filterBySearchQuery`
 * applies it to a list. Not an M3 component: M3's search bar in its colors, shape and sizes.
 *
 * Your `class` and `style` go on the pill; every other attribute (`name`, `aria-*`, listeners like `@focus`) goes on the
 * `<input>`.
 *
 * @slot leading Replaces the search icon
 * @slot trailing Extra content after the clear button (a filter menu, a save button)
 * @slot suggestion One entry of the list, instead of its icon, label and description: `{ suggestion, active }`
 * @event update:modelValue The text, on every change
 * @event update:query What the text means (`SearchQuery`), when it changes and once mounted
 * @event update:recent The recent searches, with the one just run on top
 * @event search Enter was pressed, or a recent or saved search picked: the text and the parsed query
 * @event clear The clear button (or Escape) emptied the field
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useAttrs, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MPortal from './_MPortal.vue'
import MSpinner from './MSpinner.vue'
import { useLocale } from '../composables/useLocale'
import { colorOf } from '../composables/_colorRole'
import { isRtl } from '../composables/_rtl'
import { POPUP_MARGIN, safeX } from '../composables/_popupPosition'
import { DROPDOWN_TRANSITION, useDropdownPopup } from '../composables/_useDropdownPopup'
import { useListboxNav } from '../composables/_useListboxNav'
import { SELECT_PANEL_EXPRESSIVE, selectOptionClasses } from '../composables/_selectMenuStyle'
import {
  fieldOperators, fieldOptions, fieldType, findQueryField, foldText, parseSearchQuery, queryContextAt, quoteQueryValue, toOption,
  type SearchQuery, type SearchQueryFilter, type SearchQueryOperator,
} from '../composables/searchQuery'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** The query's text (v-model) */
    modelValue?: string
    /** The fields that can be searched by; see `SearchQueryField` */
    fields: SearchQueryField[]
    /** Placeholder. Defaults to the locale's `search` */
    placeholder?: string
    /** Accessible name. Defaults to the placeholder */
    label?: string
    /** Leading icon, a Material Symbol. Set to '' for none */
    icon?: string
    /** Height: `sm` 40px (body-medium text), `md` 48px, `lg` 56px (M3's search bar) */
    size?: 'sm' | 'md' | 'lg'
    /** Finished filters become chips in front of the text, that can be edited (click) and removed; the field grows as they wrap */
    chips?: boolean
    /** Suggest fields, operators and values at the caret */
    suggest?: boolean
    /** Open the list as the field is focused, while it's empty: the recent and saved searches and the fields */
    openOnFocus?: boolean
    /** Suggest whole filters for a free word: `ope` offers `status:open` */
    suggestValues?: boolean
    /** The most values listed at once */
    maxSuggestions?: number
    /** Wait this long (ms) after the last key before calling a field's `loadOptions` */
    debounce?: number
    /** Searches the user kept, listed while the field is empty */
    saved?: SavedQuery[]
    /** How many recent searches `v-model:recent` keeps */
    maxRecent?: number
    /** Shows an icon at the end when part of the query can't be read: its tooltip says why, clicking it goes there */
    showProblems?: boolean
    /** Shows a clear button while there's text */
    clearable?: boolean
    /** Escape empties the field (once the list is closed) */
    clearOnEscape?: boolean
    /** The query can be read, selected and copied, but not changed */
    readonly?: boolean
    /** Disables the field */
    disabled?: boolean
  }>(),
  {
    modelValue: '', icon: 'search', size: 'lg', chips: false, suggest: true, openOnFocus: true, suggestValues: true,
    maxSuggestions: 50, debounce: 200, maxRecent: 5, showProblems: true, clearable: true, clearOnEscape: true,
    readonly: false, disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [text: string]
  search: [text: string, query: SearchQuery]
  clear: []
}>()

/** What the text means, parsed with `fields` (v-model:query). Written by the field, never read */
const queryModel = defineModel<SearchQuery>('query')
/** The last searches run, newest first (v-model:recent). Leave it out for none; keep it in localStorage to remember them */
const recent = defineModel<string[]>('recent')

const t = useLocale()
const uid = useId()
const listId = `${uid}-list`
const problemsId = `${uid}-problems`
const optionId = (i: number) => `${uid}-opt-${i}`
const attrs = useAttrs()
// Functions, not computeds: $attrs isn't reactive
const rootAttrs = () => ({ class: attrs.class, style: attrs.style })
const inputAttrs = () => {
  const { class: _c, style: _s, name, ...rest } = attrs
  // With chips the input only holds part of the query: a hidden one carries the whole for a form
  return props.chips ? rest : { ...rest, name }
}

const rootEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const mirrorEl = ref<HTMLElement | null>(null)
const popupEl = ref<HTMLElement | null>(null)
const listEl = ref<HTMLElement | null>(null)

const placeholderText = computed(() => props.placeholder ?? t.search)
const iconSize = computed(() => (props.size === 'sm' ? 20 : props.size === 'md' ? 22 : 24))
const editable = computed(() => !props.disabled && !props.readonly)

// ── The text: chips in front (with `chips`), then what's in the input ──────────────────────────

const chipTexts = ref<string[]>([])
/** What the input holds: the whole query without chips */
const draft = ref('')
const fullText = computed(() => (chipTexts.value.length ? [...chipTexts.value, ...(draft.value ? [draft.value] : [])].join(' ') : draft.value))

/** Takes the finished filters out of a text; `all`: the last one too, with nothing typed after it */
function splitChips(text: string, all: boolean, caret = text.length) {
  const chips: string[] = []
  let rest = ''
  let from = 0
  let at = caret
  for (const f of parseSearchQuery(text, props.fields).filters) {
    if (f.error === 'empty' || !(all || f.end < text.length)) continue
    const end = /\s/.test(text[f.end] ?? '') ? f.end + 1 : f.end
    chips.push(text.slice(f.start, f.end))
    rest += text.slice(from, f.start)
    if (caret >= end) at -= end - f.start
    else if (caret > f.start) at -= caret - f.start
    from = end
  }
  return { chips, rest: rest + text.slice(from), caret: at }
}

function load(text: string) {
  if (props.chips) {
    const s = splitChips(text, true)
    chipTexts.value = s.chips
    draft.value = s.rest.trim()
  } else {
    chipTexts.value = []
    draft.value = text
  }
}
load(props.modelValue)
watch(() => props.modelValue, (v) => { if (v !== fullText.value) load(v) })
watch(() => props.chips, () => load(props.modelValue))

function push() {
  if (fullText.value !== props.modelValue) emit('update:modelValue', fullText.value)
}

/** Moves the finished filters of the draft into chips */
function settle(all: boolean) {
  const el = inputEl.value
  if (!props.chips || !editable.value || composing.value) return
  const s = splitChips(draft.value, all, el?.selectionStart ?? undefined)
  if (!s.chips.length) return
  chipTexts.value = [...chipTexts.value, ...s.chips]
  draft.value = all ? s.rest.trim() : s.rest
  if (el) {
    el.value = draft.value
    if (focused.value) el.setSelectionRange(s.caret, s.caret)
  }
  readCaret()
  push()
}

// ── What it means ──────────────────────────────────────────────────────────────────────────────

const parsedDraft = computed(() => parseSearchQuery(draft.value, props.fields))
const parsed = computed(() => (props.chips ? parseSearchQuery(fullText.value, props.fields) : parsedDraft.value))

// By content: an inline `:fields` literal parses again on every parent render, and announcing an equal query then
// would render the parent again, forever
let lastQuery: string | undefined
function announceQuery() {
  const q = parsed.value
  const key = JSON.stringify(q.items)
  if (key === lastQuery) return
  lastQuery = key
  queryModel.value = q
}
onMounted(() => {
  announceQuery()
  watch(parsed, announceQuery)
})

const names: Record<SearchQueryOperator, () => string> = {
  ':': () => t.filterOpEquals, '=': () => t.filterOpEquals, '>': () => t.filterOpGt, '>=': () => t.filterOpGte,
  '<': () => t.filterOpLt, '<=': () => t.filterOpLte, '..': () => t.filterOpBetween,
}
const DATE_NAMES: Partial<typeof names> = {
  '>': () => t.filterOpAfter, '<': () => t.filterOpBefore, '>=': () => t.queryFieldOnOrAfter, '<=': () => t.queryFieldOnOrBefore,
}
const operatorName = (op: SearchQueryOperator, f: SearchQueryField) => ((fieldType(f) === 'date' && DATE_NAMES[op]) || names[op])()

function problemOf(f: SearchQueryFilter): string {
  const field = findQueryField(f.field, props.fields)
  const name = field?.label ?? f.field
  switch (f.error) {
    case 'field': return t.queryFieldUnknown.replace('{field}', f.field)
    case 'operator': return t.queryFieldBadOperator.replace('{field}', name).replace('{operator}', f.operator)
    case 'value': return t.queryFieldBadValue.replace('{field}', name).replace('{value}', f.values.find((v) => !v.valid)?.text ?? '')
    case 'empty': return t.queryFieldNoValue.replace('{field}', name)
    case 'multiple': return t.queryFieldOneValue.replace('{field}', name)
    case 'negation': return t.queryFieldNoExclude.replace('{field}', name)
  }
  return ''
}

const focused = ref(false)
const caret = ref<number | null>(null)
/** Not while it's being typed: the filter under the caret is only marked once left */
const isProblem = (f: SearchQueryFilter) =>
  !!f.error && !(focused.value && caret.value !== null && caret.value >= f.start && caret.value <= f.end)
const chipFilters = computed(() => chipTexts.value.map((text) => ({ text, filter: parseSearchQuery(text, props.fields).filters[0] })))
const problems = computed(() => [
  ...chipFilters.value.flatMap((c) => (c.filter?.error ? [problemOf(c.filter)] : [])),
  ...parsedDraft.value.filters.filter(isProblem).map(problemOf),
])
function goToProblem() {
  const f = parsedDraft.value.filters.find((x) => x.error)
  inputEl.value?.focus()
  if (f) { inputEl.value?.setSelectionRange(f.start, f.end); sync() }
  else {
    const i = chipFilters.value.findIndex((c) => c.filter?.error)
    if (i >= 0) focusChip(i)
  }
}

// ── The highlight: a mirror of the text under the input, whose own text is transparent ─────────

interface Piece { text: string; class?: string }
/** Backgrounds and colors only: anything that changes a letter's width would move the text off the caret */
const highlighted = computed(() => {
  const text = draft.value
  const out: { class?: string; pieces: Piece[] }[] = []
  let at = 0
  for (const item of parsedDraft.value.items) {
    if (item.start > at) out.push({ pieces: [{ text: text.slice(at, item.start) }] })
    at = item.end
    if (item.kind === 'text') {
      out.push({ pieces: [{ text: text.slice(item.start, item.end), class: item.quoted ? 'text-tertiary' : item.negated ? 'text-error' : undefined }] })
      continue
    }
    const bad = isProblem(item)
    const pieces: Piece[] = [
      { text: text.slice(item.start, item.keyStart), class: 'text-error' },
      { text: text.slice(item.keyStart, item.valueStart), class: bad ? 'text-error' : 'text-primary' },
    ]
    let from = item.valueStart
    for (const v of item.values) {
      pieces.push({ text: text.slice(from, v.start), class: 'text-on-surface-variant' })
      pieces.push({ text: text.slice(v.start, v.end), class: v.valid || !bad ? 'text-on-surface' : 'text-error' })
      from = v.end
    }
    pieces.push({ text: text.slice(from, item.end), class: 'text-on-surface-variant' })
    out.push({ class: bad ? 'm3-query-token m3-query-token-bad' : 'm3-query-token', pieces: pieces.filter((p) => p.text) })
  }
  if (at < text.length) out.push({ pieces: [{ text: text.slice(at) }] })
  return out
})

/** The mirror scrolls with the input. Not every browser fires `scroll` for an input's own scrolling, so keys and clicks ask too */
function sync() {
  const input = inputEl.value
  if (input && mirrorEl.value) mirrorEl.value.style.transform = `translateX(${-input.scrollLeft}px)`
}
let frame = 0
function syncSoon() {
  sync()
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(sync)
}
watch(draft, () => syncSoon(), { flush: 'post' })
onBeforeUnmount(() => cancelAnimationFrame(frame))

function readCaret() {
  const el = inputEl.value
  caret.value = el && el.selectionStart === el.selectionEnd ? el.selectionStart : null
}

// ── Suggestions ────────────────────────────────────────────────────────────────────────────────

const opened = ref(false)
/** Opened on purpose (an arrow, Ctrl+Space, focus): the fields are listed with nothing typed too */
const explicit = ref(false)
const composing = ref(false)
const context = computed(() =>
  opened.value && focused.value && caret.value !== null ? queryContextAt(draft.value, caret.value, props.fields, parsedDraft.value) : null)

const remote = shallowRef<{ key: string; options: SearchQueryOption[] } | null>(null)
const loading = ref(false)
let controller: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const lookupKey = computed(() => {
  const c = context.value
  return c?.part === 'value' && c.field.loadOptions ? `${c.field.key}\n${c.typed}` : null
})
function stopLookup() {
  clearTimeout(timer)
  controller?.abort()
  loading.value = false
}
watch(lookupKey, (key) => {
  stopLookup()
  const c = context.value
  if (!key || c?.part !== 'value' || remote.value?.key === key) return
  const { loadOptions } = c.field
  const { typed } = c
  loading.value = true
  timer = setTimeout(async () => {
    const mine = (controller = new AbortController())
    let options: SearchQueryOption[] = []
    try {
      options = (await loadOptions!(typed, mine.signal)).map(toOption)
    } catch { /* No suggestions: the value can still be typed */ }
    if (mine.signal.aborted) return
    remote.value = { key, options }
    loading.value = false
  }, props.debounce)
})
onBeforeUnmount(stopLookup)

const hit = (o: { value: string; label?: string }, q: string) => foldText(o.value).includes(q) || (!!o.label && foldText(o.label).includes(q))
const starts = (o: { value: string; label?: string }, q: string) => foldText(o.value).startsWith(q) || (!!o.label && foldText(o.label).startsWith(q))
/** Those starting with what was typed first */
const rank = <T,>(list: T[], first: (x: T) => boolean) => [...list.filter(first), ...list.filter((x) => !first(x))]

const valueSuggestion = (field: SearchQueryField, o: SearchQueryOption): QuerySuggestion => ({
  kind: 'value', label: o.label ?? o.value, insert: quoteQueryValue(o.value), field, option: o,
  description: o.description, icon: o.icon, color: o.color,
})

interface Group { id: string; title: string; items: QuerySuggestion[]; from: number }
const groups = computed<Group[]>(() => {
  const c = context.value
  if (!c) return []
  const out: Group[] = []
  const add = (id: string, title: string, items: QuerySuggestion[]) => {
    if (items.length) out.push({ id, title, items, from: out.reduce((n, g) => n + g.items.length, 0) })
  }

  if (c.part === 'field') {
    const q = foldText(c.typed)
    const empty = !fullText.value.trim()
    if (empty) {
      add('recent', t.queryFieldRecent, (recent.value ?? []).slice(0, props.maxRecent).map((r) => ({ kind: 'recent', label: r, insert: r, icon: 'history' })))
      add('saved', t.queryFieldSaved, (props.saved ?? []).map((s) => ({ kind: 'saved', label: s.label, description: s.query, insert: s.query, icon: s.icon ?? 'bookmark' })))
    }
    if (!q && !empty && !explicit.value && !c.negated) return out
    const all = props.fields.filter((f) => !(c.negated && f.negatable === false))
    const known = (f: SearchQueryField) => [f.key, f.label ?? '', ...(f.aliases ?? [])].map(foldText)
    add('fields', t.queryFieldFilters, rank(all.filter((f) => known(f).some((n) => n.includes(q))), (f) => known(f).some((n) => n.startsWith(q)))
      .map((f) => ({ kind: 'field', label: f.label ?? f.key, insert: `${f.key}:`, description: f.description, icon: f.icon ?? 'filter_alt', field: f })))
    // A free word that is some field's value
    if (props.suggestValues && q.length > 1 && c.end === caret.value) {
      add('values', t.queryFieldValues, all.flatMap((f) => fieldOptions(f).filter((o) => starts(o, q)).map<QuerySuggestion>((o) => ({
        ...valueSuggestion(f, o), kind: 'filter', insert: `${f.key}:${quoteQueryValue(o.value)}`, description: f.label ?? f.key, icon: o.icon ?? f.icon,
      }))).slice(0, 5))
    }
    return out
  }

  const { field, operator, filter } = c
  const type = fieldType(field)
  const q = foldText(c.typed)
  const taken = new Set(filter.values.filter((v) => v.start !== c.start).map((v) => foldText(v.text)))
  const local: SearchQueryOption[] = fieldOptions(field)
  if (type === 'boolean') local.push({ value: 'true', label: t.queryFieldYes }, { value: 'false', label: t.queryFieldNo })
  if (type === 'date') {
    local.push({ value: 'today', label: t.today }, { value: 'yesterday', label: t.queryFieldYesterday })
    if (operator === ':' && !filter.values.some((v) => v.start !== c.start) && fieldOperators(field).includes('>=')) {
      local.push(...[7, 30].map((n) => ({ value: `>=-${n}d`, label: t.queryFieldLastDays.replace('{n}', String(n)) })))
    }
  }
  const loaded = remote.value?.key === lookupKey.value ? remote.value!.options : []
  const seen = new Set<string>()
  const values = [...rank(local.filter((o) => hit(o, q)), (o) => starts(o, q)), ...loaded].filter((o) => {
    const v = foldText(o.value)
    if (taken.has(v) || seen.has(v)) return false
    seen.add(v)
    return true
  })
  // The value is already written in full: nothing left to complete
  const done = values.length === 1 && foldText(values[0]!.value) === q && c.end === caret.value
  if (!done) {
    add('values', field.label ?? field.key, values.slice(0, props.maxSuggestions).map((o) => {
      const s = valueSuggestion(field, o)
      // Not a value to quote: an operator and a date
      return type === 'date' ? { ...s, insert: o.value } : s
    }))
  }
  if (!c.typed && operator === ':' && !filter.values.length) {
    add('operators', t.queryFieldOperators, fieldOperators(field).filter((op) => op !== ':')
      .map((op) => ({ kind: 'operator', label: operatorName(op, field), insert: op, field })))
  }
  return out
})
const flat = computed(() => groups.value.flatMap((g) => g.items))

const isOpen = computed(() => opened.value && focused.value && editable.value && props.suggest && (flat.value.length > 0 || loading.value))
function close() {
  opened.value = false
  explicit.value = false
}
function open(onPurpose = false) {
  if (!editable.value || !props.suggest) return
  readCaret()
  if (onPurpose) explicit.value = true
  opened.value = true
}

const popup = useDropdownPopup({
  open: () => isOpen.value,
  anchor: rootEl,
  popup: popupEl,
  close,
  // As wide as the field, within reason: readable under a narrow one, not a banner under a wide one
  width: (r) => {
    const [lo, hi] = safeX()
    return Math.min(Math.max(r.width, 280), 640, hi - lo - 2 * POPUP_MARGIN)
  },
})
watch([flat, loading], () => { if (isOpen.value) popup.place() }, { flush: 'post' })

const nav = useListboxNav({
  options: () => flat.value,
  isOpen: () => isOpen.value,
  open: () => open(true),
  close,
  selected: () => -1,
  pick: (i) => pick(flat.value[i]!),
  listEl,
  optionId,
  editable: true,
})
// The list changed under the active option: it's another one now
watch(() => flat.value.map((s) => `${s.kind}:${s.insert}`).join('\n'), () => nav.setActive(-1))

let replacing = false
/**
 * Replaces part of the text as if it was typed, so the browser's undo takes it back: execCommand is the only way,
 * deprecated but implemented everywhere (setRangeText wipes the history)
 */
function replace(start: number, end: number, text: string, caretAt = start + text.length) {
  const el = inputEl.value
  if (!el) return
  el.focus()
  el.setSelectionRange(start, end)
  const wanted = el.value.slice(0, start) + text + el.value.slice(end)
  // Its `input` event isn't typing: write() below does what's needed, once
  replacing = true
  if (typeof document.execCommand === 'function' && (text || start !== end)) document.execCommand(text ? 'insertText' : 'delete', false, text)
  replacing = false
  if (el.value !== wanted) el.value = wanted
  el.setSelectionRange(caretAt, caretAt)
  write(wanted)
}

function pick(s: QuerySuggestion) {
  if (s.kind === 'recent' || s.kind === 'saved') {
    replace(0, draft.value.length, s.insert)
    settle(true)
    runSearch()
    return
  }
  const c = context.value
  if (!c) return
  if (s.kind === 'field' || s.kind === 'operator') {
    replace(c.start, c.end, s.insert, s.insert === '..' ? c.start : undefined)
    open(true)
    return
  }
  // Done with this filter: a space to go on, unless there's one (or another value) already
  const next = draft.value[c.end]
  replace(c.start, c.end, s.insert + (next === undefined ? ' ' : ''), c.start + s.insert.length + (next === ',' ? 0 : 1))
  close()
  settle(false)
}

function clearRecent() {
  recent.value = []
  inputEl.value?.focus()
}

// ── Typing ─────────────────────────────────────────────────────────────────────────────────────

function write(text: string) {
  draft.value = text
  readCaret()
  push()
}
function onInput(e: Event) {
  if (replacing) return
  write((e.target as HTMLInputElement).value)
  explicit.value = false
  opened.value = props.suggest
  settle(false)
}
function onCompositionEnd(e: Event) {
  composing.value = false
  onInput(e)
}

function runSearch() {
  settle(true)
  close()
  const text = fullText.value.trim()
  if (text && recent.value !== undefined) recent.value = [text, ...recent.value.filter((r) => r !== text)].slice(0, props.maxRecent)
  emit('search', fullText.value, parsed.value)
}

function clear() {
  chipTexts.value = []
  replace(0, draft.value.length, '')
  close()
  emit('clear')
}

function onKeydown(e: KeyboardEvent) {
  if (composing.value || e.isComposing) return
  if (e.key === 'Escape') {
    // An open list closes first (its escape stack); readonly fields have nothing to clear
    if (isOpen.value || !props.clearOnEscape || !editable.value) return
    if (fullText.value) {
      e.stopPropagation()
      e.preventDefault()
      clear()
    } else inputEl.value?.blur()
    return
  }
  if (e.key === 'Enter') {
    if (isOpen.value && nav.active.value >= 0) nav.onKeydown(e)
    else runSearch()
    return
  }
  if (e.key === 'Tab') {
    // Tab takes the option the arrows chose; with none it leaves the field, as Tab does
    if (isOpen.value && nav.active.value >= 0 && !e.shiftKey) { e.preventDefault(); pick(flat.value[nav.active.value]!) }
    else close()
    return
  }
  if (e.key === ' ' && e.ctrlKey) {
    e.preventDefault()
    open(true)
    return
  }
  const el = inputEl.value
  if (props.chips && chipTexts.value.length && el && el.selectionStart === 0 && el.selectionEnd === 0) {
    if (e.key === 'Backspace' && editable.value) {
      e.preventDefault()
      editChip(chipTexts.value.length - 1)
      return
    }
    if (e.key === (isRtl(el) ? 'ArrowRight' : 'ArrowLeft')) {
      e.preventDefault()
      focusChip(chipTexts.value.length - 1)
      return
    }
  }
  if (isOpen.value ? !['Home', 'End'].includes(e.key) : (e.key === 'ArrowDown' || e.key === 'ArrowUp') && editable.value && props.suggest) nav.onKeydown(e)
}

// Moves without typing (arrows, clicks) can enter or leave a filter
function onCaretMove() {
  readCaret()
  syncSoon()
}

function onFocus() {
  focused.value = true
  readCaret()
  if (props.openOnFocus && !fullText.value) open()
}
function onFocusout(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (to && (rootEl.value?.contains(to) || popupEl.value?.contains(to))) return
  close()
  settle(true)
  focused.value = false
  // Browsers scroll an unfocused input back to its start
  syncSoon()
}
/** The pill's padding and icons are part of the field: pressing them focuses the text */
function onPillMousedown(e: MouseEvent) {
  if ((e.target as Element).closest('input, button, a, [tabindex]') || props.disabled) return
  e.preventDefault()
  inputEl.value?.focus()
}
function onInputClick() {
  onCaretMove()
  if (props.openOnFocus && !fullText.value) open()
}

// ── Chips ──────────────────────────────────────────────────────────────────────────────────────

function chipLabel(f: SearchQueryFilter | undefined, text: string): { name: string; value: string } {
  if (!f) return { name: '', value: text }
  const field = findQueryField(f.field, props.fields)
  const options = field ? fieldOptions(field) : []
  const values = f.values.map((v) => options.find((o) => o.value.toLowerCase() === v.text.toLowerCase())?.label ?? v.text)
  return {
    name: field?.label ?? f.field,
    value: f.operator === '..' ? values.join('–') : `${f.operator === ':' ? '' : `${f.operator} `}${values.join(', ')}`,
  }
}
const chipViews = computed(() => chipFilters.value.map(({ text, filter }) => ({
  text, ...chipLabel(filter, text), negated: !!filter?.negated, bad: !!filter?.error, title: filter?.error ? problemOf(filter) : undefined,
})))

function focusChip(i: number) {
  rootEl.value?.querySelectorAll<HTMLElement>('[data-query-chip]')[i]?.focus()
}
function removeChip(i: number) {
  chipTexts.value = chipTexts.value.filter((_, k) => k !== i)
  push()
  nextTick(() => {
    if (chipTexts.value.length && i > 0) focusChip(Math.min(i, chipTexts.value.length) - 1)
    else inputEl.value?.focus()
  })
}
/** Puts a chip back in the text, to change it */
function editChip(i: number) {
  if (!editable.value) return
  const text = chipTexts.value[i]!
  chipTexts.value = chipTexts.value.filter((_, k) => k !== i)
  const rest = draft.value.trimStart()
  replace(0, draft.value.length, rest ? `${text} ${rest}` : text, text.length)
  open()
}
function onChipKeydown(e: KeyboardEvent, i: number) {
  const back = isRtl(rootEl.value) ? 'ArrowRight' : 'ArrowLeft'
  const next = isRtl(rootEl.value) ? 'ArrowLeft' : 'ArrowRight'
  if (e.key === back) focusChip(Math.max(0, i - 1))
  else if (e.key === next) {
    if (i < chipTexts.value.length - 1) focusChip(i + 1)
    else { inputEl.value?.focus(); inputEl.value?.setSelectionRange(0, 0) }
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && editable.value) removeChip(i)
  else return
  e.preventDefault()
}

defineExpose({
  /** The `<input>` element */
  inputEl,
  /** Focuses the input */
  focus: (options?: FocusOptions) => inputEl.value?.focus(options),
  /** Takes focus away from the input */
  blur: () => inputEl.value?.blur(),
  /** Opens the suggestions at the caret, focusing the field (a "Filters" button) */
  openSuggestions: () => {
    inputEl.value?.focus()
    open(true)
  },
  /** Writes text at the caret (`insert('status:')`), opening its suggestions */
  insert: (text: string) => {
    const el = inputEl.value
    if (!el || !editable.value) return
    replace(el.selectionStart ?? draft.value.length, el.selectionEnd ?? draft.value.length, text)
    open()
  },
})
</script>

<template>
  <div
    ref="rootEl"
    class="m3-query-field flex min-w-0 items-center text-on-surface focus-within:ring-2 focus-within:ring-secondary"
    :class="[`m3-query-field-${size}`, { 'm3-query-field-chips': chips }, disabled ? 'cursor-not-allowed opacity-38' : 'cursor-text']"
    v-bind="rootAttrs()"
    @mousedown="onPillMousedown"
    @focusout="onFocusout"
  >
    <span v-if="$slots.leading" class="-ms-2 -me-2 flex shrink-0 items-center"><slot name="leading" /></span>
    <MIcon v-else-if="icon" :name="icon" :size="iconSize" class="shrink-0 text-on-surface" />

    <input v-if="chips && $attrs.name" type="hidden" :name="String($attrs.name)" :value="fullText" :disabled="disabled">
    <div class="flex min-w-0 flex-1 items-center gap-1.5" :class="chips ? 'flex-wrap py-1' : 'self-stretch'">
      <span
        v-for="(chip, i) in chipViews"
        :key="i"
        class="flex h-8 max-w-full min-w-0 items-center rounded-sm text-label-large"
        :class="chip.bad ? 'bg-error-container text-on-error-container' : 'bg-secondary-container text-on-secondary-container'"
        :title="chip.title"
      >
        <button
          type="button"
          tabindex="-1"
          data-query-chip
          :disabled="disabled"
          class="flex h-full min-w-0 cursor-pointer items-center gap-1 rounded-sm ps-3 outline-none hover:bg-current/8 focus-visible:ring-2 focus-visible:ring-secondary"
          :class="editable ? 'pe-1' : 'pe-3'"
          :aria-label="(editable ? t.queryFieldEdit : '{filter}').replace('{filter}', chip.text)"
          @click="editChip(i)"
          @keydown="onChipKeydown($event, i)"
        >
          <MIcon v-if="chip.negated" name="block" :size="16" class="shrink-0" />
          <span v-if="chip.name" class="shrink-0 opacity-75">{{ chip.name }}</span>
          <span class="truncate">{{ chip.value }}</span>
        </button>
        <button
          v-if="editable"
          type="button"
          tabindex="-1"
          class="me-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-current/8"
          :aria-label="t.queryFieldRemove.replace('{filter}', chip.text)"
          @click="removeChip(i)"
        >
          <MIcon name="close" :size="16" />
        </button>
      </span>

      <div class="relative min-w-0 flex-1 overflow-hidden" :class="[chips ? 'h-8 min-w-24' : 'h-full', size === 'sm' ? 'text-body-medium' : 'text-body-large']">
        <!-- The colors; the input over it is what's edited, selected and read aloud. Off where the system picks the colors -->
        <div class="m3-query-mirror pointer-events-none absolute inset-0 flex items-center forced-colors:hidden" aria-hidden="true">
          <span ref="mirrorEl" class="shrink-0 whitespace-pre"><span v-for="(seg, i) in highlighted" :key="i" :class="seg.class"><span v-for="(p, j) in seg.pieces" :key="j" :class="p.class">{{ p.text }}</span></span></span>
        </div>
        <input
          ref="inputEl"
          :value="draft"
          type="text"
          role="combobox"
          autocomplete="off"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="search"
          aria-autocomplete="list"
          :aria-expanded="isOpen"
          :aria-controls="isOpen ? listId : undefined"
          :aria-activedescendant="nav.activeId.value"
          :aria-invalid="problems.length ? true : undefined"
          :aria-describedby="problems.length ? problemsId : undefined"
          :aria-label="label ?? placeholderText"
          :placeholder="chips && chipTexts.length ? undefined : placeholderText"
          :readonly="readonly"
          :disabled="disabled"
          class="m3-query-input absolute inset-0 size-full bg-transparent outline-none placeholder:text-on-surface-variant disabled:cursor-not-allowed"
          v-bind="inputAttrs()"
          @input="onInput"
          @keydown="onKeydown"
          @keyup="onCaretMove"
          @click="onInputClick"
          @select="onCaretMove"
          @scroll="sync"
          @focus="onFocus"
          @compositionstart="composing = true"
          @compositionend="onCompositionEnd"
        >
      </div>
    </div>

    <span :id="problemsId" class="sr-only">{{ problems.join('. ') }}</span>
    <button
      v-if="showProblems && problems.length"
      type="button"
      class="flex shrink-0 cursor-pointer rounded-full p-1 text-error hover:bg-error/8"
      :title="problems.join('\n')"
      :aria-label="problems.join('. ')"
      :disabled="disabled"
      @click="goToProblem"
    >
      <MIcon name="error" :size="iconSize - 2" />
    </button>
    <button
      v-if="clearable && fullText && editable"
      type="button"
      class="-me-1 flex shrink-0 cursor-pointer rounded-full p-1 text-on-surface-variant hover:bg-on-surface/8"
      :aria-label="t.clearSearch"
      @click="clear"
    >
      <MIcon name="close" :size="iconSize - 2" />
    </button>
    <slot name="trailing" />

    <!-- Inside the root, not beside it: one root node, so directives and v-show on the component work -->
    <MPortal>
      <Transition v-bind="DROPDOWN_TRANSITION">
        <div
          v-if="isOpen"
          ref="popupEl"
          class="fixed z-500 overflow-hidden shadow-elevation-2"
          :class="SELECT_PANEL_EXPRESSIVE"
          :style="popup.style.value"
          @mousedown.prevent
        >
          <div :id="listId" ref="listEl" role="listbox" :aria-label="label ?? placeholderText" class="relative max-h-72 overflow-auto py-2">
            <div v-for="g in groups" :key="g.id" role="group" :aria-labelledby="`${uid}-${g.id}`">
              <div :id="`${uid}-${g.id}`" role="presentation" class="px-5 pt-2 pb-1 text-label-medium text-on-surface-variant">{{ g.title }}</div>
              <div
                v-for="(s, i) in g.items"
                :id="optionId(g.from + i)"
                :key="`${s.kind}:${s.insert}`"
                role="option"
                :aria-selected="g.from + i === nav.active.value"
                class="rounded-xs"
                :class="selectOptionClasses({ on: false, highlighted: g.from + i === nav.active.value })"
                @mousemove="nav.active.value !== g.from + i && nav.setActive(g.from + i)"
                @click="pick(s)"
              >
                <slot name="suggestion" :suggestion="s" :active="g.from + i === nav.active.value">
                  <span v-if="s.color" class="mx-1 size-3 shrink-0 rounded-full" :style="{ backgroundColor: colorOf(s.color) }" />
                  <MIcon v-else-if="s.icon" :name="s.icon" :size="20" class="shrink-0 text-on-surface-variant" />
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate">{{ s.label }}</span>
                    <span v-if="s.description" class="truncate text-body-small text-on-surface-variant">{{ s.description }}</span>
                  </span>
                  <!-- What it writes, when the name doesn't say it -->
                  <code
                    v-if="s.kind !== 'recent' && s.kind !== 'saved' && s.insert !== s.label"
                    dir="ltr"
                    class="max-w-1/2 shrink-0 truncate font-mono text-body-small text-on-surface-variant"
                  >{{ s.insert }}</code>
                </slot>
              </div>
            </div>
          </div>
          <div v-if="loading" role="status" class="flex items-center gap-3 px-5 pt-1 pb-3 text-body-medium text-on-surface-variant">
            <MSpinner :size="18" />{{ t.loading }}
          </div>
          <div v-if="groups[0]?.id === 'recent'" class="border-t border-outline-variant p-1">
            <button
              type="button"
              tabindex="-1"
              class="w-full cursor-pointer rounded-md px-4 py-2 text-start text-label-large text-primary hover:bg-primary/8"
              @click="clearRecent"
            >
              {{ t.queryFieldClearRecent }}
            </button>
          </div>
        </div>
      </Transition>
    </MPortal>
  </div>
</template>

<style>
/* Default color, shape, spacing and height in the base layer, so a consumer's bg-*, rounded-*, px-*, gap-* or h-* wins */
@layer base {
  .m3-query-field {
    gap: 12px;
    padding-inline: 16px;
    background-color: var(--color-surface-container-high);
    border-radius: 9999px;
  }
  .m3-query-field-sm { height: 40px; }
  .m3-query-field-md { height: 48px; }
  .m3-query-field-lg { height: 56px; }
  /* Chips wrap: the pill's height is its least, and its corners stay round as it grows */
  .m3-query-field-chips { height: auto; border-radius: 28px; }
  .m3-query-field-chips.m3-query-field-sm { min-height: 40px; border-radius: 20px; }
  .m3-query-field-chips.m3-query-field-md { min-height: 48px; border-radius: 24px; }
  .m3-query-field-chips.m3-query-field-lg { min-height: 56px; }
}

/* Both layers have to break and space letters the same: no kerning or ligatures across the colored pieces */
.m3-query-mirror,
.m3-query-input {
  padding: 0;
  font-kerning: none;
  font-variant-ligatures: none;
}
.m3-query-input {
  color: transparent;
  caret-color: var(--color-primary);
}
/* The letters are in the layer below: the selection has to let them through */
.m3-query-input::selection {
  color: transparent;
  background-color: color-mix(in srgb, var(--color-primary) 30%, transparent);
}
@media (forced-colors: active) {
  .m3-query-input { color: FieldText; }
}

/* Drawn outside the letters' box, so it takes no width */
.m3-query-token {
  border-radius: 4px;
  background-color: color-mix(in srgb, var(--color-primary) 12%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-primary) 12%, transparent);
}
.m3-query-token-bad {
  background-color: color-mix(in srgb, var(--color-error) 10%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-error) 10%, transparent);
  text-decoration: underline wavy var(--color-error);
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}
</style>
