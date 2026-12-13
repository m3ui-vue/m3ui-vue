<script setup lang="ts">
// Internal: one slot of MEquipmentPanel (the panel owns all state; this only draws it and reports events)
import MIcon from './MIcon.vue'
import MTooltip from './MTooltip.vue'
import { itemFaceStyle } from '../composables/_inventoryGrid'
import type { EquipmentItem, EquipmentSlot } from './MEquipmentPanel.vue'

defineProps<{
  slotDef: EquipmentSlot
  item: EquipmentItem | null
  state: 'none' | 'can' | 'over' | 'blocked'
  dragging: boolean
  disabled: boolean
  size: number
  richTooltip: boolean
  slotLabel: string
  setSlotEl: (el: HTMLElement | null) => void
  setItemEl: (el: HTMLElement | null) => void
}>()

defineEmits<{ press: [e: PointerEvent]; activate: []; key: [e: KeyboardEvent] }>()

defineSlots<{
  item?: (p: { item: EquipmentItem; slot: EquipmentSlot }) => unknown
  tooltip?: (p: { item: EquipmentItem; slot: EquipmentSlot }) => unknown
}>()
</script>

<template>
  <MTooltip v-bind="item ? { text: richTooltip ? undefined : item.name ?? String(item.id), rich: richTooltip } : { text: slotDef.label }" class="shrink-0">
    <button
      :ref="(el) => setSlotEl(el as HTMLElement | null)"
      type="button"
      class="group relative block rounded-md bg-surface-container outline-none transition-shadow focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
      :class="{
        'shadow-[inset_0_0_0_1px_var(--color-outline-variant)]': state === 'none',
        'shadow-[inset_0_0_0_2px_var(--color-primary)]': state === 'can',
        '!bg-primary/12 shadow-[inset_0_0_0_3px_var(--color-primary)]': state === 'over',
        '!bg-error/12 shadow-[inset_0_0_0_3px_var(--color-error)]': state === 'blocked',
      }"
      :style="{ width: `${size}px`, height: `${size}px` }"
      :aria-label="slotLabel"
      :data-slot="slotDef.id"
      :data-state="state"
      @pointerdown="$emit('press', $event)"
      @click="$emit('activate')"
      @keydown="$emit('key', $event)"
    >
      <MIcon
        v-if="!item"
        :name="slotDef.icon ?? 'add'"
        :size="Math.round(size * 0.45)"
        class="pointer-events-none absolute inset-0 m-auto text-on-surface-variant opacity-50"
        aria-hidden="true"
      />
      <span
        v-else
        :ref="(el) => setItemEl(el as HTMLElement | null)"
        class="absolute inset-0 flex touch-pan-y items-center justify-center overflow-hidden rounded-md text-on-surface"
        :class="dragging ? 'z-50 cursor-grabbing' : disabled ? '' : 'cursor-grab'"
        :style="itemFaceStyle(item, dragging)"
        aria-hidden="true"
        :data-equipped="item.id"
      >
        <slot name="item" :item="item" :slot="slotDef">
          <img v-if="item.image" :src="item.image" alt="" draggable="false" class="pointer-events-none size-[78%] object-contain" />
          <MIcon v-else-if="item.icon" :name="item.icon" :size="Math.round(size * 0.55)" />
        </slot>
        <span class="pointer-events-none absolute inset-0 bg-on-surface opacity-0 transition-opacity group-hover:opacity-[0.08]" />
      </span>
    </button>
    <template v-if="richTooltip && item" #content>
      <slot name="tooltip" :item="item" :slot="slotDef" />
    </template>
  </MTooltip>
</template>
