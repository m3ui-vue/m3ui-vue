import { computed, ref, watch, type ComputedRef } from 'vue'
import { useWindowSizeClass } from './useWindowSizeClass'

/** How a picker or a select opens: a panel under the field, a dialog, or by the window (`auto`) */
export type PopupMode = 'docked' | 'modal' | 'auto'

/**
 * Internal (not exported from index.ts): the mode a picker or a select opens in. `auto` is a dialog in a compact
 * window (M3's WindowSizeClass, under 600px wide: a phone) and the docked panel otherwise. It's the window, not the
 * field, that decides, since it's about the device, through useWindowSizeClass (one shared `resize` listener; on the
 * server and while hydrating, the size the server rendered at). Once open it keeps its mode until it closes, so turning
 * the phone doesn't swap a list for a dialog under the finger.
 */
export function usePopupMode(mode: () => PopupMode | undefined, isOpen: () => boolean): ComputedRef<'docked' | 'modal'> {
  const { widthClass } = useWindowSizeClass()
  const live = computed(() => {
    const m = mode() ?? 'docked'
    if (m !== 'auto') return m
    return widthClass.value === 'compact' ? 'modal' : 'docked'
  })
  const frozen = ref<'docked' | 'modal' | null>(null)
  // Sync: the mode is fixed the moment it opens, before anything renders
  watch(isOpen, (o) => { frozen.value = o ? live.value : null }, { flush: 'sync' })
  return computed(() => (mode() === 'auto' && frozen.value ? frozen.value : live.value))
}
