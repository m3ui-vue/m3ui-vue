import { computed, inject, onMounted, onUnmounted, provide, useSlots, watch, type Ref, type VNode } from 'vue'
import { menuItems } from './_menuKeys'
import { renderMenuItems, type MenuItemData } from './_menuItemData'
import { slotComputed } from './_slotComputed'
import { splitMenuGroups } from './_menuGroups'
import { useEscapeStack } from './_useEscapeStack'
import { useMenuMotion } from './_useMenuMotion'
import { useMenuNav } from './_useMenuNav'

/*
 * Internal (not exported from index.ts): everything MMenu and MContextMenu share apart from where their panel goes
 * (under a trigger, at a point) and what opens it (a click, a right-click or long press):
 * - the open/close motion (_useMenuMotion) and the push submenus (_useMenuNav);
 * - `items` rendered as MMenuItems, and the expressive variant's split into group boxes;
 * - what the items and flyout submenus inject (close, color, variant, speed, choiceGap, nav);
 * - the menu tree: a menu nested in another one's slot teleports to <body> on its own, so the panels of the whole
 *   logical tree (not the DOM tree) are kept in one shared registry; a click or scroll inside any of them isn't
 *   "outside". A separate sibling group keeps one direct child menu of the same parent open at a time;
 * - Escape (a pushed submenu steps back first), and the arrows taking the focus in from outside the panel.
 */

export interface MenuRootProps {
  submenuMode: 'flyout' | 'push'
  variant: 'standard' | 'expressive'
  color: 'standard' | 'vibrant'
  speed: number
  items?: MenuItemData[]
  choiceGap?: boolean
}

export function useMenuRoot(opts: {
  props: MenuRootProps
  /** The panel element (its ref) */
  panel: Ref<HTMLElement | null | undefined>
  isOpen: () => boolean
  close: () => void
  /** A chosen entry of `items` */
  onSelect: (item: MenuItemData) => void
  /** The focus target when a push level changes */
  focusFirst: () => void
  /** Clicks on this don't count as outside (MMenu's trigger, which toggles by itself) */
  inside?: (t: Node) => boolean
  /** Runs on every document keydown before the menu's own handling */
  onDocKeydown?: (e: KeyboardEvent) => void
  /** The slot content (the default slot's props: MMenu passes `{ close }`) */
  slotProps?: () => Record<string, unknown>
  /**
   * A scroll outside the menu closes it (default). MMenu turns it off and follows its trigger instead
   * (useFollowAnchor), as Compose's DropdownMenu does; MContextMenu, opened at a point, keeps closing
   */
  closeOnScroll?: boolean
}) {
  const { props, panel, isOpen, close } = opts
  const slots = useSlots()

  // The items: `items` rendered as MMenuItems, or the slot. The expressive variant splits them into groups at each
  // `<MMenuDivider gap />` / around each MMenuGroup, each its own rounded box; a plain divider stays in line
  const itemNodes = () => renderMenuItems(props.items ?? [], opts.onSelect)
  const groups = slotComputed(() => {
    if (props.variant !== 'expressive') return null
    if (props.items) return splitMenuGroups(itemNodes())
    return splitMenuGroups((slots.default?.(opts.slotProps?.() ?? {}) ?? []) as VNode[])
  })
  const isGrouped = computed(() => !!groups.value && groups.value.length > 1)

  const nav = useMenuNav(opts.focusFirst)
  // Open/close: Compose's DropdownMenu springs, played as a Web Animation
  const motion = useMenuMotion(() => props.speed)

  const panelRegistry = inject<Set<HTMLElement>>('m-menu-panel-registry', new Set())
  provide('m-menu-panel-registry', panelRegistry)
  watch(panel, (el, oldEl) => {
    if (oldEl) panelRegistry.delete(oldEl)
    if (el) panelRegistry.add(el)
  })

  const siblingGroup = inject<{ current: (() => void) | null } | null>('m-menu-sibling-group', null)
  provide('m-menu-sibling-group', { current: null })
  /** Opening: closes an open sibling menu, and becomes the open one */
  function claimSibling() {
    if (!siblingGroup) return
    if (siblingGroup.current && siblingGroup.current !== close) siblingGroup.current()
    siblingGroup.current = close
  }
  /** Closing */
  function releaseSibling() {
    if (siblingGroup?.current === close) siblingGroup.current = null
  }

  provide('m-menu-close', close)
  provide('m-menu-color', computed(() => props.color))
  provide('m-menu-variant', computed(() => props.variant))
  // Flyout submenus open and close at the menu's speed
  provide('m-menu-speed', () => props.speed)
  provide('m-menu-choice-gap', () => props.choiceGap)
  provide('m-menu-nav', { mode: props.submenuMode, push: nav.pushNav })
  // MenuTokens (baseline) puts the panel on surface-container; the expressive StandardMenuTokens on surface-container-low
  const panelBg = computed(() => (props.color === 'vibrant' ? 'bg-tertiary-container' : props.variant === 'expressive' ? 'bg-surface-container-low' : 'bg-surface-container'))

  /** In this menu tree: any of its panels, or a flyout submenu */
  function inTree(t: Node) {
    for (const p of panelRegistry) if (p.contains(t)) return true
    return !!(t as Element).closest?.('.m3-submenu')
  }

  /** Whether the focus is in this menu: its panel or one of its flyout submenus */
  function focusInMenu() {
    const a = document.activeElement
    return !!a && (!!panel.value?.contains(a) || !!a.closest('.m3-submenu'))
  }

  function onMouseDown(e: MouseEvent) {
    if (!isOpen()) return
    const t = e.target as Node
    if (opts.inside?.(t) || inTree(t)) return
    close()
  }

  // Scrolling inside any panel of this menu tree isn't an "outside" scroll
  function onScroll(e: Event) {
    if (opts.closeOnScroll === false || !isOpen() || inTree(e.target as Node)) return
    close()
  }

  // An item (or a flyout submenu) has the focus: its panel handles the keys
  const inMenuItem = () => { const a = document.activeElement; return !!a && !!(a.closest('[role^=menuitem]') || a.closest('.m3-submenu') || a.closest('[data-m3-menu-group-content]')) }

  // With the focus still outside the menu (on its trigger), the arrows take it in; inside, the panel handles them
  function onKeydown(e: KeyboardEvent) {
    opts.onDocKeydown?.(e)
    if (!isOpen() || inMenuItem()) return
    const items = menuItems(panel.value)
    if (e.key === 'ArrowDown') { e.preventDefault(); items[0]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[items.length - 1]?.focus() }
  }

  // Escape goes through the library's stack, so a menu open in a dialog or an overlay closes alone (a pushed
  // submenu steps back first)
  useEscapeStack(isOpen, () => (nav.navStack.value.length ? nav.popNav() : close()))

  onMounted(() => {
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeydown)
    window.addEventListener('scroll', onScroll, true)
  })
  onUnmounted(() => {
    if (panel.value) panelRegistry.delete(panel.value)
    document.removeEventListener('mousedown', onMouseDown)
    document.removeEventListener('keydown', onKeydown)
    window.removeEventListener('scroll', onScroll, true)
    motion.stop()
  })

  return { ...nav, motion, itemNodes, groups, isGrouped, panelBg, claimSibling, releaseSibling, focusInMenu }
}
