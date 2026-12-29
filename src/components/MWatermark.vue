<script setup lang="ts">
/**
 * Repeats a text (several lines) or an image over its content: "Draft", a user's email over a confidential report, a
 * logo over a preview. It never takes clicks or selection from what's under it, follows the theme's colors, stays
 * sharp on any screen and prints. `fullscreen` covers the whole page. Not an M3 component.
 *
 * `protect` puts it back when someone removes, hides or edits it with the browser's tools. That deters; it doesn't
 * secure: whoever has the page can still disable scripts, override styles elsewhere or read the content from the
 * network. For content that must not leak, put the mark in the file or image on the server.
 *
 * @slot default The content under the watermark
 * @event tamper `protect` found the watermark changed or removed, and put it back
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import MPortal from './_MPortal.vue'
import { colorOf } from '../composables/_colorRole'
import { fullscreenRoot } from '../composables/_overlayRoot'
import { estimateTextWidth, guardWatermark, watermarkSvg } from '../composables/_watermark'

const props = withDefaults(
  defineProps<{
    /** The text to repeat; an array (or line breaks) for several lines */
    text?: string | string[]
    /** URL of an image to repeat, above the text if there's both */
    image?: string
    /** Width of the image, px */
    imageWidth?: number
    /** Height of the image, px. By default from its own proportions */
    imageHeight?: number
    /** Space between marks, px: one number, or `[across, down]` */
    gap?: number | [x: number, y: number]
    /** Angle in degrees, clockwise */
    rotate?: number
    /** How visible it is, 0 to 1 */
    opacity?: number
    /** Text color: an M3 role (`on-surface`, `error`…) or any CSS color */
    color?: string
    /** Text size, px */
    fontSize?: number
    /** Text weight */
    fontWeight?: number | string
    /** Text font. Defaults to the page's */
    fontFamily?: string
    /** Moves the pattern, px: `[x, y]` */
    offset?: [x: number, y: number]
    /** Shift every other row by half a mark, so the marks don't line up in columns */
    stagger?: boolean
    /** Cover the whole page instead of the content, over dialogs and menus too */
    fullscreen?: boolean
    /** Put it back when it's removed, hidden or edited in the page. It deters, it doesn't secure (see above) */
    protect?: boolean
    /** Print it with the page */
    print?: boolean
    /** Stacking order. By default over everything in its content, or over everything in the page with `fullscreen` */
    zIndex?: number
  }>(),
  {
    imageWidth: 96,
    gap: 72,
    rotate: -22,
    opacity: 0.12,
    color: 'on-surface',
    fontSize: 16,
    fontWeight: 500,
    stagger: true,
    print: true,
  },
)

const emit = defineEmits<{ tamper: [] }>()

const id = `m3-watermark-${useId()}`
const root = ref<HTMLElement | null>(null)
const layer = ref<HTMLElement | null>(null)

const lines = computed(() => (Array.isArray(props.text) ? props.text : [props.text ?? '']).flatMap((l) => String(l).split(/\r?\n/)))

// ── Sizes ─────────────────────────────────────────────────────────────────────────────────────────────
/** Measured in the browser with the real font; estimated until then */
const measured = ref<number | null>(null)
const textWidth = computed(() => measured.value ?? Math.max(0, ...lines.value.map((l) => estimateTextWidth(l, props.fontSize))))
/** The image's height / width, once it has loaded */
const ratio = ref(1)

let context: CanvasRenderingContext2D | null | undefined
function measure() {
  if (!layer.value) return
  if (context === undefined) {
    try { context = document.createElement('canvas').getContext('2d') } catch { context = null }
  }
  if (!context) return
  const cs = getComputedStyle(layer.value)
  context.font = `${props.fontWeight} ${props.fontSize}px ${props.fontFamily || cs.fontFamily || 'sans-serif'}`
  const widest = Math.max(0, ...lines.value.map((l) => context!.measureText(l).width))
  measured.value = widest > 0 ? Math.ceil(widest) : null
}

function loadRatio() {
  const src = props.image
  if (!src || typeof Image === 'undefined') return
  const img = new Image()
  img.onload = () => {
    // The first of two images can arrive last
    if (src === props.image && img.naturalWidth && img.naturalHeight) ratio.value = img.naturalHeight / img.naturalWidth
  }
  img.src = src
}

const svg = computed(() =>
  watermarkSvg({
    id,
    lines: lines.value,
    textWidth: textWidth.value,
    fontSize: props.fontSize,
    lineHeight: props.fontSize * 1.4,
    image: props.image,
    imageWidth: props.imageWidth,
    imageHeight: props.imageHeight ?? props.imageWidth * ratio.value,
    gap: typeof props.gap === 'number' ? [props.gap, props.gap] : props.gap,
    offset: props.offset ?? [0, 0],
    rotate: props.rotate,
    stagger: props.stagger,
  }),
)

// Written inline and !important: a style rule added to the page can't hide or move it
const layerStyle = computed(() => {
  const style: Record<string, string> = {
    position: props.fullscreen ? 'fixed' : 'absolute',
    inset: '0',
    // Over the FAB panel's 1000, the library's highest layer
    'z-index': String(props.zIndex ?? (props.fullscreen ? 1100 : 2147483000)),
    display: 'block',
    visibility: 'visible',
    opacity: String(Math.min(1, Math.max(0, props.opacity))),
    overflow: 'hidden',
    transform: 'none',
    filter: 'none',
    'clip-path': 'none',
    'pointer-events': 'none',
    'user-select': 'none',
    '-webkit-user-select': 'none',
    color: colorOf(props.color) ?? 'currentColor',
    'font-weight': String(props.fontWeight),
    ...(props.fontFamily ? { 'font-family': props.fontFamily } : {}),
  }
  // Printing without it needs a rule that can win over the inline styles, so `display` is left to the stylesheet
  if (!props.print) delete style.display
  return Object.entries(style).map(([k, v]) => `${k}:${v} !important`).join(';')
})

// ── Protection ────────────────────────────────────────────────────────────────────────────────────────
let guard: ReturnType<typeof guardWatermark> | null = null
function setGuard() {
  guard?.stop()
  guard = null
  if (!props.protect || !layer.value || typeof MutationObserver === 'undefined') return
  // Up to our own root, or to where it's teleported: the body, or the element in fullscreen
  const top = root.value?.contains(layer.value) ? root.value : fullscreenRoot.value ?? document.body
  guard = guardWatermark(layer.value, top, () => svg.value, () => emit('tamper'))
}

onMounted(() => {
  measure()
  loadRatio()
  document.fonts?.addEventListener?.('loadingdone', measure)
  void nextTick(setGuard)
})
watch([lines, () => props.fontSize, () => props.fontWeight, () => props.fontFamily], measure, { flush: 'post' })
watch(() => props.image, () => { ratio.value = 1; loadRatio() })
// Our own changes, once Vue has written them and before the observer's callback runs
watch([svg, layerStyle], () => guard?.sync(), { flush: 'post' })
// Something going fullscreen takes the page's layers with it: that move is ours too
watch([() => props.protect, layer, fullscreenRoot], setGuard, { flush: 'post' })
onBeforeUnmount(() => {
  guard?.stop()
  guard = null
  document.fonts?.removeEventListener?.('loadingdone', measure)
})
</script>

<template>
  <div ref="root" class="m3-watermark">
    <slot />
    <MPortal v-if="fullscreen">
      <div ref="layer" class="m3-watermark__layer" :class="{ 'm3-watermark__layer--no-print': !print }" aria-hidden="true" :style="layerStyle" v-html="svg" />
    </MPortal>
    <div v-else ref="layer" class="m3-watermark__layer" :class="{ 'm3-watermark__layer--no-print': !print }" aria-hidden="true" :style="layerStyle" v-html="svg" />
  </div>
</template>

<style>
@layer base {
  /* Its own stacking context: the mark goes over anything inside, and nothing of it reaches outside */
  .m3-watermark {
    position: relative;
    isolation: isolate;
  }
}
@media print {
  .m3-watermark__layer {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .m3-watermark__layer--no-print {
    display: none;
  }
}
</style>
