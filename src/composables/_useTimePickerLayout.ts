/*
 * Internal: resolves the time pickers' `layout` prop. Compose's TimePickerDefaults.layoutType() picks
 * TimePickerLayoutType.Horizontal (the dial beside the time fields) when the screen is wider than tall
 * (TimePicker.android.kt: screenHeightDp < screenWidthDp), Vertical otherwise; `'auto'` does the same with the
 * viewport, following its resizes. Also the landscape dial's size (ClockFaceSizeModifier): 256px when at least 384px
 * of height are available, 238px from 330px, else 200px.
 */
import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef } from 'vue'

export type TimePickerLayout = 'vertical' | 'horizontal' | 'auto'

export function useTimePickerLayout(layout: () => TimePickerLayout | undefined): {
  horizontal: ComputedRef<boolean>
  viewportHeight: ComputedRef<number>
} {
  const w = ref(0)
  const h = ref(0)
  const measure = () => {
    w.value = window.innerWidth
    h.value = window.innerHeight
  }
  onMounted(() => {
    measure()
    window.addEventListener('resize', measure)
  })
  onBeforeUnmount(() => window.removeEventListener('resize', measure))
  const horizontal = computed(() => {
    const l = layout() ?? 'vertical'
    if (l === 'auto') return h.value > 0 && h.value < w.value
    return l === 'horizontal'
  })
  return { horizontal, viewportHeight: computed(() => h.value) }
}

/** ClockFaceSizeModifier: the landscape dial's size for the height available to it */
export function landscapeDialSize(available: number): number {
  if (!available || available >= 384) return 256
  if (available >= 330) return 238
  return 200
}
