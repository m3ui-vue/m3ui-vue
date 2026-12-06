import { getCurrentInstance, onBeforeUnmount, ref, watch, type Ref, type WatchSource } from 'vue'

/*
 * Internal (not exported from index.ts): the z-index of a modal surface (dialog, sheet, modal drawer/rail, lightbox,
 * command palette, a select's modal list…) follows the order they were opened, so the last one opened is on top
 * whatever its kind. Each kind used to have a fixed z-index (dialogs 50, drawers 100, sheets 200), so a confirm
 * dialog opened from a bottom sheet appeared behind it.
 *
 * Layers start at MODAL_LAYER_BASE + 1 and count up while any is open; the count restarts once all are closed.
 * Everything that must sit above any modal keeps a fixed, higher z-index: toasts (300), tooltips (400), menus and
 * dropdowns (500), the FAB panel (1000).
 */

export const MODAL_LAYER_BASE = 200

let openCount = 0
let seq = 0

/** A z-index for a modal surface, taken when `active` turns true. It keeps its value while closing (the leave
 *  animation stays on top) and takes a new, higher one when opened again. */
export function useModalLayer(active: WatchSource<unknown>): Ref<number> {
  const z = ref(MODAL_LAYER_BASE + 1)
  let on = false
  function set(value: boolean) {
    if (value === on) return
    on = value
    // On the server module state is shared by every request: don't count there
    if (typeof document === 'undefined') return
    if (value) {
      if (openCount === 0) seq = 0
      openCount++
      z.value = MODAL_LAYER_BASE + ++seq
    } else {
      openCount--
    }
  }
  watch(active, (v) => set(!!v), { immediate: true })
  if (getCurrentInstance()) onBeforeUnmount(() => set(false))
  return z
}
