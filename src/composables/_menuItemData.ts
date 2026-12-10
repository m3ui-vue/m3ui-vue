import { h, type VNode } from 'vue'
import MMenuItem from '../components/MMenuItem.vue'
import MMenuDivider from '../components/MMenuDivider.vue'
import MMenuGroup from '../components/MMenuGroup.vue'

/** A menu entry given as data (MMenu / MContextMenu `items`, MMenuBar's menus): an item, a submenu, a group or a divider */
export interface MenuItemData {
  label?: string
  /** Material Symbol before the label */
  icon?: string
  /** Material Symbol at the end */
  trailingIcon?: string
  /** A second line under the label */
  supportingText?: string
  /** Shortcut hint on the end side (`'Ctrl+S'`); only shown, bind the keys yourself */
  shortcut?: string
  disabled?: boolean
  /** Destructive look (error color) */
  danger?: boolean
  /** An on/off setting: checked look while true (flip it yourself in `onSelect` or on `select`) */
  checked?: boolean
  /** One choice of several: selected look while true */
  selected?: boolean
  /** Keep the menu open when chosen (default: only for `checked` items) */
  keepOpen?: boolean
  /** Where it leads: a vue-router location, or a URL without vue-router */
  to?: string | Record<string, any>
  /** A plain URL */
  href?: string
  /** The link's target with `href` */
  target?: string
  /** A submenu */
  children?: MenuItemData[]
  /** A divider line instead of an item; `'gap'` splits an expressive menu into groups there */
  divider?: boolean | 'gap'
  /**
   * A group instead of an item (MMenuGroup, Compose's DropdownMenuGroup): these entries, under `title` when set; in
   * an expressive menu its own rounded box
   */
  group?: MenuItemData[]
  /** The group's title, with `group` (a label over a divider) */
  title?: string
  /** Called when the item is chosen (the menu also emits `select`) */
  onSelect?: () => void
  /** Anything of yours, to tell items apart in `select` */
  id?: string | number
}

/**
 * The MMenuItem / MMenuDivider vnodes for a list of entries, as a template would write them, so the menus treat
 * them like slot content (expressive groups split at `divider: 'gap'`).
 */
export function renderMenuItems(items: MenuItemData[], onSelect: (item: MenuItemData) => void): VNode[] {
  return items.map((item, i) => {
    if (item.divider) return h(MMenuDivider, { key: i, gap: item.divider === 'gap' })
    if (item.group) return h(MMenuGroup, { key: i, title: item.title }, () => renderMenuItems(item.group!, onSelect))
    const common = { key: i, icon: item.icon, disabled: item.disabled, supportingText: item.supportingText }
    if (item.children?.length) {
      return h(MMenuItem, common, { default: () => item.label, children: () => renderMenuItems(item.children!, onSelect) })
    }
    return h(MMenuItem, {
      ...common,
      trailingIcon: item.trailingIcon,
      shortcut: item.shortcut,
      danger: item.danger,
      checked: item.checked,
      selected: item.selected,
      keepOpen: item.keepOpen,
      to: item.to,
      href: item.href,
      target: item.target,
      onClick: () => { item.onSelect?.(); onSelect(item) },
    }, { default: () => item.label })
  })
}
