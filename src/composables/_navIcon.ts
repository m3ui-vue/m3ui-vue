/*
 * Internal: which glyph a navigation item draws, and whether it's filled. Shared by MNavigationBar,
 * MShortNavigationBar, MNavigationRail, MNavigationDrawer (and its nested items) and, through them, MNavigationSuite.
 *
 * Compose's samples swap to a second, filled icon while an item is selected (`selectedIcon`). `fillSelected` is a
 * plus, not in Compose: Material Symbols can fill the same glyph through its FILL axis, so the selected item's
 * `icon` is drawn filled without naming a second icon. An explicit `selectedIcon` always wins.
 *
 * With fill on, every item's icon states `'FILL' 0` through a class, so the selected one's inline `'FILL' 1`
 * (MIcon's `filled`) has a value to interpolate from: a short one-shot transition when the selection moves, not a
 * per-frame loop. Without fill nothing is added, so the default render doesn't change.
 */

export interface NavIconItem {
  icon?: string
  selectedIcon?: string
  fillSelected?: boolean
}

/** Gives unselected icons an explicit FILL 0 and eases the axis when the selection moves */
export const NAV_ICON_FILL_CLASS =
  "[font-variation-settings:'FILL'_0] transition-[font-variation-settings] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"

export interface NavIconProps {
  name: string
  filled?: boolean
  class?: string
}

/** MIcon props for an item: `selectedIcon` if it has one, else its `icon`, filled while selected when fill is on */
export function navIcon(item: NavIconItem, selected: boolean, fillSelected?: boolean): NavIconProps {
  const icon = item.icon ?? ''
  if (item.selectedIcon) return { name: selected ? item.selectedIcon : icon }
  if (!(item.fillSelected ?? fillSelected)) return { name: icon }
  return { name: icon, filled: selected, class: NAV_ICON_FILL_CLASS }
}
