import { logicalKey } from './_rtl'

/*
 * Internal: the keyboard of a menu panel (MMenu, MContextMenu, MMenuItem's flyout submenus), WAI-ARIA APG menu:
 * Up/Down move between items (wrapping), Home/End to the first/last, a printable character to the next item whose
 * label starts with what was typed (typeahead, 500ms), and the submenu keys: the inline-end arrow (Right, or Left
 * right to left) opens an item's submenu, the inline-start one leaves a flyout submenu. Controls in an MMenuGroup's
 * free content are reached by the arrows too, and keep their own keys (an input keeps letters and Home/End).
 */

const ITEMS = '[role^=menuitem]:not(:disabled):not([aria-disabled=true]), [data-m3-menu-group-content] :is(button, a[href], input, select, textarea, [tabindex="0"]):not(:disabled):not([role^=menuitem])'

/** The items and controls of one panel, in order (a flyout submenu is its own panel: teleported, not inside) */
export function menuItems(panel: HTMLElement | null | undefined): HTMLElement[] {
  return panel ? Array.from(panel.querySelectorAll<HTMLElement>(ITEMS)) : []
}

const label = (el: HTMLElement) => (el.querySelector('[data-m3-menu-label]')?.textContent ?? el.textContent ?? '').trim().toLowerCase()
const typing = (el: Element | null) => !!el?.closest('input, textarea, select, [contenteditable=""], [contenteditable=true]')

export function createMenuKeys() {
  let typed = ''
  let typedAt = 0

  /**
   * Handles a keydown in `panel`; true when it used the key. `onBack` is a flyout submenu's: the inline-start
   * arrow leaves it.
   */
  function onKey(e: KeyboardEvent, panel: HTMLElement | null | undefined, onBack?: () => void): boolean {
    const items = menuItems(panel)
    if (!items.length || e.altKey || e.ctrlKey || e.metaKey) return false
    const active = document.activeElement as HTMLElement | null
    const idx = active ? items.indexOf(active) : -1
    const inField = typing(active)
    const focus = (el: HTMLElement | undefined) => { el?.focus(); return true }
    const key = logicalKey(e, panel!)

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const dir = e.key === 'ArrowDown' ? 1 : -1
      return focus(idx < 0 ? items[dir === 1 ? 0 : items.length - 1] : items[(idx + dir + items.length) % items.length])
    }
    if (inField) return false
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      return focus(items[e.key === 'Home' ? 0 : items.length - 1])
    }
    // logicalKey: ArrowRight means "toward the end" whatever the direction
    if (key === 'ArrowRight' && active?.getAttribute('aria-haspopup') === 'menu' && idx >= 0) {
      e.preventDefault()
      active.dispatchEvent(new CustomEvent('m3-menu-open-sub'))
      return true
    }
    if (key === 'ArrowLeft' && onBack) {
      e.preventDefault()
      onBack()
      return true
    }
    if (e.key.length === 1 && e.key !== ' ') {
      const now = performance.now()
      typed = now - typedAt < 500 ? typed + e.key.toLowerCase() : e.key.toLowerCase()
      typedAt = now
      // A repeated letter cycles through the items starting with it
      const search = typed.split('').every((c) => c === typed[0]) ? typed[0]! : typed
      const from = search.length === 1 ? idx + 1 : Math.max(idx, 0)
      const order = [...items.slice(from), ...items.slice(0, from)]
      const match = order.find((el) => el.getAttribute('role')?.startsWith('menuitem') && label(el).startsWith(search))
      if (match) { e.preventDefault(); return focus(match) }
    }
    return false
  }

  return { onKey }
}
