<script setup lang="ts">
// A day's number in MCalendar (the month grid, the agenda): today in a filled primary shape, the selected day in
// secondary-container. Expressive draws both with MShape, the selected one morphing from a circle into a cookie
// as it's picked; standard keeps plain circles.
import { ref, watch } from 'vue'
import MShape, { type ShapeName } from './MShape.vue'

const props = defineProps<{
  label: string | number
  today?: boolean
  selected?: boolean
  expressive?: boolean
  /** Dimmed (a day outside the month) */
  muted?: boolean
  /** Box size class (`size-6`, `size-8`, `size-10`) and type */
  sizeClass: string
}>()

// Mounted as a circle, then the next frame into the cookie: MShape springs between the two
const shape = ref<ShapeName>('Circle')
let raf = 0
function morphIn() {
  cancelAnimationFrame(raf)
  shape.value = 'Circle'
  raf = requestAnimationFrame(() => (shape.value = props.today ? 'Cookie4Sided' : 'Cookie9Sided'))
}
watch(() => props.selected, (on) => on && morphIn(), { immediate: true })
</script>

<template>
  <span
    v-if="expressive"
    class="relative grid shrink-0 place-items-center"
    :class="[sizeClass, today ? 'font-medium text-on-primary' : selected ? 'font-medium text-on-secondary-container' : muted ? 'text-on-surface-variant/50' : 'text-on-surface']"
  >
    <MShape
      v-if="today || selected"
      :shape="selected ? shape : 'Circle'"
      class="absolute inset-0"
      :class="today ? 'text-primary' : 'text-secondary-container'"
      aria-hidden="true"
      data-calendar-mark
    />
    <span class="relative">{{ label }}</span>
  </span>
  <span
    v-else
    class="flex shrink-0 items-center justify-center rounded-full"
    :class="[
      sizeClass,
      today
        ? 'bg-primary font-medium text-on-primary'
        : selected
          ? 'bg-secondary-container font-medium text-on-secondary-container'
          : muted
            ? 'font-normal text-on-surface-variant/40'
            : 'font-normal text-on-surface',
    ]"
    :data-calendar-mark="today || selected || undefined"
  >
    {{ label }}
  </span>
</template>
