<script setup lang="ts">
// Internal: the zoom in / zoom out / reset buttons in the corner of a math plane
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'

defineEmits<{ zoom: [factor: number]; reset: [] }>()
const locale = useLocale()
</script>

<template>
  <div class="absolute bottom-2 end-2 z-[1] flex flex-col gap-1" data-plot-control>
    <slot />
    <MIconButton icon="add" variant="tonal" size="sm" :aria-label="locale.plotZoomIn" @click="$emit('zoom', 1.5)" />
    <MIconButton icon="remove" variant="tonal" size="sm" :aria-label="locale.plotZoomOut" @click="$emit('zoom', 1 / 1.5)" />
    <MIconButton icon="home" variant="tonal" size="sm" :aria-label="locale.plotReset" @click="$emit('reset')" />
  </div>
</template>
