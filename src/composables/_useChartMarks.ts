// Internal: pointer and keyboard on the marks of a plain SVG chart (MSankey, MFunnel, MActivityRings). The marks are one
// tab stop (roving tabindex): the chart decides which mark an arrow key goes to and calls `focus(key)`. `active` is
// the mark whose tooltip shows: the one under the pointer, else the one with the keyboard's focus. A mouse click also
// focuses a mark, but that alone doesn't keep it active once the mouse leaves; a tap does, since touch has no hover.
import { computed, ref, shallowRef, watch, type Ref } from 'vue'

export function useChartMarks(root: Ref<HTMLElement | null | undefined>, keys: () => readonly string[], enabled: () => boolean) {
  const hovered = ref<string | null>(null)
  const focused = ref<string | null>(null)
  const roving = ref<string | null>(null)
  /** The pointer over the active mark, in client coordinates; null when the keyboard made it active */
  const pointer = shallowRef<{ x: number; y: number } | null>(null)
  let byMouse = false

  const active = computed(() => (enabled() ? (hovered.value ?? focused.value) : null))
  const tabStop = computed(() => (roving.value !== null && keys().includes(roving.value) ? roving.value : (keys()[0] ?? null)))

  // A mark that left the data takes its hover and focus along (removed elements fire neither pointerleave nor blur)
  watch(keys, (all) => {
    if (hovered.value !== null && !all.includes(hovered.value)) hovered.value = null
    if (focused.value !== null && !all.includes(focused.value)) focused.value = null
  })

  const point = (e: PointerEvent) => { pointer.value = { x: e.clientX, y: e.clientY } }

  /** What a mark's element binds */
  function mark(key: string) {
    if (!enabled()) return {}
    return {
      'data-mark': key,
      tabindex: tabStop.value === key ? 0 : -1,
      onPointerdown: (e: PointerEvent) => { byMouse = e.pointerType === 'mouse' },
      onPointerenter: (e: PointerEvent) => { hovered.value = key; point(e) },
      onPointermove: (e: PointerEvent) => { if (e.pointerType !== 'touch') point(e) },
      onPointerleave: () => { if (hovered.value === key) hovered.value = null },
      onPointercancel: () => { if (hovered.value === key) hovered.value = null },
      onFocus: () => {
        roving.value = key
        if (!byMouse) focused.value = key
        byMouse = false
      },
      onBlur: () => { if (focused.value === key) focused.value = null },
    }
  }

  function focus(key: string | null | undefined) {
    if (key == null) return
    byMouse = false
    hovered.value = null
    pointer.value = null
    // Compared as strings, so ids with quotes or brackets need no escaping
    for (const el of root.value?.querySelectorAll<SVGElement>('[data-mark]') ?? []) {
      if (el.getAttribute('data-mark') !== key) continue
      el.focus()
      // Already focused (a mouse click did it): no focus event will say so
      focused.value = key
      return
    }
  }

  /** Hides the tooltip and highlight without moving the focus (Escape). Returns whether there was one */
  function clear() {
    const had = active.value !== null
    hovered.value = null
    focused.value = null
    return had
  }

  /** The focused mark, from a keydown inside the chart */
  const keyOf = (e: Event) => (e.target as Element | null)?.closest?.('[data-mark]')?.getAttribute('data-mark') ?? null

  return { active, pointer, tabStop, mark, focus, clear, keyOf }
}
