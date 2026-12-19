/**
 * Clicks on a modal's backdrop when the backdrop wraps the content (MDialog, MCommandPalette, MSpotlightSearch, the
 * selects' modal list). A press that starts inside the content and ends on the backdrop (dragging a slider out of a
 * dialog, selecting text past its edge) makes the browser fire `click` on the element both points share, the
 * backdrop itself, so `@click.self` closed the dialog under the user's finger. A click counts only when its press
 * didn't start inside. Bind with `v-on="backdrop"`. (Scrims that sit beside the panel, as the sheets' do, never get
 * such a click: the shared element is their parent.)
 */
export function backdropClick(handler: () => void) {
  let pressedInside = false
  return {
    pointerdown(e: PointerEvent) {
      pressedInside = e.target !== e.currentTarget
    },
    click(e: MouseEvent) {
      const inside = pressedInside
      pressedInside = false
      if (e.target === e.currentTarget && !inside) handler()
    },
  }
}
