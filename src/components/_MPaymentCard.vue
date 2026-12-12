<script setup lang="ts">
/*
 * Internal (not exported from index.ts): a payment card that turns over, the card of MCreditCardInput's preview and of
 * MCardWallet. A credit-card-shaped (ISO 7810 ID-1, 1.586:1) box with a front (the default slot) and a back (a magnetic
 * stripe and the signature band with the security code, or the `back` slot), turned around the vertical axis in 3D
 * with the emphasized easing. The faces' look (shape, colors, padding) comes from the parent through
 * frontClass/frontStyle and backClass/backStyle.
 */
import type { HTMLAttributes, StyleValue } from 'vue'

withDefaults(defineProps<{
  /** Shows the back */
  flipped?: boolean
  frontClass?: HTMLAttributes['class']
  frontStyle?: StyleValue
  backClass?: HTMLAttributes['class']
  backStyle?: StyleValue
  /** What the signature band shows (masked or typed digits) */
  cvc?: string
}>(), { flipped: false, cvc: '' })
</script>

<template>
  <div class="m3-cc-preview">
    <div class="m3-cc-preview__inner relative aspect-[1.586]" :class="{ 'is-flipped': flipped }">
      <div class="m3-cc-preview__face absolute inset-0 overflow-hidden" :class="frontClass" :style="frontStyle">
        <slot />
      </div>
      <div class="m3-cc-preview__face m3-cc-preview__back absolute inset-0 overflow-hidden" :class="backClass" :style="backStyle">
        <slot name="back">
          <div class="mt-6 h-10 bg-on-surface/80" />
          <div class="mx-5 mt-5 flex h-9 items-center justify-end rounded-sm bg-surface-container-highest px-3 text-on-surface">
            <span class="m3-cc-mono text-title-medium italic tracking-widest">{{ cvc }}</span>
          </div>
        </slot>
      </div>
    </div>
  </div>
</template>

<style>
.m3-cc-preview {
  perspective: 1200px;
}
.m3-cc-preview__inner {
  transform-style: preserve-3d;
  transition: transform 500ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-cc-preview__inner.is-flipped {
  transform: rotateY(180deg);
}
.m3-cc-preview__face {
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.m3-cc-preview__back {
  transform: rotateY(180deg);
}
.m3-cc-mono {
  font-family: var(--font-mono, ui-monospace, monospace);
}
@media (prefers-reduced-motion: reduce) {
  .m3-cc-preview__inner {
    transition: none;
  }
}
/* createM3UI({ reducedMotion: 'always' }) */
:root[data-m3-motion='reduce'] .m3-cc-preview__inner {
  transition: none;
}
</style>
