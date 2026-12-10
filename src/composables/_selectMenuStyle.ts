/**
 * The dropdown list of the select family (internal). Two looks:
 *
 * - standard: M3's baseline menu (MenuTokens): 4dp corners on `surface-container`, flat rows.
 * - expressive (the `expressiveMenu` prop, default): Compose's ExposedDropdownMenuSample, an
 *   `ExposedDropdownMenu` with `MenuDefaults.standaloneGroupShape` (SegmentedMenuTokens.ContainerShape,
 *   CornerLarge 16dp) on `groupStandardContainerColor` (StandardMenuTokens, `surface-container-low`), whose options
 *   are `SelectableDropdownMenuItem`s shaped by `MenuDefaults.itemShape(index, count)` (4dp, 12dp on the group's
 *   outer corners, 12dp all round once selected), `bodyLarge` text, `ExposedDropdownMenuDefaults.ItemContentPadding`
 *   (16dp sides), selected on `tertiary-container` with a 20dp check in front (`selectedLeadingIcon`). Same item
 *   look as MMenuItem's selectable items in an expressive MMenu.
 */

export const SELECT_PANEL_STANDARD = 'rounded-xs bg-surface-container'
export const SELECT_PANEL_EXPRESSIVE = 'rounded-lg bg-surface-container-low'

/** The option's corners, by its place among `count` options and whether it's selected */
export function selectOptionRadius(index: number, count: number, on: boolean): string {
  if (on) return '12px'
  const top = index === 0 ? 12 : 4
  const bottom = index === count - 1 ? 12 : 4
  return `${top}px ${top}px ${bottom}px ${bottom}px`
}

/**
 * An expressive option row. `highlighted` is the keyboard's/typing's active option of the autocompletes, shown as
 * the pressed state layer (10%, like a focused menu item)
 */
export function selectOptionClasses(o: { on: boolean; disabled?: boolean; highlighted?: boolean }): string {
  return [
    'relative mx-1 flex min-h-11 items-center gap-3 px-4 py-2.5 text-body-large',
    'transition-[border-radius,background-color,color] duration-200',
    'before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-current before:transition-opacity',
    o.on ? 'bg-tertiary-container text-on-tertiary-container' : 'text-on-surface',
    o.disabled ? 'cursor-not-allowed opacity-38 before:opacity-0' : o.highlighted ? 'cursor-pointer before:opacity-10' : 'cursor-pointer before:opacity-0 hover:before:opacity-8',
  ].join(' ')
}
