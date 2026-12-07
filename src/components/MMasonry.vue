<script setup lang="ts">
/**
 * Pinterest-style column layout that fills the shortest column first. Re-lays out on container resize via
 * `ResizeObserver`, when the slotted content changes, and when an item changes height (an image that loads).
 *
 * @slot default The items, laid out in columns.
 */
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick, useSlots } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Default column count */
    cols?: number
    /** Columns at sm breakpoint (640px) */
    smCols?: number
    /** Columns at md breakpoint (768px) */
    mdCols?: number
    /** Columns at lg breakpoint (1024px) */
    lgCols?: number
    /** Gap between items */
    gap?: 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  }>(),
  { cols: 2, gap: 'md' },
)

const gapPx: Record<string, number> = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
}

const containerRef = ref<HTMLElement | null>(null)
const activeCols = ref(props.cols)

function getActiveCols() {
  const w = window.innerWidth
  if (props.lgCols && w >= 1024) return props.lgCols
  if (props.mdCols && w >= 768) return props.mdCols
  if (props.smCols && w >= 640) return props.smCols
  return props.cols
}

const slots = useSlots()

function layout() {
  activeCols.value = getActiveCols()
  const container = containerRef.value
  if (!container) return

  const gap = gapPx[props.gap] ?? 0
  const cols = activeCols.value
  const children = Array.from(container.children) as HTMLElement[]

  const colWidth = (container.clientWidth - gap * (cols - 1)) / cols
  const colHeights = new Array<number>(cols).fill(0)

  for (const child of children) {
    const shortest = colHeights.indexOf(Math.min(...colHeights))
    const x = shortest * (colWidth + gap)
    const y = colHeights[shortest] ?? 0

    child.style.position = 'absolute'
    child.style.left = `${x}px`
    child.style.top = `${y}px`
    child.style.width = `${colWidth}px`

    colHeights[shortest] = (colHeights[shortest] ?? 0) + child.offsetHeight + gap
  }

  container.style.height = `${Math.max(...colHeights) - gap}px`
  watchItems(children)
}

let resizeObserver: ResizeObserver | null = null

// Each item too: one that grows after the layout (an image loading) would overlap the one below. The container's
// own height is set here, so its observer never sees that. Observing an element already observed is a no-op
const watched = new Set<Element>()
function watchItems(children: Element[]) {
  if (!resizeObserver) return
  const now = new Set(children)
  for (const el of watched) if (!now.has(el)) { resizeObserver.unobserve(el); watched.delete(el) }
  for (const el of children) if (!watched.has(el)) { resizeObserver.observe(el); watched.add(el) }
}

onMounted(() => {
  nextTick(layout)
  resizeObserver = new ResizeObserver(layout)
  if (containerRef.value) resizeObserver.observe(containerRef.value)
  window.addEventListener('resize', layout)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  watched.clear()
  window.removeEventListener('resize', layout)
})

watch(() => [props.cols, props.smCols, props.mdCols, props.lgCols, props.gap], () => nextTick(layout))
watch(() => slots.default?.(), () => nextTick(layout), { flush: 'post' })
</script>

<template>
  <div ref="containerRef" class="relative w-full">
    <slot />
  </div>
</template>
