<script setup lang="ts">
/**
 * A thin separator line, horizontal or vertical, with an optional centered label. `wavy` draws it as the
 * M3 Expressive wave of the wavy progress indicators (our plus: M3 dividers are straight).
 */
import { computed } from 'vue'
import { wavePath } from '../composables/_wavePath'

const props = withDefaults(defineProps<{
  /** Render as a vertical divider (fills the height of a flex container) */
  vertical?: boolean
  /** Text label in the middle of the divider (horizontal only) */
  label?: string
  /** Add left margin (ml-16) to align with content that has a leading icon */
  inset?: boolean
  /** Line thickness in px (DividerTokens.Thickness: 1dp) */
  thickness?: number
  /** Line color: an M3 role (`outline-variant`, `primary`, …) or any CSS color (DividerTokens.Color: outline-variant) */
  color?: string
  /** Draw the line as a wave (not in M3: the wavy progress indicators' wave) */
  wavy?: boolean
  /** wavy: length of one wave in px (LinearProgressIndicatorTokens.ActiveWaveWavelength: 40dp) */
  wavelength?: number
  /** wavy: wave height from the middle of the line, in px (ActiveWaveAmplitude: 3dp) */
  amplitude?: number
  /** wavy: let the wave travel toward the start, one wavelength per second (stops under reduced motion) */
  animated?: boolean
}>(), { vertical: false, inset: false, thickness: 1, color: 'outline-variant', wavy: false, wavelength: 40, amplitude: 3, animated: false })

const lineColor = computed(() => (/^[a-z]+(-[a-z]+)*$/.test(props.color) ? `var(--color-${props.color}, ${props.color})` : props.color))

// The wave is one tile (a wavelength long, drawn a wavelength past each side so the stroke meets its
// neighbors), used as a repeating mask over the line color: any length, no measuring, SSR-safe.
const wave = computed(() => {
  if (!props.wavy) return null
  const wl = Math.max(1, props.wavelength)
  const across = 2 * Math.max(0, props.amplitude) + props.thickness
  const d = wavePath(-wl, 2 * wl, { wavelength: wl, amplitude: props.amplitude, base: across / 2, vertical: props.vertical })
  const [w, h] = props.vertical ? [across, wl] : [wl, across]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="#000" stroke-width="${props.thickness}"/></svg>`
  const image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  return {
    across,
    style: {
      background: lineColor.value,
      maskImage: image,
      WebkitMaskImage: image,
      maskRepeat: props.vertical ? 'repeat-y' : 'repeat-x',
      WebkitMaskRepeat: props.vertical ? 'repeat-y' : 'repeat-x',
      maskSize: `${w}px ${h}px`,
      WebkitMaskSize: `${w}px ${h}px`,
      maskPosition: props.vertical ? '50% 0' : '0 50%',
      WebkitMaskPosition: props.vertical ? '50% 0' : '0 50%',
      '--m3-divider-wave-to': props.vertical ? `50% ${-wl}px` : `calc(var(--m3-dir, 1) * ${-wl}px) 50%`,
    } as Record<string, string>,
  }
})

const lineStyle = computed(() =>
  wave.value
    ? { ...wave.value.style, [props.vertical ? 'width' : 'height']: `${wave.value.across}px` }
    : { background: lineColor.value, [props.vertical ? 'width' : 'height']: `${props.thickness}px` },
)
const lineClass = computed(() => (wave.value && props.animated ? 'm3-divider-wave-animated' : ''))
</script>

<template>
  <div
    v-if="!vertical"
    class="flex items-center gap-3"
    :class="inset && 'ms-16'"
    role="separator"
  >
    <div data-line class="flex-1" :class="lineClass" :style="lineStyle" />
    <span v-if="label" class="shrink-0 text-label-small text-on-surface-variant">{{ label }}</span>
    <div v-if="label" data-line class="flex-1" :class="lineClass" :style="lineStyle" />
  </div>

  <div
    v-else
    data-line
    class="m3-divider-vertical"
    :class="lineClass"
    :style="lineStyle"
    role="separator"
    aria-orientation="vertical"
  />
</template>

<style>
/* The vertical divider fills its flex line by default (Compose's VerticalDivider: fillMaxHeight), but from
   @layer base so a consumer's `self-center h-6` wins: a utility on the root would beat it by stylesheet order. */
@layer base {
  .m3-divider-vertical { align-self: stretch; }
}
@keyframes m3-divider-wave {
  to { mask-position: var(--m3-divider-wave-to); -webkit-mask-position: var(--m3-divider-wave-to); }
}
.m3-divider-wave-animated {
  animation: m3-divider-wave 1s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .m3-divider-wave-animated { animation: none; }
}
/* createM3UI({ reducedMotion: 'always' }) */
:root[data-m3-motion='reduce'] .m3-divider-wave-animated { animation: none; }
</style>
