// What MTreemap and MSunburst share besides their data: the current node (v-model), colors, formats, hover and roving
// focus, and the zoom between two views. Each brings its own geometry and keys.
import { computed, nextTick, onBeforeUpdate, onUpdated, ref, shallowRef, watch, type Ref } from 'vue'
import { formatMessage, useLocale } from './useLocale'
import { intlNumber } from './_intl'
import { colorOf, contentRoleFor } from './_colorRole'
import { seriesColor } from './_chartSeries'
import type { ChartNumberFormat } from './_chartFormat'
import { colorScale } from './_colorScale'
import { useKeyedSprings } from './_useKeyedSprings'
import {
  buildHierarchy, hierarchyPath, toEntry, zoomPivot, type HierarchyEntry, type HierarchyItem, type HierarchyNode,
} from './chartHierarchy'

/** The props both components declare (with their docs) */
export interface HierarchyChartProps<T> {
  data: T | T[]
  modelValue?: string | number | null
  selected?: string | number | null
  minShare: number
  maxItems?: number
  sort: boolean
  colorBy: 'branch' | 'metric'
  palette?: string[]
  scale: 'sequential' | 'diverging'
  min?: number
  max?: number
  mid?: number
  lowColor?: string
  midColor?: string
  highColor?: string
  steps?: number | number[]
  format?: ChartNumberFormat
  metricFormat?: ChartNumberFormat
  locale?: string
  rootLabel?: string
  interactive: boolean
  drillable: boolean
}

export interface HierarchyChartEvents<T> {
  current(id: string | number | null): void
  selected(id: string | number | null): void
  select(entry: HierarchyEntry<T>): void
  hover(entry: HierarchyEntry<T> | null): void
}

/** The fill of a mark, and the color of the text on it when the fill is a role (otherwise `.m3-chart-ink` picks it) */
export interface MarkPaint { fill: string; ink?: string }

const id = (v: string | number | null | undefined) => (v == null ? '' : String(v))

export function useHierarchyChart<T extends HierarchyNode>(props: HierarchyChartProps<T>, on: HierarchyChartEvents<T>, root: Ref<HTMLElement | undefined>) {
  const t = useLocale()
  const lang = computed(() => props.locale ?? t.lang)

  const tree = computed(() =>
    buildHierarchy<T>(props.data, {
      minShare: props.minShare,
      maxItems: props.maxItems,
      sort: props.sort,
      otherLabel: t.treemapOther,
      restLabel: t.treemapRest,
      rootLabel: props.rootLabel ?? t.treemapAll,
    }),
  )

  // ─── Current node ─────────────────────────────────────────────────────────────────────────────────────────────
  const currentKey = ref(id(props.modelValue))
  watch(() => props.modelValue, (v) => { currentKey.value = id(v) })
  // An id that isn't there (its data went away, the root's own id) shows the whole; a leaf shows its parent
  const current = computed<HierarchyItem<T>>(() => {
    const item = tree.value.byKey.get(currentKey.value) ?? tree.value.root
    return item.children.length || !item.parent ? item : item.parent
  })
  const crumbs = computed(() => [tree.value.root, ...hierarchyPath(current.value)])

  // ─── Marks: focus and hover ───────────────────────────────────────────────────────────────────────────────────
  const els = new Map<string, Element>()
  const setEl = (key: string, el: unknown) => {
    if (el) els.set(key, el as Element)
    else els.delete(key)
  }
  const focusKey = ref('')
  /** The focus came from the keyboard: draw its ring */
  const focusVisible = ref(false)
  const hoverKey = ref<string | null>(null)
  /** Where the pointer is, in px from the plot's corner; null when the keyboard moved */
  const pointer = shallowRef<{ x: number; y: number } | null>(null)
  const hovered = computed(() => (hoverKey.value === null ? null : (tree.value.byKey.get(hoverKey.value) ?? null)))
  watch(hovered, (item, old) => {
    if (item?.key !== old?.key) on.hover(item ? toEntry(item) : null)
  })
  /** The hovered node and its ancestors */
  const trail = computed(() => new Set(hovered.value ? hierarchyPath(hovered.value).map((i) => i.key) : []))

  // The mark itself, or the shape inside its group
  const focusTarget = (key: string) => {
    const el = els.get(key)
    return el?.hasAttribute('data-key') ? el : el?.querySelector('[data-key]')
  }
  function focusMark(key: string, visible = true) {
    focusKey.value = key
    focusVisible.value = visible
    pointer.value = null
    if (visible) hoverKey.value = key
    void nextTick(() => (focusTarget(key) as HTMLElement | undefined)?.focus({ preventScroll: true }))
  }

  // Reordered data moves the elements, and the browser drops the focus of one that's moved
  let hadFocus = false
  onBeforeUpdate(() => { hadFocus = !!focusKey.value && document.activeElement === focusTarget(focusKey.value) })
  onUpdated(() => {
    if (hadFocus && document.activeElement === document.body) (focusTarget(focusKey.value) as HTMLElement | undefined)?.focus({ preventScroll: true })
  })

  const live = ref('')
  let marksNow: () => readonly { key: string }[] = () => []

  function go(target: string | number | null | undefined) {
    const from = current.value
    const item = tree.value.byKey.get(id(target)) ?? tree.value.root
    if (!item.children.length || item.key === from.key) return
    const inside = !!root.value?.contains(document.activeElement)
    currentKey.value = item.key
    hoverKey.value = null
    on.current(item.id)
    live.value = formatMessage(t.treemapView, { label: item.label, value: fmtValue(item.value), count: item.children.length }, lang.value)
    // The mark or breadcrumb that had the focus is going away: it goes to where we came from, or to the first mark
    if (inside) {
      void nextTick(() => {
        const marks = marksNow()
        const next = marks.find((m) => m.key === from.key) ?? marks[0]
        if (next) focusMark(next.key, focusVisible.value)
      })
    }
  }
  function up() {
    if (current.value.parent) go(current.value.parent.key)
  }

  function activate(item: HierarchyItem<T>) {
    on.select(toEntry(item))
    if (props.drillable && item.children.length) go(item.key)
    else on.selected(item.id)
  }

  /** The keys both share; false when the component has to look at it */
  function onKey(e: KeyboardEvent, marks: readonly { key: string; item: HierarchyItem<T> }[]): boolean {
    const mark = marks.find((m) => m.key === focusKey.value) ?? marks[0]
    if (!mark || !props.interactive || e.ctrlKey || e.metaKey || e.altKey) return true
    if (e.key === 'Enter' || e.key === ' ') {
      focusVisible.value = true
      activate(mark.item)
    } else if (e.key === 'Home') focusMark(marks[0]!.key)
    else if (e.key === 'End') focusMark(marks[marks.length - 1]!.key)
    else if ((e.key === 'Escape' || e.key === 'Backspace') && props.drillable && current.value.parent) {
      // It closed a level here: a dialog around the chart stays open
      e.stopPropagation()
      focusVisible.value = true
      up()
    } else return false
    e.preventDefault()
    return true
  }

  function keyAt(e: Event): string | null {
    return (e.target as Element | null)?.closest?.('[data-key]')?.getAttribute('data-key') ?? null
  }
  function onPointerMove(e: PointerEvent, box: Element) {
    if (!props.interactive || e.pointerType === 'touch') return
    const r = box.getBoundingClientRect()
    pointer.value = { x: e.clientX - r.left, y: e.clientY - r.top }
    hoverKey.value = keyAt(e)
  }
  function onPointerLeave() {
    hoverKey.value = null
    pointer.value = null
  }
  function onClick(e: MouseEvent, box: Element) {
    const item = tree.value.byKey.get(keyAt(e) ?? '')
    if (!props.interactive || !item?.parent) return
    focusKey.value = item.key
    focusVisible.value = false
    const r = box.getBoundingClientRect()
    pointer.value = { x: e.clientX - r.left, y: e.clientY - r.top }
    hoverKey.value = item.key
    activate(item)
  }
  function onFocusIn(e: FocusEvent) {
    const key = keyAt(e)
    if (key === null) return
    focusKey.value = key
    if ((e.target as Element).matches(':focus-visible')) {
      focusVisible.value = true
      if (!pointer.value) hoverKey.value = key
    }
  }
  function onFocusOut(e: FocusEvent) {
    if ((e.currentTarget as Element).contains(e.relatedTarget as Node | null)) return
    focusVisible.value = false
    onPointerLeave()
  }

  // ─── Colors ───────────────────────────────────────────────────────────────────────────────────────────────────
  const metrics = computed(() => {
    const out: number[] = []
    for (const i of tree.value.byKey.values()) if (!i.children.length && i.metric !== undefined) out.push(i.metric)
    return out
  })
  const metricScale = computed(() =>
    colorScale(metrics.value, {
      type: props.scale,
      min: props.min,
      max: props.max,
      mid: props.mid,
      lowColor: props.lowColor ?? (props.scale === 'diverging' ? 'error' : 'surface-container-highest'),
      midColor: props.midColor ?? 'surface-container-highest',
      highColor: props.highColor ?? (props.scale === 'diverging' ? 'info' : 'primary'),
      steps: props.steps,
    }),
  )
  function paint(item: HierarchyItem<T>): MarkPaint {
    if (props.colorBy === 'metric') {
      if (item.metric === undefined) return { fill: 'var(--color-surface-container-high)', ink: 'var(--color-on-surface-variant)' }
      return { fill: metricScale.value.at(metricScale.value.position(item.metric)) }
    }
    const grouped = item.kind !== 'node' && item.depth === 1
    const color = item.color ?? (grouped ? 'surface-container-highest' : seriesColor(item.branch, null, props.palette))
    return { fill: colorOf(color)!, ink: colorOf(contentRoleFor(color)) }
  }

  // ─── Text ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const formatWith = (f: ChartNumberFormat | undefined, v: number) =>
    typeof f === 'function' ? f(v) : intlNumber(lang.value, f ?? { maximumFractionDigits: 2 }).format(v)
  const fmtValue = (v: number) => formatWith(props.format, v)
  const fmtMetric = (v: number) => formatWith(props.metricFormat, v)
  const fmtShare = (v: number) => intlNumber(lang.value, { style: 'percent', maximumFractionDigits: 1 }).format(v)
  /** "1,200 · 12%", and the metric when it's what the color says */
  function details(item: HierarchyItem<T>) {
    const parts = [fmtValue(item.value), fmtShare(item.parent ? item.value / item.parent.value : 1)]
    if (props.colorBy === 'metric' && item.metric !== undefined) parts.push(fmtMetric(item.metric))
    return parts.join(' · ')
  }
  function describe(item: HierarchyItem<T>) {
    const text = formatMessage(t.treemapItem, {
      label: item.label,
      value: fmtValue(item.value),
      share: fmtShare(item.parent ? item.value / item.parent.value : 1),
      parent: item.parent?.label ?? '',
    }, lang.value)
    return props.colorBy === 'metric' && item.metric !== undefined ? `${text}, ${fmtMetric(item.metric)}` : text
  }

  return {
    t, lang, tree, current, crumbs, go, up, activate, live,
    els, setEl, focusKey, focusVisible, hoverKey, hovered, pointer, trail, focusMark,
    onKey, onPointerMove, onPointerLeave, onClick, onFocusIn, onFocusOut,
    metrics, metricScale, paint, fmtValue, fmtMetric, fmtShare, details, describe,
    watchMarks: (marks: () => readonly { key: string }[]) => { marksNow = marks },
  }
}

export interface ZoomView<T, M, G> {
  marks: () => readonly M[]
  geometry: () => G
  /** Changes when the box is resized: the marks jump to it instead of springing */
  size: () => string
  current: () => HierarchyItem<T>
  animate: () => boolean
  /** The numbers of a mark at rest */
  at: (mark: M, g: G) => number[]
  /** Where one starts (`enter`) or ends (`leave`) when the camera moves between two views; `pivot` is the mark it goes into or out of */
  zoom: (way: 'enter' | 'leave', dir: 'in' | 'out', mark: M, pivot: M, now: G, before: G) => number[]
  /** Where one starts or ends when it's the data that changed */
  fade: (mark: M, g: G) => number[]
  write: () => void
}

/** Springs the marks to each new view; `drawn` is what to render, the ones on their way out included */
export function useZoomMarks<T, M extends { key: string; item: HierarchyItem<T> }, G>(o: ZoomView<T, M, G>) {
  const springs = useKeyedSprings(o.write)
  let before: { marks: Map<string, M>; g: G; size: string; current: HierarchyItem<T> } | null = null
  const ghosts = new Map<string, M>()
  const ghostsOnTop = ref(false)

  function run() {
    const marks = new Map(o.marks().map((m) => [m.key, m]))
    const g = o.geometry()
    const size = o.size()
    const current = o.current()
    const was = before
    before = { marks, g, size, current }
    const targets = new Map([...marks].map(([key, m]) => [key, o.at(m, g)]))
    if (!was || was.size !== size || !o.animate()) return springs.set(targets, false)

    const pivot = zoomPivot(was.current, current, was.marks, marks)
    if (was.current.key !== current.key) ghostsOnTop.value = pivot.dir === 'out'
    for (const [key, m] of was.marks) ghosts.set(key, m)
    springs.set(targets, true, {
      enter: (key) => {
        const m = marks.get(key)!
        return pivot.mark ? o.zoom('enter', pivot.dir as 'in' | 'out', m, pivot.mark, g, was.g) : o.fade(m, g)
      },
      leave: (key) => {
        const m = was.marks.get(key)
        if (!m) return undefined
        return pivot.mark ? o.zoom('leave', pivot.dir as 'in' | 'out', m, pivot.mark, g, was.g) : o.fade(m, was.g)
      },
    })
  }
  // Before the render, so a new mark is first drawn where it starts from
  watch([o.marks, o.geometry, o.size], run, { immediate: true })

  const drawn = computed<{ mark: M; ghost: boolean }[]>(() => {
    const now = o.marks().map((mark) => ({ mark, ghost: false }))
    const keys = new Set(now.map((d) => d.mark.key))
    const out = springs.leaving.value.filter((k) => !keys.has(k) && ghosts.has(k)).map((k) => ({ mark: ghosts.get(k)!, ghost: true }))
    if (!out.length) return now
    // Going out, the old tiles shrink into the one they belong to: over it. Otherwise the new ones cover them
    return ghostsOnTop.value ? [...now, ...out] : [...out, ...now]
  })
  watch(springs.leaving, (keys) => { if (!keys.length) ghosts.clear() })
  return { drawn, get: springs.get }
}
