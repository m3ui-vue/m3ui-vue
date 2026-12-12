// The size of an element's content box (inside its padding), kept current by a ResizeObserver. For components that
// draw an SVG at their real size (so dots and bar corners stay round): MSparkline, MHistogram, MBoxPlot.
import { onMounted, onUnmounted, ref, type Ref } from 'vue'

export function useContentBox(el: Ref<HTMLElement | undefined>, initial = { width: 0, height: 0 }) {
  const width = ref(initial.width)
  const height = ref(initial.height)
  let observer: ResizeObserver | undefined
  function measure() {
    const node = el.value
    if (!node) return
    const cs = getComputedStyle(node)
    const px = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
    const py = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
    width.value = Math.max(1, node.clientWidth - px)
    height.value = Math.max(1, node.clientHeight - py)
  }
  onMounted(() => {
    if (!el.value) return
    measure()
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(measure)
    observer.observe(el.value)
  })
  onUnmounted(() => observer?.disconnect())
  return { width, height, measure }
}
