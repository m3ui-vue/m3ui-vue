<script setup lang="ts">
/**
 * A select field whose options are a tree: pick one node, or check several with tri-state parents. Not an M3
 * component (M3 has no tree select): a plus built from M3 pieces, the select family's field and dropdown (the
 * Expressive menu look, the modal list) with MTree's expand/collapse motion inside.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the trigger.
 *
 * Keyboard (WAI-ARIA tree inside a combobox): Up/Down move, Right expands a closed branch or goes to its first child,
 * Left collapses an open branch or goes to the parent, Home/End, typing jumps to a node, Enter (Space without a search
 * box) selects the node or checks it. With a search box, Left/Right move its caret until an arrow has made a node
 * active.
 *
 * @slot label A node's label in the list, instead of its text (with the search match in bold). Props: `item`, `depth`, `query`
 * @slot no-results Custom content shown in the list when no node matches the search
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 * @event update:modelValue Emitted with the new value: a node's value (`null` when cleared), or with `multiple` the
 *   array of checked values `checkStrategy` describes.
 * @event update:expanded Emitted with the values of the expanded nodes when a node opens or closes (outside a search)
 * @event load Emitted with a node and the children `loadChildren` gave it
 * @event blur Emitted when the focus leaves the field and its list is closed
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import MSelectChips from './_MSelectChips.vue'
import MTreeSelectRow from './_MTreeSelectRow.vue'
import MIcon from './MIcon.vue'
import MFieldShell from './_MFieldShell.vue'
import MCollapse from './MCollapse.vue'
import { computed, h, nextTick, ref, useSlots, watch, watchEffect, type FunctionalComponent, type Ref, type VNode } from 'vue'
import { SELECT_PANEL_EXPRESSIVE, SELECT_PANEL_STANDARD } from '../composables/_selectMenuStyle'
import { useSelectField, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { useListboxNav } from '../composables/_useListboxNav'
import { logicalKey } from '../composables/_rtl'
import {
  FIELD_ICON_BOX, FIELD_TRAILING, FIELD_TRAILING_TOP, FIELD_VALUE, chipFieldPadding, vOverflowTitle, type FieldEndInset,
} from '../composables/_fieldLayout'

/** A node's value: its key in the tree (unique across the whole tree) and what v-model holds */
export type TreeSelectValue = string | number

/** A node of MTreeSelect's `items` */
export interface TreeSelectItem {
  /** Unique across the whole tree: what v-model holds */
  value: TreeSelectValue
  /** Text shown in the list, the field and the chips */
  label: string
  /** Child nodes */
  children?: TreeSelectItem[]
  /** Can't be picked or checked; a disabled branch disables everything under it (it still opens) */
  disabled?: boolean
  /** Material Symbol shown before the label */
  icon?: string
  /** With `loadChildren`: this node has no children to load (no chevron) */
  leaf?: boolean
}

/**
 * Which values a multiple choice puts in v-model when a whole branch is checked:
 * - `'child'`: only the checked leaves, never a branch (the default);
 * - `'parent'`: the branch alone, in place of its descendants (the topmost fully checked node of each branch);
 * - `'all'`: every checked node, the branch and all its descendants.
 *
 * A partly checked branch is never in the model. Reading the model, a branch's value checks everything under it.
 */
export type TreeSelectCheckStrategy = 'all' | 'parent' | 'child'

// Root is a fragment (field + a sibling Teleport for the dropdown): the consumer's attrs go on the field
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<SelectFieldBaseProps & {
    /** Selected node's value (v-model), or with `multiple` the array of checked values */
    modelValue: TreeSelectValue | TreeSelectValue[] | null | undefined
    /** The tree: nested `TreeSelectItem`s (`{ value, label, children?, disabled?, icon?, leaf? }`) */
    items: TreeSelectItem[]
    /** Check several nodes (checkboxes, tri-state parents); v-model is an array */
    multiple?: boolean
    /** With `multiple`: which values a fully checked branch puts in v-model; see `TreeSelectCheckStrategy` */
    checkStrategy?: TreeSelectCheckStrategy
    /** Single choice: only leaves can be picked, a click on a branch opens or closes it */
    leafOnly?: boolean
    /** A search box in the list: keeps the matching nodes and their ancestors, opened, with the match in bold */
    searchable?: boolean
    /** Placeholder of the search box — defaults to the current locale's string */
    searchPlaceholder?: string
    /** Whether a node matches the search; default: its label contains the text, ignoring case */
    filter?: (item: TreeSelectItem, query: string) => boolean
    /** Max visible chips before "+N" (`multiple`) */
    maxChips?: number
    /** Every branch starts expanded */
    defaultExpandAll?: boolean
    /** Values of the expanded nodes (v-model:expanded); leave it out to let the component keep them */
    expanded?: TreeSelectValue[]
    /**
     * Loads a node's children when it's first expanded (a spinner shows meanwhile). A node without `children` can load
     * some unless it's `leaf`; resolving to `[]` makes it a leaf. Loaded children aren't searched until loaded
     */
    loadChildren?: (item: TreeSelectItem) => Promise<TreeSelectItem[]>
  }>(),
  {
    modelValue: undefined,
    variant: 'filled',
    mode: 'docked',
    expressiveMenu: true,
    disabled: false,
    required: false,
    clearable: false,
    multiple: false,
    checkStrategy: 'child',
    leafOnly: false,
    searchable: false,
    maxChips: 3,
    defaultExpandAll: false,
    expanded: undefined,
    filter: undefined,
    loadChildren: undefined,
  },
)

const emit = defineEmits<{
  blur: []
  'update:modelValue': [TreeSelectValue | TreeSelectValue[] | null]
  'update:expanded': [TreeSelectValue[]]
  load: [item: TreeSelectItem, children: TreeSelectItem[]]
}>()

defineSlots<{
  label?(props: { item: TreeSelectItem; depth: number; query: string }): unknown
  'no-results'?(): unknown
  leading?(): unknown
}>()

const {
  validation, isDisabled, hasError, errorMessage, messageId, locale, id, rootAttrs, inputAttrs, controlId, describedBy,
  listId, optionId, open, modalOpen, expanded: isOpenAny, layer, rootEl, fieldEl, dropdownEl, dropPos, place, onFocusOut,
} = useSelectField(props, {
  setValue: (v) => emit('update:modelValue', v as TreeSelectValue | TreeSelectValue[] | null),
  control: () => fieldEl.value?.querySelector<HTMLElement>('[tabindex]'),
  validationEl: () => fieldEl.value,
  close: () => close(),
  onBlur: () => emit('blur'),
})

const labelId = `${id}-label`
const focused = ref(false)
const highlighted = computed(() => isOpenAny.value || focused.value)
const query = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const triggerEl = ref<HTMLElement | null>(null)
const modalTreeEl = ref<HTMLElement | null>(null)

// ── The tree, indexed ──────────────────────────────────────────────────────

interface NodeInfo {
  item: TreeSelectItem
  parent: TreeSelectValue | null
  /** Its children as known now (given, or loaded) */
  kids: TreeSelectItem[] | undefined
  /** Disabled itself or under a disabled branch */
  disabled: boolean
  /** The leaves under it (itself for a leaf): what its checkbox state is made of */
  leaves: TreeSelectValue[]
}

// Children loaded by `loadChildren`, by the node's value (a node's own `children` win once the consumer sets them)
const loaded = ref(new Map<TreeSelectValue, TreeSelectItem[]>())
const loading = ref(new Set<TreeSelectValue>())
const childrenOf = (item: TreeSelectItem) => item.children ?? loaded.value.get(item.value)

const tree = computed(() => {
  const map = new Map<TreeSelectValue, NodeInfo>()
  const order: TreeSelectValue[] = []
  const walk = (items: TreeSelectItem[], parent: TreeSelectValue | null, disabledAbove: boolean): NodeInfo[] =>
    items.map((item) => {
      const kids = childrenOf(item)
      const info: NodeInfo = { item, parent, kids, disabled: disabledAbove || !!item.disabled, leaves: [] }
      map.set(item.value, info)
      order.push(item.value)
      info.leaves = kids?.length ? walk(kids, item.value, info.disabled).flatMap((c) => c.leaves) : [item.value]
      return info
    })
  walk(props.items, null, false)
  return { map, order }
})

const canLoad = (item: TreeSelectItem) =>
  !!props.loadChildren && !item.leaf && item.children === undefined && !loaded.value.has(item.value)
const isBranch = (info: NodeInfo) => !!info.kids?.length || canLoad(info.item)

// ── Expanded nodes ─────────────────────────────────────────────────────────

const allBranches = () => tree.value.order.filter((v) => !!tree.value.map.get(v)!.kids?.length)
const expandedSet = ref(new Set<TreeSelectValue>(props.expanded ?? (props.defaultExpandAll ? allBranches() : [])))
watch(() => props.expanded, (v) => { if (v) expandedSet.value = new Set(v) })

// While searching, the ancestors of the matches are open, in a set of their own (the user's expansion comes back
// once the search is cleared)
const searchExpanded = ref(new Set<TreeSelectValue>())
const searching = computed(() => query.value.trim() !== '')

function matches(item: TreeSelectItem, q: string) {
  return props.filter ? props.filter(item, q) : item.label.toLocaleLowerCase().includes(q.toLocaleLowerCase())
}
/** The matching nodes, and everything to keep in sight for them (the matches and their ancestors) */
const search = computed(() => {
  const self = new Set<TreeSelectValue>()
  const keep = new Set<TreeSelectValue>()
  const ancestors = new Set<TreeSelectValue>()
  const q = query.value.trim()
  if (!q) return { self, keep, ancestors }
  for (const v of tree.value.order) {
    const info = tree.value.map.get(v)!
    if (!matches(info.item, q)) continue
    self.add(v)
    keep.add(v)
    for (let p = info.parent; p != null; p = tree.value.map.get(p)!.parent) { keep.add(p); ancestors.add(p) }
  }
  return { self, keep, ancestors }
})
watch(query, () => { searchExpanded.value = new Set(search.value.ancestors) })

const isExpanded = (v: TreeSelectValue) => (searching.value ? searchExpanded.value : expandedSet.value).has(v)

// A branch's children unfold as one block, as MExpansionPanel's body does (MCollapse: grid rows 0fr → 1fr, 300ms on
// the emphasized curve). Not while a search opens and closes branches: those switch at once
const instant = ref(false)
watch(query, () => {
  instant.value = true
  nextTick(() => nextTick(() => { instant.value = false }))
}, { flush: 'sync' })

function setExpanded(v: TreeSelectValue, on: boolean) {
  if (searching.value) {
    const next = new Set(searchExpanded.value)
    if (on) next.add(v); else next.delete(v)
    searchExpanded.value = next
  } else {
    const next = new Set(expandedSet.value)
    if (on) next.add(v); else next.delete(v)
    expandedSet.value = next
    emit('update:expanded', [...next])
  }
}

async function expand(info: NodeInfo) {
  const item = info.item
  if (loading.value.has(item.value)) return
  if (canLoad(item)) {
    loading.value = new Set(loading.value).add(item.value)
    try {
      const kids = await props.loadChildren!(item)
      loaded.value = new Map(loaded.value).set(item.value, kids)
      emit('load', item, kids)
      if (kids.length) setExpanded(item.value, true)
    } finally {
      const next = new Set(loading.value)
      next.delete(item.value)
      loading.value = next
    }
    return
  }
  if (info.kids?.length) setExpanded(item.value, true)
}

function toggleExpand(info: NodeInfo) {
  if (isExpanded(info.item.value) && info.kids?.length) setExpanded(info.item.value, false)
  else expand(info)
}

// ── The visible rows (a flat tree: aria-level / posinset / setsize) ────────

interface Row {
  info: NodeInfo
  value: TreeSelectValue
  depth: number
  posinset: number
  setsize: number
}

const rows = computed<Row[]>(() => {
  const out: Row[] = []
  const s = search.value
  const filtering = searching.value
  const walk = (items: TreeSelectItem[], depth: number, underMatch: boolean) => {
    const shown = filtering && !underMatch ? items.filter((it) => s.keep.has(it.value)) : items
    shown.forEach((item, i) => {
      const info = tree.value.map.get(item.value)!
      out.push({ info, value: item.value, depth, posinset: i + 1, setsize: shown.length })
      if (info.kids?.length && isExpanded(item.value)) walk(info.kids, depth + 1, underMatch || s.self.has(item.value))
    })
  }
  walk(props.items, 0, false)
  return out
})

// Each shown row's place in `rows` (ids, keyboard). Rows still inside a closing branch have none
const rowIndex = computed(() => new Map(rows.value.map((r, i) => [r.value, i])))

const slots = useSlots()

// The rows drawn as nested groups (`role="group"` in an MCollapse per branch, so a branch's children unfold as one
// block), while keyboard and ids go by the flat `rows`. A closed branch's group is unmounted once its close ends
const TreeLevel: FunctionalComponent<{ items: TreeSelectItem[]; depth: number; underMatch: boolean }> = (p) => {
  const s = search.value
  const shown = searching.value && !p.underMatch ? p.items.filter((it) => s.keep.has(it.value)) : p.items
  const out: VNode[] = []
  shown.forEach((item, n) => {
    const info = tree.value.map.get(item.value)
    if (!info) return
    const row: Row = { info, value: item.value, depth: p.depth, posinset: n + 1, setsize: shown.length }
    const i = rowIndex.value.get(item.value)
    const props = rowProps(row, i ?? -1)
    out.push(h(MTreeSelectRow, {
      key: `r${String(item.value)}`,
      ...props,
      id: i === undefined ? undefined : props.id,
      active: i !== undefined && props.active,
      onClick: () => activate(row),
      onToggle: () => toggleExpand(info),
      onPointermove: () => { if (i !== undefined) onRowPointer(i) },
    }, slots.label ? { default: () => slots.label!({ item, depth: p.depth, query: query.value }) } : undefined))
    if (info.kids?.length) {
      out.push(h(MCollapse, {
        key: `g${String(item.value)}`,
        open: isExpanded(item.value),
        unmountOnClose: true,
        duration: instant.value ? 0 : 300,
        onAfterOpen: () => place(),
        onAfterClose: () => place(),
      }, () => h('div', { role: 'group', class: 'flex flex-col' }, h(TreeLevel, {
        items: info.kids!, depth: p.depth + 1, underMatch: p.underMatch || s.self.has(item.value),
      }))))
    }
  })
  return out
}

// ── Value ──────────────────────────────────────────────────────────────────

const values = computed<TreeSelectValue[]>(() => {
  const v = props.modelValue
  if (props.multiple) return Array.isArray(v) ? v : v == null ? [] : [v]
  return v == null || v === '' ? [] : [Array.isArray(v) ? v[0]! : v]
})
const hasValue = computed(() => values.value.length > 0)

/** The checked leaves: a value that's a branch checks everything under it */
const checkedLeaves = computed(() => {
  const set = new Set<TreeSelectValue>()
  for (const v of values.value) tree.value.map.get(v)?.leaves.forEach((l) => set.add(l))
  return set
})
// Values the tree doesn't know (yet: under a node not loaded): kept as they are
const unknownValues = computed(() => values.value.filter((v) => !tree.value.map.has(v)))

function checkState(info: NodeInfo): 'on' | 'off' | 'mixed' {
  let n = 0
  for (const l of info.leaves) if (checkedLeaves.value.has(l)) n++
  return n === 0 ? 'off' : n === info.leaves.length ? 'on' : 'mixed'
}

/** The model for a set of checked leaves, by `checkStrategy` (in tree order, unknown values last) */
function modelFor(leaves: Set<TreeSelectValue>): TreeSelectValue[] {
  const { map, order } = tree.value
  const full = (info: NodeInfo) => info.leaves.every((l) => leaves.has(l))
  let out: TreeSelectValue[]
  if (props.checkStrategy === 'all') {
    out = order.filter((v) => full(map.get(v)!))
  } else if (props.checkStrategy === 'parent') {
    out = []
    const walk = (items: TreeSelectItem[]) => {
      for (const item of items) {
        const info = map.get(item.value)!
        if (full(info)) out.push(item.value)
        else if (info.kids?.length) walk(info.kids)
      }
    }
    walk(props.items)
  } else {
    out = order.filter((v) => !map.get(v)!.kids?.length && leaves.has(v))
  }
  return [...out, ...unknownValues.value]
}

/** Checks or unchecks a node with everything under it (its enabled leaves; disabled ones keep their state) */
function toggleCheck(info: NodeInfo, on?: boolean) {
  if (info.disabled) return
  const enabled = info.leaves.filter((l) => !tree.value.map.get(l)!.disabled)
  if (!enabled.length) return
  const next = new Set(checkedLeaves.value)
  const check = on ?? !enabled.every((l) => next.has(l))
  for (const l of enabled) { if (check) next.add(l); else next.delete(l) }
  emit('update:modelValue', modelFor(next))
}

function selectSingle(info: NodeInfo) {
  if (info.disabled) return
  if (props.leafOnly && isBranch(info)) { toggleExpand(info); return }
  emit('update:modelValue', info.item.value)
  close()
}

function activate(row: Row | undefined) {
  if (!row) return
  if (props.multiple) toggleCheck(row.info)
  else selectSingle(row.info)
}

function removeChip(v: unknown) {
  if (isDisabled.value) return
  const info = tree.value.map.get(v as TreeSelectValue)
  if (info) {
    // Every leaf under it, disabled ones too: the chip is what the user removes
    const next = new Set(checkedLeaves.value)
    info.leaves.forEach((l) => next.delete(l))
    emit('update:modelValue', modelFor(next))
  } else {
    emit('update:modelValue', values.value.filter((x) => x !== v))
  }
}

function clear() {
  emit('update:modelValue', props.multiple ? [] : null)
  close()
}

const labelOf = (v: unknown) => tree.value.map.get(v as TreeSelectValue)?.item.label ?? String(v)
const selectedLabel = computed(() => (hasValue.value ? labelOf(values.value[0]) : ''))

// ── Open / close ───────────────────────────────────────────────────────────

/** Opens the ancestors of the selected node(s), so the list opens on them */
function revealSelected() {
  const next = new Set(expandedSet.value)
  const before = next.size
  const vs = props.multiple ? values.value : values.value.slice(0, 1)
  for (const v of vs) {
    for (let p = tree.value.map.get(v)?.parent ?? null; p != null; p = tree.value.map.get(p)!.parent) next.add(p)
  }
  if (next.size !== before) {
    expandedSet.value = next
    emit('update:expanded', [...next])
  }
}

async function openDropdown() {
  if (isDisabled.value) return
  query.value = ''
  revealSelected()
  if (props.mode === 'modal') {
    modalOpen.value = true
    await nextTick()
    modalTreeEl.value?.focus()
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
  const inList = dropdownEl.value?.contains(document.activeElement) || modalTreeEl.value?.contains(document.activeElement)
  open.value = false
  modalOpen.value = false
  query.value = ''
  if (inList) triggerEl.value?.focus()
}

// ── Keyboard ───────────────────────────────────────────────────────────────

const selectedIndex = computed(() => {
  if (props.multiple) return rows.value.findIndex((r) => checkState(r.info) === 'on')
  return rows.value.findIndex((r) => r.value === values.value[0])
})

const navListEl = computed(() => (modalOpen.value ? modalTreeEl.value : dropdownEl.value))
// The select family's listbox keyboard over the visible rows (Up/Down, Home/End, PageUp/PageDown, typeahead, Enter
// and Space), plus the tree's Left/Right below. Disabled nodes stay reachable, as in a WAI-ARIA tree
const nav = useListboxNav({
  options: () => rows.value.map((r) => ({ label: r.info.item.label })),
  isOpen: () => open.value || modalOpen.value,
  open: () => { openDropdown() },
  close: () => close(),
  // Closed, a key opens it on the selected node: its ancestors open first, so it has a row to start on
  selected: () => { if (!open.value && !modalOpen.value) revealSelected(); return selectedIndex.value },
  pick: (i) => activate(rows.value[i]),
  listEl: navListEl as unknown as Ref<HTMLElement | null>,
  optionId,
  get multiple() { return props.multiple },
  get editable() { return props.searchable && props.mode === 'docked' },
})

// The active row follows its node when rows come and go above it (a branch opening); a new search starts with none
let lastQuery = ''
watch(rows, (now, before) => {
  if (query.value !== lastQuery) {
    lastQuery = query.value
    nav.setActive(-1)
  } else {
    const v = before[nav.active.value]?.value
    if (v !== undefined) nav.active.value = now.findIndex((r) => r.value === v)
  }
  // The list changed size: place it again (above the field, its top moves)
  if (open.value) nextTick(place)
})

function onTreeKeydown(e: KeyboardEvent) {
  const isOpen = open.value || modalOpen.value
  const key = logicalKey(e, rootEl.value)
  const i = nav.active.value
  const row = rows.value[i]
  if (isOpen && row && (key === 'ArrowRight' || key === 'ArrowLeft') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault()
    const info = row.info
    const open_ = isExpanded(row.value) && !!info.kids?.length
    if (key === 'ArrowRight') {
      if (!open_) { if (isBranch(info)) expand(info) }
      else if (rows.value[i + 1]?.depth === row.depth + 1) nav.moveTo(i + 1)
    } else if (open_) {
      setExpanded(row.value, false)
    } else if (info.parent != null) {
      nav.moveTo(rows.value.findIndex((r) => r.value === info.parent))
    }
    return
  }
  nav.onKeydown(e)
}

function onTriggerKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Used to close the list: keep it from also closing a dialog around the select
    if (open.value || modalOpen.value) e.stopPropagation()
    close()
    return
  }
  // Keys on a chip's remove button are the chip's
  if (e.target !== e.currentTarget || isDisabled.value) return
  if (props.mode === 'modal' || (open.value && props.searchable)) {
    if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowDown' && e.altKey)) {
      e.preventDefault()
      if (open.value || modalOpen.value) close(); else openDropdown()
    }
    return
  }
  onTreeKeydown(e)
}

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

function rowProps(r: Row, i: number) {
  return {
    id: optionId(i),
    label: r.info.item.label,
    icon: r.info.item.icon,
    depth: r.depth,
    posinset: r.posinset,
    setsize: r.setsize,
    expandable: isBranch(r.info),
    expanded: isExpanded(r.value) && !!r.info.kids?.length,
    loading: loading.value.has(r.value),
    multiple: props.multiple,
    selected: !props.multiple && values.value[0] === r.value,
    check: props.multiple ? checkState(r.info) : ('off' as const),
    disabled: r.info.disabled,
    active: nav.fromKeyboard.value && nav.active.value === i,
    expressive: props.expressiveMenu,
    query: searching.value && search.value.self.has(r.value) ? query.value : '',
    expandLabel: locale.expand,
    collapseLabel: locale.collapse,
    loadingLabel: locale.loading,
  }
}

function onRowPointer(i: number) {
  if (nav.active.value !== i) nav.setActive(i)
}

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
  /** Expands every branch known now (not the ones still to load) */
  expandAll: () => { expandedSet.value = new Set(allBranches()); emit('update:expanded', [...expandedSet.value]) },
  /** Collapses every branch */
  collapseAll: () => { expandedSet.value = new Set(); emit('update:expanded', []) },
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
        aria-haspopup="tree"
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
          <MSelectChips v-if="hasValue" :values="values" :label-of="labelOf" :max="maxChips" :disabled="isDisabled" @remove="removeChip" />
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
        ref="dropdownEl"
        class="fixed z-500 max-h-80 overflow-auto shadow-elevation-2"
        :class="[expressiveMenu ? SELECT_PANEL_EXPRESSIVE : SELECT_PANEL_STANDARD, searchable ? 'scroll-pt-14' : '']"
        :style="dropPos"
      >
        <div v-if="searchable" class="sticky top-0 z-10 px-3 py-2" :class="expressiveMenu ? 'bg-surface-container-low' : 'bg-surface-container'">
          <div class="flex items-center gap-2 rounded-full bg-surface-container-high px-3 py-1.5">
            <MIcon name="search" :size="16" class="shrink-0 text-on-surface-variant" />
            <input
              ref="searchInput"
              v-model="query"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-haspopup="tree"
              aria-autocomplete="list"
              :aria-controls="listId"
              :aria-activedescendant="nav.activeId.value"
              :aria-label="searchPlaceholder ?? locale.search"
              :placeholder="searchPlaceholder ?? locale.search"
              class="w-full bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant"
              @keydown="onTreeKeydown"
            />
          </div>
        </div>

        <!-- mousedown kept from moving the focus off the field (or the search box): the keyboard goes on from there -->
        <div
          :id="listId"
          role="tree"
          :aria-multiselectable="multiple || undefined"
          :aria-labelledby="label ? labelId : undefined"
          class="flex flex-col"
          :class="expressiveMenu ? (searchable ? 'pb-2' : 'py-2') : 'py-1'"
          @mousedown.prevent
        >
          <TreeLevel :items="items" :depth="0" :under-match="false" />
        </div>
        <slot v-if="!rows.length" name="no-results">
          <p class="px-4 py-3 text-center text-body-small text-on-surface-variant">{{ noResultsText ?? locale.noResults }}</p>
        </slot>
      </div>
    </Transition>

    <!-- Modal -->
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
        <!-- relative: the rows' offsetTop (scrolling the active one into view) is measured from this list -->
        <div
          :id="listId"
          ref="modalTreeEl"
          role="tree"
          tabindex="0"
          :aria-multiselectable="multiple || undefined"
          :aria-labelledby="titleId"
          :aria-activedescendant="nav.activeId.value"
          class="relative flex flex-1 flex-col overflow-y-auto py-2 outline-none"
          @keydown="onTreeKeydown"
        >
          <TreeLevel :items="items" :depth="0" :under-match="false" />
        </div>
        <p v-if="!rows.length" class="px-6 py-4 text-center text-body-medium text-on-surface-variant">
          {{ noResultsText ?? locale.noResults }}
        </p>
      </template>
    </MSelectModal>
  </MPortal>
</template>
