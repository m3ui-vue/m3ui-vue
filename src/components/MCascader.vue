<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A cascading select: nested options picked level by level, one column per level side by side (country, then
 * province, then city), like Ant Design's or Element's Cascader. Not an M3 component (M3 has no cascader): a plus built
 * from M3 pieces, the select family's field, menu look and modal list, with M3's shared-axis slide between levels
 * where they're shown one at a time.
 *
 * v-model is the path of values (`['ar', 'caba', 'palermo']`), or only the last one with `emit-path="false"` (then
 * values should be unique across the tree: the first option with the value wins). With `multiple` it's an array of
 * those, by `checkStrategy`.
 *
 * The docked list shows the levels as columns: the open option of each column (the active path) is highlighted, and
 * an option with children has a chevron toward its column. Where the columns don't fit (a compact window, under 600px;
 * see `levels`) and in `mode="modal"`, it shows one level at a time with a back row, sliding between levels as
 * MMenu's push submenus do (swipe right to go back on touch).
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the trigger.
 *
 * Keyboard (a combobox whose popup is one listbox per level, the focus staying on the field with
 * aria-activedescendant): Up/Down move in the column and show the active option's children in the next one,
 * Right (Enter on a branch) opens the next column and moves into it (loading it first with `loadOptions`), Left goes
 * back to the parent column; right to left the columns and the arrows are mirrored. Home/End, PageUp/PageDown,
 * typing jumps to an option, Enter picks a leaf (with `changeOnSelect` also a branch), Space checks in a multiple
 * choice, Escape closes. With a search box, the arrows move through the matching paths.
 *
 * Why listboxes and not a tree: on screen every level is its own list, and a WAI-ARIA tree reads its children right
 * after their parent, which the columns don't do (the children of "Argentina" sit in another column after every
 * country). Each column is a `listbox` named after the option it opened, and each option says whether it's selected
 * (single: the active path; multiple: `aria-checked`, `mixed` for a partly checked branch).
 *
 * @slot option An option's label in a column, instead of its text. Props: `option`, `level`
 * @slot no-results Custom content shown in the list when no path matches the search (or there are no options)
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 * @event update:modelValue Emitted with the new value: the picked option's path of values (or its value with
 *   `emit-path="false"`; `null` when cleared), or with `multiple` the array of them `checkStrategy` describes
 * @event change Emitted with the new value and the options behind it (the picked option's path of options, or with
 *   `multiple` one path per value)
 * @event load Emitted with an option and the children `loadOptions` gave it
 * @event blur Emitted when the focus leaves the field and its list is closed
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import MSelectChips from './_MSelectChips.vue'
import MCascaderOption from './_MCascaderOption.vue'
import MIcon from './MIcon.vue'
import MFieldShell from './_MFieldShell.vue'
import { Transition, computed, h, nextTick, ref, useSlots, watch, watchEffect, type FunctionalComponent, type Ref, type VNode } from 'vue'
import { SELECT_PANEL_EXPRESSIVE, SELECT_PANEL_STANDARD } from '../composables/_selectMenuStyle'
import { sameValue, useSelectField, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { useListboxNav } from '../composables/_useListboxNav'
import { useMenuNav } from '../composables/_useMenuNav'
import { isRtl, logicalKey } from '../composables/_rtl'
import { POPUP_MARGIN, safeX } from '../composables/_popupPosition'
import { widthSizeClass } from '../composables/useWindowSizeClass'
import { checkStateOf, checkedKeys, toggleChecked, type TreeCheckStrategy } from '../composables/_treeCheck'
import {
  FIELD_ICON_BOX, FIELD_TRAILING, FIELD_TRAILING_TOP, FIELD_VALUE, chipFieldPadding, vOverflowTitle, type FieldEndInset,
} from '../composables/_fieldLayout'

/** An option's value: unique among its siblings (and across the tree with `emit-path="false"`) */
export type CascaderValue = string | number

/** An option of MCascader's `options` */
export interface CascaderOption {
  /** What the path in v-model holds for it */
  value: CascaderValue
  /** Text shown in its column, the field and the chips */
  label: string
  /** The options of the next level */
  children?: CascaderOption[]
  /** Can't be picked, checked or opened */
  disabled?: boolean
  /** Material Symbol shown before the label */
  icon?: string
  /** With `loadOptions`: this option has no children to load (no chevron) */
  leaf?: boolean
}

/**
 * Which values a multiple choice puts in v-model when a whole branch is checked: `'child'` only the checked leaves
 * (the default), `'parent'` the branch alone in place of its descendants, `'all'` every checked option. A partly
 * checked branch is never in the model; reading the model, a branch checks everything under it
 */
export type CascaderCheckStrategy = TreeCheckStrategy

/** v-model: a path, a value, an array of paths or of values (by `emitPath` and `multiple`), or `null` */
export type CascaderModel = CascaderValue | CascaderValue[] | CascaderValue[][] | null

// Root is a fragment (field + a sibling Teleport for the list): the consumer's attrs go on the field
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<SelectFieldBaseProps & {
    /** The picked option's path of values (v-model), its value with `emit-path="false"`, or with `multiple` an array of those */
    modelValue: CascaderModel | undefined
    /** The options: nested `CascaderOption`s (`{ value, label, children?, disabled?, icon?, leaf? }`) */
    options: CascaderOption[]
    /** v-model holds the whole path of values; `false` for only the picked option's value */
    emitPath?: boolean
    /** Between the labels of a path, in the field, the chips and the search results */
    separator?: string
    /** The field shows the whole path of labels; `false` for only the picked option's */
    showAllLevels?: boolean
    /** Any level can be picked, not only a leaf: a click on a branch picks it and opens its column (single choice) */
    changeOnSelect?: boolean
    /** What opens a branch's column: a click (default) or hovering it with a mouse */
    expandTrigger?: 'click' | 'hover'
    /** Check several options (a checkbox in each row, tri-state branches); v-model is an array */
    multiple?: boolean
    /** With `multiple`: which values a fully checked branch puts in v-model; see `CascaderCheckStrategy` */
    checkStrategy?: CascaderCheckStrategy
    /** Max visible chips before "+N" (`multiple`) */
    maxChips?: number
    /** A search box in the list: typing lists every matching path ("Argentina / CABA / Palermo", the match in bold) */
    searchable?: boolean
    /** Placeholder of the search box — defaults to the current locale's string */
    searchPlaceholder?: string
    /** Whether a path matches the search; default: one of its labels contains the text, ignoring case */
    filter?: (path: CascaderOption[], query: string) => boolean
    /**
     * Loads an option's children when its column is first opened (a spinner shows meanwhile). An option without
     * `children` can load some unless it's `leaf`; resolving to `[]` makes it a leaf. Options not loaded yet aren't searched
     */
    loadOptions?: (option: CascaderOption) => Promise<CascaderOption[]>
    /**
     * How the docked list shows the levels: `'columns'` side by side, `'single'` one at a time with a back row, or
     * `'auto'` (default): columns, one at a time in a compact window (under 600px). `mode="modal"` always shows one at a time
     */
    levels?: 'auto' | 'columns' | 'single'
  }>(),
  {
    tonal: () => globalDefault('MCascader', 'tonal', false),
    modelValue: undefined,
    variant: 'filled',
    mode: 'docked',
    expressiveMenu: () => globalDefault('MCascader', 'expressiveMenu', true),
    disabled: false,
    required: false,
    clearable: false,
    emitPath: true,
    separator: ' / ',
    showAllLevels: true,
    changeOnSelect: false,
    expandTrigger: 'click',
    multiple: false,
    checkStrategy: 'child',
    maxChips: 3,
    searchable: false,
    filter: undefined,
    loadOptions: undefined,
    levels: 'auto',
  },
)

const emit = defineEmits<{
  blur: []
  'update:modelValue': [CascaderModel]
  change: [value: CascaderModel, selectedOptions: CascaderOption[] | CascaderOption[][]]
  load: [option: CascaderOption, children: CascaderOption[]]
}>()

defineSlots<{
  option?(props: { option: CascaderOption; level: number }): unknown
  'no-results'?(): unknown
  leading?(): unknown
}>()

const {
  validation, isDisabled, hasError, errorMessage, messageId, locale, id, rootAttrs, inputAttrs, controlId, describedBy,
  listId, open, modalOpen, expanded: isOpenAny, layer, rootEl, fieldEl, dropdownEl, dropPos, place, onFocusOut,
} = useSelectField(props, {
  setValue: (v) => emit('update:modelValue', v as CascaderModel),
  control: () => fieldEl.value?.querySelector<HTMLElement>('[tabindex]'),
  validationEl: () => fieldEl.value,
  close: () => close(),
  onBlur: () => emit('blur'),
  // Columns: as wide as they are (at least the field, at most the window); one level at a time: the field's width
  width: (rect) => {
    if (singleLevel.value || searching.value) return rect.width
    const [lo, hi] = safeX()
    return Math.min(Math.max(rect.width, columnsRow.value?.offsetWidth ?? 0), hi - lo - 2 * POPUP_MARGIN)
  },
})

const labelId = `${id}-label`
const focused = ref(false)
const highlighted = computed(() => isOpenAny.value || focused.value)
const query = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const triggerEl = ref<HTMLElement | null>(null)
const columnsRow = ref<HTMLElement | null>(null)
const columnsScroller = ref<HTMLElement | null>(null)
const resultsEl = ref<HTMLElement | null>(null)

// ── The options, indexed ───────────────────────────────────────────────────

interface NodeInfo {
  /** Its path of values, as a string (values are unique among siblings, so this is unique in the tree) */
  key: string
  option: CascaderOption
  /** The values from the root to it */
  path: CascaderValue[]
  /** The options from the root to it */
  options: CascaderOption[]
  /** Its column: 0 for the roots */
  level: number
  /** Its children's keys, as known now (given, or loaded) */
  kids: string[] | undefined
  /** Disabled itself or under a disabled option */
  disabled: boolean
  /** The leaves under it (itself for a leaf, or a branch still to load): what its checkbox is made of */
  leaves: string[]
}

const keyOf = (path: readonly CascaderValue[]) => JSON.stringify(path)

// Children loaded by `loadOptions`, by the option's key (an option's own `children` win once the consumer sets them)
const loaded = ref(new Map<string, CascaderOption[]>())
const loading = ref(new Set<string>())

const tree = computed(() => {
  const map = new Map<string, NodeInfo>()
  const order: string[] = []
  // `emit-path="false"`: a value finds the first option that has it
  const byValue = new Map<CascaderValue, string>()
  const walk = (opts: CascaderOption[], above: NodeInfo | null): NodeInfo[] =>
    opts.map((option) => {
      const path = above ? [...above.path, option.value] : [option.value]
      const key = keyOf(path)
      const info: NodeInfo = {
        key, option, path, options: above ? [...above.options, option] : [option], level: path.length - 1,
        kids: undefined, disabled: !!above?.disabled || !!option.disabled, leaves: [],
      }
      map.set(key, info)
      order.push(key)
      if (!byValue.has(option.value)) byValue.set(option.value, key)
      const children = option.children ?? loaded.value.get(key)
      if (children) {
        const kids = walk(children, info)
        info.kids = kids.map((k) => k.key)
        info.leaves = kids.length ? kids.flatMap((k) => k.leaves) : [key]
      } else {
        info.leaves = [key]
      }
      return info
    })
  const roots = walk(props.options, null).map((r) => r.key)
  return { map, order, roots, byValue }
})
const nodeOf = (k: string | undefined) => (k === undefined ? undefined : tree.value.map.get(k))

const canLoad = (info: NodeInfo) =>
  !!props.loadOptions && !info.option.leaf && info.option.children === undefined && !loaded.value.has(info.key)
const isBranch = (info: NodeInfo) => !!info.kids?.length || canLoad(info)
/** The keys from the root to it */
const pathKeys = (info: NodeInfo) => info.path.map((_, i) => keyOf(info.path.slice(0, i + 1)))

async function load(info: NodeInfo) {
  if (loading.value.has(info.key)) return
  loading.value = new Set(loading.value).add(info.key)
  try {
    const kids = await props.loadOptions!(info.option)
    loaded.value = new Map(loaded.value).set(info.key, kids)
    emit('load', info.option, kids)
  } finally {
    const next = new Set(loading.value)
    next.delete(info.key)
    loading.value = next
  }
}

// ── Value ──────────────────────────────────────────────────────────────────

/** The model as a list of entries: one path (or value) per picked option */
const entries = computed<unknown[]>(() => {
  const v = props.modelValue
  if (props.multiple) return Array.isArray(v) ? v : v == null ? [] : [v]
  if (v == null || v === '') return []
  if (props.emitPath) return Array.isArray(v) && v.length ? [v] : []
  return [v]
})

function resolve(entry: unknown): string | undefined {
  if (props.emitPath) {
    if (!Array.isArray(entry)) return undefined
    const k = keyOf(entry as CascaderValue[])
    return tree.value.map.has(k) ? k : undefined
  }
  return tree.value.byValue.get(entry as CascaderValue)
}

const hasValue = computed(() => entries.value.length > 0)
const selectedKey = computed(() => (props.multiple ? undefined : resolve(entries.value[0])))
/** The checked leaves: an entry that's a branch checks everything under it */
const checked = computed(() => {
  const set = new Set<string>()
  if (!props.multiple) return set
  for (const e of entries.value) nodeOf(resolve(e))?.leaves.forEach((l) => set.add(l))
  return set
})
// Entries the tree doesn't know (yet: under an option not loaded): kept as they are
const unknownEntries = computed(() => entries.value.filter((e) => resolve(e) === undefined))

const valueOf = (info: NodeInfo): CascaderValue | CascaderValue[] => (props.emitPath ? [...info.path] : info.option.value)
const textOf = (info: NodeInfo) => (props.showAllLevels ? info.options.map((o) => o.label).join(props.separator) : info.option.label)

function labelOfEntry(entry: unknown) {
  const info = nodeOf(resolve(entry))
  if (info) return textOf(info)
  return Array.isArray(entry) ? entry.join(props.separator) : String(entry)
}
const selectedLabel = computed(() => (hasValue.value ? labelOfEntry(entries.value[0]) : ''))

function pickSingle(info: NodeInfo) {
  if (info.disabled) return
  const v = valueOf(info)
  emit('update:modelValue', v)
  emit('change', v, info.options)
}

function emitChecked(leaves: Set<string>) {
  const keys = checkedKeys(tree.value.roots, tree.value.order, nodeOf, leaves, props.checkStrategy)
  const infos = keys.map((k) => tree.value.map.get(k)!)
  const value = [...infos.map(valueOf), ...unknownEntries.value] as CascaderModel
  emit('update:modelValue', value)
  emit('change', value, infos.map((i) => i.options))
}

function toggleCheck(info: NodeInfo) {
  const next = toggleChecked(info, checked.value, nodeOf)
  if (next) emitChecked(next)
}

function removeChip(entry: unknown) {
  if (isDisabled.value) return
  const info = nodeOf(resolve(entry))
  if (info) {
    // Every leaf under it, disabled ones too: the chip is what the user removes
    const next = new Set(checked.value)
    info.leaves.forEach((l) => next.delete(l))
    emitChecked(next)
  } else {
    emit('update:modelValue', entries.value.filter((e) => !sameValue(e, entry)) as CascaderModel)
  }
}

function clear() {
  emit('update:modelValue', props.multiple ? [] : null)
  emit('change', props.multiple ? [] : null, [])
  close()
}

// ── Columns and the active path ────────────────────────────────────────────

/** The open option of each column, from the roots: the active path */
const activePath = ref<string[]>([])
/** The column the keyboard is in */
const focusLevel = ref(0)

/** The columns: the roots, then the children of each option on the active path that has some */
const columns = computed(() => {
  const cols: string[][] = [tree.value.roots]
  for (const k of activePath.value) {
    const kids = nodeOf(k)?.kids
    if (!kids?.length) break
    cols.push(kids)
  }
  return cols
})

// One level at a time: in a compact window (decided as it opens) or a modal list
const compact = ref(false)
const singleLevel = computed(() =>
  props.mode === 'modal' || props.levels === 'single' || (props.levels === 'auto' && compact.value))

// The levels shown one at a time: MMenu's push navigation (shared axis X, the height on a spring, swipe back)
const { navStack, navBox, navSlideEnter, navSlideLeave, pushNav, popNav, resetNav, onNavPointerDown } = useMenuNav(() => {})
const depth = computed(() => navStack.value.length)

const colId = (level: number) => `${listId}-col-${level}`
const optId = (level: number, i: number) => `${listId}-${level}-${i}`
const resultId = (i: number) => `${listId}-r-${i}`
const colLabel = (level: number) => (level === 0 ? props.label || props.placeholder : nodeOf(activePath.value[level - 1])?.option.label)

// ── Search ─────────────────────────────────────────────────────────────────

const searching = computed(() => props.searchable && query.value.trim() !== '')

/** The text in pieces, every occurrence of the query marked */
function marked(text: string, q: string): { text: string; mark?: boolean }[] {
  const lower = text.toLocaleLowerCase()
  const out: { text: string; mark?: boolean }[] = []
  let at = 0
  for (let i = lower.indexOf(q); q && i >= 0; i = lower.indexOf(q, i + q.length)) {
    if (i > at) out.push({ text: text.slice(at, i) })
    out.push({ text: text.slice(i, i + q.length), mark: true })
    at = i + q.length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}

/** The matching full paths: leaves (any option with `changeOnSelect`), in tree order */
const results = computed(() => {
  if (!searching.value) return []
  const q = query.value.trim()
  const ql = q.toLocaleLowerCase()
  const out: { info: NodeInfo; text: string; segments: { text: string; mark?: boolean }[] }[] = []
  for (const k of tree.value.order) {
    const info = tree.value.map.get(k)!
    if (isBranch(info) && !(props.changeOnSelect && !props.multiple)) continue
    const hit = props.filter ? props.filter(info.options, q) : info.options.some((o) => o.label.toLocaleLowerCase().includes(ql))
    if (!hit) continue
    const segments = info.options.flatMap((o, i) => [
      ...(i ? [{ text: props.separator }] : []),
      ...marked(o.label, ql),
    ])
    out.push({ info, text: info.options.map((o) => o.label).join(props.separator), segments })
  }
  return out
})

// ── Keyboard ───────────────────────────────────────────────────────────────

const docked = computed(() => props.mode === 'docked')
// The element that scrolls the active option: the column the keyboard is in, the level on screen, or the results
const navListEl = {
  get value(): HTMLElement | null {
    if (searching.value) return docked.value ? resultsEl.value : navBox.value ?? null
    if (singleLevel.value) return navBox.value ?? null
    return document.getElementById(colId(focusLevel.value))?.parentElement ?? null
  },
}

// The select family's listbox keyboard over the column the keyboard is in (or the search results): Up/Down,
// Home/End, PageUp/PageDown, typeahead, Enter and Space, Tab. Left/Right between columns are ours (onListKeydown)
const nav = useListboxNav({
  options: () => searching.value
    ? results.value.map((r) => ({ label: r.text, disabled: r.info.disabled }))
    : (columns.value[focusLevel.value] ?? []).map((k) => ({ label: nodeOf(k)!.option.label, disabled: nodeOf(k)!.disabled })),
  isOpen: () => isOpenAny.value,
  open: () => { openDropdown() },
  close: () => close(),
  selected: () => (searching.value ? -1 : (columns.value[focusLevel.value] ?? []).indexOf(activePath.value[focusLevel.value]!)),
  pick: (i) => {
    if (searching.value) pickResult(results.value[i]?.info)
    else activate(nodeOf(columns.value[focusLevel.value]?.[i]), true)
  },
  listEl: navListEl as unknown as Ref<HTMLElement | null>,
  optionId: (i) => (searching.value ? resultId(i) : optId(focusLevel.value, i)),
  get multiple() { return props.multiple },
  get editable() { return props.searchable && props.mode === 'docked' },
})

// The keyboard moving in a column moves the active path: the next column shows the active option's children
// (a disabled option stays closed)
function followActive(level: number, i: number) {
  const k = columns.value[level]?.[i]
  if (k && !nodeOf(k)!.disabled && activePath.value[level] !== k) activePath.value = [...activePath.value.slice(0, level), k]
}
watch(() => nav.active.value, (i) => { if (!searching.value && i >= 0) followActive(focusLevel.value, i) })

/** Puts the keyboard in a column, on the option at this index (-1: none) */
function focusColumn(level: number, index: number, fromKeyboard: boolean) {
  focusLevel.value = level
  nav.active.value = index
  nav.fromKeyboard.value = fromKeyboard && index >= 0
  if (index < 0) return
  followActive(level, index)
  nextTick(() => scrollToOption(optId(level, index)))
}

// Scrolls only its column (scrollIntoView would also scroll the page under a fixed popup)
function scrollToOption(optionId: string) {
  const el = document.getElementById(optionId)
  const list = el?.offsetParent as HTMLElement | null
  if (!el || !list) return
  const top = el.offsetTop
  const bottom = top + el.offsetHeight
  if (top < list.scrollTop) list.scrollTop = top
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
}

const firstEnabled = (keys: string[]) => keys.findIndex((k) => !nodeOf(k)!.disabled)

// Going in or back one level at a time: the column on screen is the one the keyboard is in
let levelByKey = false
watch(() => navStack.value.length, (n, before) => {
  if (!singleLevel.value) return
  const byKey = levelByKey
  levelByKey = false
  if (n > before) {
    focusColumn(n, byKey ? firstEnabled(columns.value[n] ?? []) : -1, byKey)
  } else {
    activePath.value = activePath.value.slice(0, n + 1)
    focusColumn(n, (columns.value[n] ?? []).indexOf(activePath.value[n]!), byKey)
  }
})

/** Opens a branch's column (loading it first): from the keyboard, moving into it */
async function openBranch(info: NodeInfo, byKey: boolean) {
  const level = info.level
  activePath.value = [...activePath.value.slice(0, level), info.key]
  if (canLoad(info)) {
    await load(info)
    // Closed, or moved on to another option, meanwhile
    if (!isOpenAny.value || activePath.value[level] !== info.key) return
  }
  const kids = nodeOf(info.key)?.kids
  if (!kids?.length) return
  if (singleLevel.value) {
    if (depth.value !== level) return
    levelByKey = byKey
    pushNav({})
  } else if (byKey) {
    focusColumn(level + 1, firstEnabled(kids), true)
  }
}

/** Back to the parent column */
function goBack(byKey: boolean) {
  const level = focusLevel.value
  if (level === 0) return
  if (singleLevel.value) {
    levelByKey = byKey
    popNav()
    return
  }
  activePath.value = activePath.value.slice(0, level)
  focusColumn(level - 1, (columns.value[level - 1] ?? []).indexOf(activePath.value[level - 1]!), byKey)
}

/** A click on an option, or Enter / Space on it */
function activate(info: NodeInfo | undefined, byKey: boolean) {
  if (!info || info.disabled) return
  if (props.multiple) {
    if (isBranch(info)) openBranch(info, byKey)
    else {
      activePath.value = [...activePath.value.slice(0, info.level), info.key]
      toggleCheck(info)
    }
    return
  }
  if (isBranch(info)) {
    if (props.changeOnSelect) pickSingle(info)
    openBranch(info, byKey)
    return
  }
  activePath.value = [...activePath.value.slice(0, info.level), info.key]
  pickSingle(info)
  close()
}

function pickResult(info: NodeInfo | undefined) {
  if (!info || info.disabled) return
  if (props.multiple) { toggleCheck(info); return }
  pickSingle(info)
  close()
}

function onOptionClick(k: string) {
  const info = nodeOf(k)
  if (!info || info.disabled) return
  focusColumn(info.level, (columns.value[info.level] ?? []).indexOf(k), false)
  activate(info, false)
}

// expandTrigger="hover": a mouse over a branch opens its column, over a leaf closes the deeper ones
function onOptionEnter(k: string, e: PointerEvent) {
  if (props.expandTrigger !== 'hover' || singleLevel.value || e.pointerType === 'touch') return
  const info = nodeOf(k)
  if (!info || info.disabled) return
  focusColumn(info.level, (columns.value[info.level] ?? []).indexOf(k), false)
  if (isBranch(info)) openBranch(info, false)
  else activePath.value = activePath.value.slice(0, info.level)
}

/** Keys while the list is open (from the field, the search box or the modal list) */
function onListKeydown(e: KeyboardEvent) {
  if (isOpenAny.value && !searching.value) {
    const key = logicalKey(e, rootEl.value)
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
    const editable = props.searchable && docked.value
    const i = nav.active.value
    const info = i >= 0 ? nodeOf(columns.value[focusLevel.value]?.[i]) : undefined
    if (plain && (key === 'ArrowRight' || key === 'ArrowLeft')) {
      // In the search box, Left/Right move its caret until an arrow has made an option active
      if (editable && (!nav.fromKeyboard.value || i < 0)) return
      e.preventDefault()
      if (key === 'ArrowLeft') goBack(true)
      else if (info && !info.disabled && isBranch(info)) openBranch(info, true)
      return
    }
    // A multiple choice: Space checks (a branch too), Enter opens a branch
    if (props.multiple && e.key === ' ' && plain && !editable && info) {
      e.preventDefault()
      toggleCheck(info)
      return
    }
  }
  nav.onKeydown(e)
}

function onTriggerKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Used to close the list: keep it from also closing a dialog around the select
    if (isOpenAny.value) e.stopPropagation()
    close()
    return
  }
  // Keys on a chip's remove button are the chip's
  if (e.target !== e.currentTarget || isDisabled.value) return
  if (props.mode === 'modal' || (open.value && props.searchable)) {
    if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowDown' && e.altKey)) {
      e.preventDefault()
      if (isOpenAny.value) close(); else openDropdown()
    }
    return
  }
  // Closed, a key opens it on the selected option: the keyboard's column is set up first
  if (!isOpenAny.value) prepare()
  onListKeydown(e)
}

// ── Open / close ───────────────────────────────────────────────────────────

/** Where it opens: on the selected option (the first checked one), its column on screen */
function prepare() {
  query.value = ''
  compact.value = typeof window !== 'undefined' && widthSizeClass(window.innerWidth) === 'compact'
  const start = nodeOf(props.multiple ? resolve(entries.value[0]) : selectedKey.value)
  activePath.value = start ? pathKeys(start) : []
  focusLevel.value = start?.level ?? 0
  resetNav()
  if (singleLevel.value) navStack.value = Array.from({ length: focusLevel.value }, () => ({}))
}

async function openDropdown() {
  if (isDisabled.value) return
  prepare()
  if (props.mode === 'modal') {
    modalOpen.value = true
    await nextTick()
    navBox.value?.focus()
    return
  }
  open.value = true
  if (props.searchable) {
    await nextTick()
    searchInput.value?.focus()
  }
}

function close() {
  // Closing from inside the list gives the focus back to the field, not to the page
  const inList = dropdownEl.value?.contains(document.activeElement) || navBox.value?.contains(document.activeElement)
  open.value = false
  modalOpen.value = false
  query.value = ''
  if (inList) triggerEl.value?.focus()
}

// A column came or went, or the list changed size: place the dropdown again (its width follows the columns), and
// show the newest column
watch(() => [columns.value.length, searching.value, results.value.length, depth.value], () => {
  if (!open.value) return
  nextTick(() => {
    place()
    const sc = columnsScroller.value
    if (sc && !singleLevel.value) sc.scrollLeft = isRtl(sc) ? -sc.scrollWidth : sc.scrollWidth
  })
})
// A new search starts with nothing active; back from one, the keyboard is in its column again
watch(searching, (s) => {
  if (s) nav.setActive(-1)
  else focusColumn(focusLevel.value, (columns.value[focusLevel.value] ?? []).indexOf(activePath.value[focusLevel.value]!), false)
})
watch(query, () => { if (searching.value) nav.setActive(-1) })

// ── Rendering the options ──────────────────────────────────────────────────

const slots = useSlots()

const OptionRow: FunctionalComponent<{ k: string; index: number }> = (p) => {
  const info = nodeOf(p.k)
  if (!info) return null
  const level = info.level
  const check = props.multiple ? checkStateOf(info, checked.value) : 'off'
  const inPath = activePath.value[level] === info.key
  const selected = !props.multiple && selectedKey.value === info.key
  const active = nav.fromKeyboard.value && !searching.value && focusLevel.value === level && nav.active.value === p.index
  return h(MCascaderOption, {
    id: optId(level, p.index),
    role: 'option',
    'aria-selected': props.multiple ? check === 'on' : inPath,
    'aria-checked': props.multiple ? (check === 'mixed' ? 'mixed' : check === 'on') : undefined,
    'aria-disabled': info.disabled || undefined,
    label: info.option.label,
    icon: info.option.icon,
    branch: isBranch(info),
    loading: loading.value.has(info.key),
    multiple: props.multiple,
    check,
    selected,
    inPath,
    disabled: info.disabled,
    active,
    expressive: props.expressiveMenu,
    loadingLabel: locale.loading,
    onClick: () => onOptionClick(info.key),
    onPointerenter: (e: PointerEvent) => onOptionEnter(info.key, e),
    onCheck: () => toggleCheck(info),
  }, slots.option ? { default: () => slots.option!({ option: info.option, level }) } : undefined)
}
OptionRow.props = ['k', 'index']

const listPad = computed(() => (props.expressiveMenu ? 'py-2' : 'py-1'))

const Column: FunctionalComponent<{ level: number }> = (p) =>
  h('div', {
    id: colId(p.level),
    role: 'listbox',
    'aria-label': colLabel(p.level),
    'aria-multiselectable': props.multiple || undefined,
    class: ['flex flex-col', listPad.value],
  }, (columns.value[p.level] ?? []).map((k, i) => h(OptionRow, { key: k, k, index: i })))
Column.props = ['level']

// One level at a time: the level on screen, under a back row to its parent's level once in
const Levels: FunctionalComponent = () => {
  const d = depth.value
  const parent = d > 0 ? nodeOf(activePath.value[d - 1]) : undefined
  return h(Transition, { css: false, onEnter: navSlideEnter, onLeave: navSlideLeave }, () => h('div', { key: d, 'data-menu-level': d }, [
    parent
      ? h('button', {
          type: 'button',
          tabindex: -1,
          class: 'flex min-h-12 w-full items-center gap-3 px-3 py-2 text-start text-label-large font-medium text-on-surface-variant outline-none transition-colors hover:bg-on-surface/8',
          onMousedown: (e: MouseEvent) => e.preventDefault(),
          onClick: () => goBack(false),
        }, [h(MIcon, { name: 'arrow_back', size: 24, class: 'shrink-0' }), h('span', { class: 'flex-1 truncate' }, parent.option.label)])
      : null,
    parent ? h('hr', { class: 'mb-1 border-outline-variant' }) : null,
    h(Column, { level: d }),
  ]))
}

const Results: FunctionalComponent = () => {
  const rows: VNode[] = results.value.map((r, i) => {
    const check = props.multiple ? checkStateOf(r.info, checked.value) : 'off'
    const selected = !props.multiple && selectedKey.value === r.info.key
    return h(MCascaderOption, {
      key: r.info.key,
      id: resultId(i),
      role: 'option',
      'aria-selected': props.multiple ? check === 'on' : selected,
      'aria-checked': props.multiple ? check === 'on' : undefined,
      'aria-disabled': r.info.disabled || undefined,
      label: r.text,
      segments: r.segments,
      icon: r.info.option.icon,
      branch: false,
      loading: false,
      multiple: props.multiple,
      check,
      selected,
      inPath: false,
      disabled: r.info.disabled,
      active: nav.fromKeyboard.value && nav.active.value === i,
      expressive: props.expressiveMenu,
      loadingLabel: locale.loading,
      onClick: () => { nav.setActive(i); pickResult(r.info) },
      onCheck: () => toggleCheck(r.info),
    })
  })
  return h('div', {
    role: 'listbox',
    'aria-label': props.searchPlaceholder ?? locale.search,
    'aria-multiselectable': props.multiple || undefined,
    class: ['flex flex-col', listPad.value],
  }, rows)
}

const isEmpty = computed(() => (searching.value ? !results.value.length : !props.options.length))

// ── Field layout ───────────────────────────────────────────────────────────

const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-25' : 'end-13'))
const triggerClasses = computed(() => [
  props.multiple
    ? 'flex min-h-[56px] w-full min-w-0 items-center gap-1.5 flex-wrap'
    : 'flex h-14 w-full min-w-0 items-center text-body-large',
  'outline-none transition-[border-color,box-shadow] duration-150',
  isDisabled.value ? 'cursor-not-allowed' : 'cursor-pointer',
].join(' '))
const shellPadding = computed(() =>
  props.multiple
    ? chipFieldPadding(hasValue.value || highlighted.value || !!props.labelAlwaysMinimized)
    : { outlined: '', filled: 'pt-6 pb-2' },
)

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})

const shellRef = ref<InstanceType<typeof MFieldShell> | null>(null)
watchEffect(() => {
  rootEl.value = shellRef.value?.root ?? null
  fieldEl.value = shellRef.value?.field ?? null
}, { flush: 'sync' })
</script>

<template>
  <MFieldShell
    ref="shellRef"
    v-bind="rootAttrs()"
    :variant="variant"
    :tonal="tonal"
    :label-position="labelPosition"
    :label-always-minimized="labelAlwaysMinimized"
    :label-alignment="labelAlignment"
    :label-expanded-alignment="labelExpandedAlignment"
    :label="label"
    :required="required"
    :label-id="labelId"
    :input-id="controlId()"
    :leading-icon="leadingIcon"
    :leading-icon-filled="leadingIconFilled"
    :disabled="isDisabled"
    :error="hasError"
    :right-inset="rightInset"
    :field-bg="fieldBg"
    :floated="hasValue || highlighted"
    :label-active="highlighted"
    :box-active="highlighted"
    :has-message="!!(errorMessage || hint)"
    :padding="shellPadding"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle }">
      <div
        v-bind="inputAttrs()"
        :id="controlId()"
        ref="triggerEl"
        :tabindex="isDisabled ? -1 : 0"
        :role="searchable && mode === 'docked' ? 'button' : 'combobox'"
        aria-haspopup="listbox"
        :aria-expanded="open || modalOpen"
        :aria-controls="open || modalOpen ? listId : undefined"
        :aria-activedescendant="!searchable && mode === 'docked' ? nav.activeId.value : undefined"
        :aria-labelledby="label ? labelId : undefined"
        :aria-describedby="describedBy()"
        :aria-required="required || undefined"
        :aria-invalid="hasError || undefined"
        :aria-disabled="isDisabled"
        :class="[triggerClasses, boxClass]"
        :style="boxStyle"
        @click="open || modalOpen ? close() : openDropdown()"
        @keydown="onTriggerKeydown"
        @focus="focused = true"
        @blur="focused = false"
      >
        <template v-if="multiple">
          <MSelectChips v-if="hasValue" :values="entries" :label-of="labelOfEntry" :max="maxChips" :disabled="isDisabled" @remove="removeChip" />
          <span v-else-if="!open" :class="[FIELD_VALUE, 'text-body-large text-on-surface-variant opacity-0']">{{ placeholder }}</span>
        </template>
        <span v-else-if="hasValue" v-overflow-title :class="[FIELD_VALUE, isDisabled ? 'text-on-surface/38' : 'text-on-surface']">{{ selectedLabel }}</span>
      </div>
    </template>

    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <div :class="multiple ? FIELD_TRAILING_TOP : FIELD_TRAILING">
        <span v-if="clearable && hasValue && !isDisabled" :class="FIELD_ICON_BOX">
          <button
            :aria-label="locale.clear"
            type="button"
            class="pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
            @click.stop="clear"
          >
            <MIcon name="close" :size="18" />
          </button>
        </span>
        <span :class="FIELD_ICON_BOX">
          <MIcon
            name="arrow_drop_down"
            :size="24"
            class="transition-transform duration-200"
            :class="[open || modalOpen ? 'rotate-180' : '', isDisabled ? 'text-on-surface/38' : 'text-on-surface-variant']"
          />
        </span>
      </div>
    </template>

    <template #after>
      <p v-if="errorMessage" :id="messageId" role="alert" class="px-4 text-body-small text-error">{{ errorMessage }}</p>
      <p v-else-if="hint" :id="messageId" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
    </template>
  </MFieldShell>

  <MPortal>
    <!-- Docked dropdown -->
    <Transition
      enter-active-class="transition-[opacity,transform] duration-150"
      enter-from-class="opacity-0 -translate-y-1 scale-[0.98]"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition-[opacity,transform] duration-100"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 -translate-y-1 scale-[0.98]"
    >
      <div
        v-if="open && mode === 'docked'"
        :id="listId"
        ref="dropdownEl"
        class="fixed z-500 flex flex-col overflow-hidden shadow-elevation-2"
        :class="expressiveMenu ? SELECT_PANEL_EXPRESSIVE : SELECT_PANEL_STANDARD"
        :style="dropPos"
      >
        <div v-if="searchable" class="shrink-0 px-3 pt-2" :class="searching || !singleLevel ? 'pb-2' : ''">
          <div class="flex items-center gap-2 rounded-full bg-surface-container-high px-3 py-1.5">
            <MIcon name="search" :size="16" class="shrink-0 text-on-surface-variant" />
            <input
              ref="searchInput"
              v-model="query"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-haspopup="listbox"
              aria-autocomplete="list"
              :aria-controls="listId"
              :aria-activedescendant="nav.activeId.value"
              :aria-label="searchPlaceholder ?? locale.search"
              :placeholder="searchPlaceholder ?? locale.search"
              class="w-full bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant"
              @keydown="onListKeydown"
            />
          </div>
        </div>

        <!-- mousedown kept from moving the focus off the field (or the search box): the keyboard goes on from there -->
        <div v-if="searching" ref="resultsEl" class="relative max-h-72 overflow-y-auto overscroll-contain" @mousedown.prevent>
          <Results />
        </div>
        <div
          v-else-if="singleLevel"
          ref="navBox"
          class="relative max-h-80 overflow-x-hidden overflow-y-auto overscroll-contain"
          :style="{ touchAction: depth ? 'pan-y' : undefined }"
          @pointerdown="onNavPointerDown"
          @mousedown.prevent
        >
          <Levels />
        </div>
        <div v-else ref="columnsScroller" class="overflow-x-auto overscroll-contain" @mousedown.prevent>
          <div ref="columnsRow" class="flex w-max">
            <!-- relative: an option's offsetTop (scrolling the active one into view) is measured from its column -->
            <div
              v-for="(_, level) in columns"
              :key="level === 0 ? 'root' : activePath[level - 1]"
              class="relative max-h-80 min-w-40 max-w-70 overflow-y-auto overscroll-contain"
              :class="level > 0 ? 'border-s border-outline-variant' : ''"
            >
              <Column :level="level" />
            </div>
          </div>
        </div>
        <slot v-if="isEmpty" name="no-results">
          <p class="px-4 py-3 text-center text-body-small text-on-surface-variant">{{ noResultsText ?? locale.noResults }}</p>
        </slot>
      </div>
    </Transition>

    <!-- Modal: one level at a time -->
    <MSelectModal
      :open="modalOpen && mode === 'modal'"
      :title="label || placeholder"
      :layer="layer"
      :close-label="locale.close"
      :search="searchable ? query : undefined"
      :search-placeholder="searchPlaceholder ?? locale.search"
      @update:search="query = $event"
      @close="close"
    >
      <template #default="{ titleId }">
        <!-- A group holding the level's listbox: the focus stays here while the levels slide in and out -->
        <div
          :id="listId"
          ref="navBox"
          role="group"
          tabindex="0"
          :aria-labelledby="titleId"
          :aria-activedescendant="nav.activeId.value"
          class="relative flex-1 overflow-x-hidden overflow-y-auto outline-none"
          :style="{ touchAction: depth && !searching ? 'pan-y' : undefined }"
          @pointerdown="onNavPointerDown"
          @keydown="onListKeydown"
        >
          <Results v-if="searching" />
          <Levels v-else />
        </div>
        <p v-if="isEmpty" class="px-6 py-4 text-center text-body-medium text-on-surface-variant">
          {{ noResultsText ?? locale.noResults }}
        </p>
      </template>
    </MSelectModal>
  </MPortal>
</template>
