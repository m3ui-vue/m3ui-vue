/*
 * The table family's looks (MTable, MDataTable, MVirtualTable, MTreeTable), in one place so the four don't each
 * carry their own copy. `standard` is the original outlined table. The two expressive variants are a library
 * extension (M3 has no data table spec, and Compose no table composable), built from the M3 Expressive list
 * vocabulary: segmented rows like `MList segmented` (ListTokens.SegmentedGap 2dp, surface-container tiles), corners
 * that morph by interaction like the expressive ListItem (4dp rest, 8dp hovered, 16dp pressed / focused / selected,
 * 16dp at the run's outer ends), SecondaryContainer selection, tonal search field and selection chip.
 * - `expressive`: no frame, the rows are surface-container tiles on whatever the table sits on.
 * - `expressive-contained`: a rounded surface-container frame holding surface tiles.
 * The rows themselves are drawn by `_MTableRow.vue`, the sortable headers by `_MTableSortLabel.vue`.
 */

export type TableVariant = 'standard' | 'expressive' | 'expressive-contained'

export const isExpressiveTable = (v?: TableVariant): boolean => v === 'expressive' || v === 'expressive-contained'

/** ListTokens.ItemContainerExpressiveShape: CornerExtraSmall at rest, CornerMedium hovered, CornerLarge otherwise */
export const ROW_REST = 4
export const ROW_HOVERED = 8
export const ROW_LARGE = 16

/** Classes for the expressive parts of a table; the standard look keeps its own inline classes */
export function expressiveTableClasses(v: TableVariant) {
  const contained = v === 'expressive-contained'
  return {
    root: ['m3-table-x flex flex-col overflow-hidden', contained && 'm3-table-x-contained rounded-2xl bg-surface-container p-2'],
    toolbar: ['flex flex-wrap items-center gap-3 pb-2', contained && 'px-1 pt-1'],
    search: [
      'flex min-w-48 flex-1 items-center gap-2 rounded-full px-4 py-2 transition-shadow duration-150',
      'focus-within:shadow-[inset_0_0_0_2px_var(--color-primary)]',
      contained ? 'bg-surface-container-highest' : 'bg-surface-container-high',
    ],
    countChip: 'rounded-full bg-secondary-container px-3 py-1 text-label-large text-on-secondary-container',
    table: 'w-full border-separate border-spacing-0',
    headRow: 'group/row',
    headText: 'text-label-large text-on-surface-variant',
    /** A sticky header needs its own background over the rows scrolling beneath it */
    stickyHead: contained ? 'bg-surface-container' : 'bg-surface',
    footer: ['flex items-center gap-4 pt-2', contained ? 'px-1' : 'px-0'],
  }
}

/** Where a row sits in its run of tiles: the outer ends of the run get the large corners */
export interface RowPlace {
  first?: boolean
  last?: boolean
}
