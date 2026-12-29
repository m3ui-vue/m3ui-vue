import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { dropdownX, fitPopup, popupMaxWidth, safeX, safeY } from './_popupPosition'
import { useFollowAnchor } from './_useFollowAnchor'
import { useEscapeStack } from './_useEscapeStack'
import { isRtl } from './_rtl'

/**
 * How a dropdown panel comes and goes (`<Transition v-bind="DROPDOWN_TRANSITION">`): a short fade with a 4px drop and
 * a slight grow, 150ms in, 100ms out. The dropdown pickers and MSplitButton's menu
 */
export const DROPDOWN_TRANSITION = {
  enterActiveClass: 'transition-[opacity,transform] duration-150',
  enterFromClass: 'opacity-0 -translate-y-1 scale-[0.98]',
  leaveActiveClass: 'transition-[opacity,transform] duration-100',
  leaveToClass: 'opacity-0 -translate-y-1 scale-[0.98]',
} as const

/*
 * Internal (not exported from index.ts): the shell of a teleported, `position: fixed` popup that drops from a field
 * (selects, autocompletes, the dropdown pickers). One place for what each of them used to copy:
 * - where it goes: under the field, aligned with its start edge (else its end edge or the window's), above the field
 *   when it doesn't fit below, inside the safe area (_popupPosition.ts, after Compose's DropdownMenuPositionProvider).
 *   It's placed from its measured size once it's in the DOM, before the browser paints it, so a list of any length
 *   flips correctly instead of guessing its height;
 * - following the field while it's open (_useFollowAnchor.ts) and closing once the field is out of sight;
 * - closing on a mousedown outside the field and the popup, and on Escape or a back button (_useEscapeStack.ts).
 *
 * Bind `style` on the popup element. Call `place()` again when the popup's content changes size while open (a
 * filtered list), `follow()` when the anchor itself moved without a scroll or resize.
 */
export function useDropdownPopup(options: {
  /** Whether the popup is open */
  open: () => boolean
  /** The field it drops from */
  anchor: Ref<HTMLElement | null | undefined>
  /** The popup element (teleported, `position: fixed`) */
  popup: Ref<HTMLElement | null | undefined>
  /** Closes it: a mousedown outside, the field scrolled out of sight, and Escape (unless `escape` says otherwise) */
  close: () => void
  /**
   * The popup's width: its own (`'content'`, the default), the field's (`'anchor'`, a select's list), or computed
   * from the field's box
   */
  width?: 'content' | 'anchor' | ((anchor: DOMRect) => number)
  /** What else a mousedown may land on without closing it. Default: the field and the popup */
  inside?: () => (Node | null | undefined)[]
  /** Close on a mousedown outside (default true); off for a popup that closes when focus leaves the field instead */
  closeOnOutside?: boolean
  /**
   * Escape / back button handling: `true` (default) runs `close`, a function runs instead (e.g. close and refocus),
   * `false` leaves it to the component (one that also opens a modal list)
   */
  escape?: boolean | (() => void)
  /** Space between the field and the popup, in px */
  gap?: number
}) {
  const gap = options.gap ?? 4
  const style = ref<Record<string, string>>({ top: '0px', left: '0px' })
  let anchorRect: DOMRect | null = null

  function widthFor(rect: DOMRect): number | null {
    const w = options.width
    if (w === 'anchor') return rect.width
    if (typeof w === 'function') return w(rect)
    return null
  }

  // Before it's in the DOM: under the field, at the window's left edge where nothing narrows it, so measuring it
  // gives its natural width (see _popupPosition.ts)
  function measure() {
    const anchor = options.anchor.value
    if (!anchor) return
    anchorRect = anchor.getBoundingClientRect()
    const fixed = widthFor(anchorRect)
    style.value = {
      top: `${anchorRect.bottom + gap}px`,
      left: '0px',
      ...(fixed == null ? { maxWidth: popupMaxWidth() } : { width: `${fixed}px` }),
    }
  }

  /** Places the popup from its measured size: on open, and whenever its content changes size */
  function place() {
    const panel = options.popup.value
    if (!panel || !anchorRect) return
    const fixed = widthFor(anchorRect)
    if (fixed != null) panel.style.width = `${fixed}px`
    else panel.style.left = '0px'
    const w = fixed ?? panel.offsetWidth
    const h = panel.offsetHeight
    const left = dropdownX(anchorRect, w, safeX(), 'start', undefined, isRtl(options.anchor.value))
    const top = fitPopup([anchorRect.bottom + gap, anchorRect.top - gap - h], h, safeY())
    style.value = { ...style.value, left: `${left}px`, top: `${top}px`, ...(fixed != null ? { width: `${fixed}px` } : {}) }
    // Written now too: the style binding only lands on the next render, after the browser may have painted it
    panel.style.left = `${left}px`
    panel.style.top = `${top}px`
  }

  /** Following the field: re-measures it and places the popup again (it moved, or it's another one now) */
  function follow() {
    const anchor = options.anchor.value
    if (!anchor) return
    anchorRect = anchor.getBoundingClientRect()
    place()
  }

  function onMousedown(e: MouseEvent) {
    const t = e.target as Node
    const inside = options.inside?.() ?? [options.anchor.value, options.popup.value]
    if (inside.some((el) => el?.contains(t))) return
    options.close()
  }

  let listenTimer: ReturnType<typeof setTimeout> | undefined
  function listen(on: boolean) {
    clearTimeout(listenTimer)
    if (options.closeOnOutside === false) return
    if (on) {
      // Not the mousedown that opened it
      listenTimer = setTimeout(() => document.addEventListener('mousedown', onMousedown), 0)
    } else {
      document.removeEventListener('mousedown', onMousedown)
    }
  }

  // Measured as it opens, placed once rendered (post flush: in the DOM, not painted yet)
  watch(options.open, (v) => {
    if (v) measure()
    listen(v)
  }, { flush: 'sync' })
  watch(options.open, (v) => {
    if (v) place()
  }, { flush: 'post' })

  useFollowAnchor({ open: options.open, anchor: options.anchor, popup: options.popup, place: follow, close: options.close })

  if (options.escape !== false) {
    const onEscape = typeof options.escape === 'function' ? options.escape : options.close
    useEscapeStack(() => options.open(), onEscape)
  }

  onBeforeUnmount(() => listen(false))

  return { style, place, follow }
}
