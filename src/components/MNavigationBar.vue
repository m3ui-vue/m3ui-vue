<script setup lang="ts">
/**
 * A mobile bottom navigation bar with a pill indicator and badge support.
 *
 * @event update:modelValue Emitted when an item is clicked — powers v-model
 */
import MIcon from './MIcon.vue'
import MBadge from './MBadge.vue'

export interface NavBarItem {
  value: string | number
  label: string
  icon: string
  badge?: number
  badgeDot?: boolean
}

withDefaults(defineProps<{
  /** Active item value, v-model */
  modelValue: string | number
  /** Array of nav bar items (see `NavBarItem`) */
  items: NavBarItem[]
  /**
   * Pads the bar by the bottom and side safe areas (gesture bar, notch), as Compose's `windowInsets` does, when the
   * page draws under them (viewport-fit=cover, Capacitor). Turn it off for a bar that doesn't sit at the bottom of the screen
   */
  safeArea?: boolean
}>(), { safeArea: true })

defineEmits<{ 'update:modelValue': [string | number] }>()
</script>

<template>
  <!-- The safe area adds to the 80dp height: the items keep their size above it -->
  <nav
    class="flex w-full items-center justify-around border-t border-outline-variant bg-surface-container shadow-elevation-2"
    :class="safeArea ? 'h-[calc(5rem+var(--m3-safe-bottom))] pb-(--m3-safe-bottom) ps-(--m3-safe-start) pe-(--m3-safe-end)' : 'h-20'"
  >
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      class="group flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 self-stretch transition-colors focus-visible:outline-none"
      @click="$emit('update:modelValue', item.value)"
    >
      <!-- Pill indicator with icon -->
      <span
        class="inline-flex h-8 items-center justify-center rounded-2xl transition-all duration-200"
        :class="
          item.value === modelValue
            ? 'w-16 bg-secondary-container text-on-secondary-container'
            : 'w-0 bg-secondary-container/0 text-on-surface-variant group-hover:w-16 group-hover:bg-on-surface/8'
        "
      >
        <MBadge v-if="item.badge != null" :count="item.badge">
          <MIcon :name="item.icon" :size="24" />
        </MBadge>
        <MBadge v-else-if="item.badgeDot" dot>
          <MIcon :name="item.icon" :size="24" />
        </MBadge>
        <MIcon v-else :name="item.icon" :size="24" />
      </span>

      <!-- Label -->
      <span
        class="text-label-medium font-medium"
        :class="item.value === modelValue ? 'text-secondary' : 'text-on-surface-variant'"
      >
        {{ item.label }}
      </span>
    </button>
  </nav>
</template>
