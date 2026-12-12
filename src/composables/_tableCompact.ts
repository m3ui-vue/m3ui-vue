/*
 * The phone layouts MTable and MDataTable share (`mobileLayout`), once the table's own width is compact (< 600px,
 * M3's compact window class, measured on the table so it also applies in a narrow column):
 * - `priority`: the table keeps only its most important columns, and each row opens in place to show the rest as
 *   label / value pairs (plus the row's actions and expanded content).
 * - `list`: the rows become an M3 list (headline, supporting text, trailing text from the top columns), and a tap
 *   shows every field in a bottom sheet.
 * Not in M3, whose data tables have no mobile pattern: a plus, built from M3 lists and sheets.
 */
import { computed, getCurrentInstance, type MaybeRefOrGetter } from 'vue'
import { useWindowSizeClass } from './useWindowSizeClass'

export type TableMobileLayout = 'table' | 'priority' | 'list'

export interface PriorityColumn {
  key: string
  /** Lower comes first; columns without one are secondary */
  priority?: number
}

/**
 * The columns a compact layout keeps: those with a `priority`, lowest first; with none set anywhere, the first
 * two. `max` caps how many.
 */
export function priorityColumns<T extends PriorityColumn>(columns: readonly T[], max = Infinity): T[] {
  const ranked = columns
    .map((col, i) => ({ col, i }))
    .filter(({ col }) => col.priority !== undefined)
    .sort((a, b) => a.col.priority! - b.col.priority! || a.i - b.i)
    .map(({ col }) => col)
  return (ranked.length ? ranked : columns.slice(0, 2)).slice(0, max)
}

/**
 * The layout in effect: the table's own until it's narrower than `breakpoint` (and never before it's measured).
 * `compact` is that narrowness itself, whatever the layout (the footer's paginator tightens up with it).
 */
export function useTableLayout(
  root: MaybeRefOrGetter<HTMLElement | null | undefined>,
  layout: () => TableMobileLayout | undefined,
  breakpoint: () => number,
) {
  const { width } = useWindowSizeClass(root)
  const compact = computed(() => width.value > 0 && width.value < breakpoint())
  const current = computed<TableMobileLayout>(() => {
    const l = layout() ?? 'table'
    return l !== 'table' && compact.value ? l : 'table'
  })
  return { layout: current, compact }
}

/** `pagination`: true pages always shows the paginator, 'auto' only with more than one page, false shows every row */
export type TablePagination = boolean | 'auto'

/** Whether the parent listens to a declared emit (declared listeners never reach attrs: read them off the vnode) */
export function useListens() {
  const instance = getCurrentInstance()
  return (event: string) => !!instance?.vnode.props?.[`on${event[0]!.toUpperCase()}${event.slice(1)}`]
}
