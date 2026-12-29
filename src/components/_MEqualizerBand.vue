<script setup lang="ts">
// One vertical slider of MEqualizer (a band or the preamp): M3's slider handle with its gaps over a track that fills
// from 0 dB. MSlider doesn't fit here: it is at least 48px wide, and thirty-one bands share a phone's width. The
// pointer is handled by the plot, since a stroke goes across bands
defineProps<{
  /** Where the value and 0 dB are, in % from the top */
  at: number
  zero: number
  name: string
  min: number
  max: number
  value: number
  valueText: string
  tabindex: number
  active: boolean
  disabled?: boolean
  readonly?: boolean
}>()
</script>

<template>
  <div
    class="m3-eq-band group"
    role="slider"
    aria-orientation="vertical"
    :tabindex="tabindex"
    :aria-label="name"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="value"
    :aria-valuetext="valueText"
    :aria-disabled="disabled || undefined"
    :aria-readonly="readonly || undefined"
  >
    <span class="m3-eq-track" :style="{ top: 0, bottom: `calc(${100 - Math.min(at, zero)}% + ${at <= zero ? 6 : 0}px)` }" />
    <span class="m3-eq-track" :style="{ bottom: 0, top: `calc(${Math.max(at, zero)}% + ${at >= zero ? 6 : 0}px)` }" />
    <span
      data-eq-fill
      class="m3-eq-track m3-eq-fill"
      :style="at <= zero ? { top: `calc(${at}% + 6px)`, bottom: `${100 - zero}%` } : { top: `${zero}%`, bottom: `calc(${100 - at}% + 6px)` }"
    />
    <span
      class="m3-eq-handle group-focus-visible:outline-3 group-focus-visible:outline-solid group-focus-visible:outline-secondary group-focus-visible:outline-offset-2"
      :class="{ 'm3-eq-handle-active': active }"
      :style="{ top: `${at}%` }"
    />
    <span v-if="active" class="m3-eq-bubble text-label-medium tabular-nums" aria-hidden="true" :style="{ top: `${at}%` }">{{ valueText }}</span>
  </div>
</template>
