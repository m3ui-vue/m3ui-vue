<script setup lang="ts">
/**
 * A panel that slides in from the end edge of the screen (the right, or the left in a right-to-left page).
 * Supports drag-to-dismiss from its inner edge, or
 * tapping the scrim.
 *
 * @slot header Replaces the default title text entirely — the close button stays
 * @slot default Sheet body content (scrollable)
 * @slot actions Footer action buttons, shown in a bordered strip below the content
 * @event update:modelValue Emitted when the sheet closes (scrim click, drag-to-dismiss from the left edge, Escape, or
 *   the close button) — powers v-model
 */
import MPortal from './_MPortal.vue'
import MIcon from './MIcon.vue'
import { useSheetMotion } from '../composables/_useSheetMotion'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useLocale } from '../composables/useLocale'
import { focusableIn, useFocusTrap } from '../composables/_useFocusTrap'
import { ref, useId } from 'vue'
import { useModalLayer } from '../composables/_useModalLayer'
import { containWheel, useScrollLock } from '../composables/_useScrollLock'

const locale = useLocale()
const props = withDefaults(defineProps<{
  /** Open/closed state (v-model) */
  modelValue: boolean
  /** Sheet header title, ignored if the header slot is used */
  title?: string
  /** Tailwind width class for the panel (capped at max-w-[90vw]) */
  width?: string
  /**
   * Pads the panel by the end, top and bottom safe areas (notch, status and gesture bars), as Compose's
   * `windowInsets` does, when the page draws under them (viewport-fit=cover, Capacitor)
   */
  safeArea?: boolean
}>(), { width: 'w-80', safeArea: true })

const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const close = () => emit('update:modelValue', false)
// Modal: Escape closes it, through the library's stack (a dialog or menu over it takes it first)
useEscapeStack(() => props.modelValue, close)
const layer = useModalLayer(() => props.modelValue)
// A modal sheet blocks the page under it, as MDialog does: the wheel over the scrim no longer scrolls it
useScrollLock(() => props.modelValue)

// Slide in/out and drag-to-dismiss, as springs (see _useSheetMotion).
const motion = useSheetMotion('x', close)
const titleId = `m3-side-sheet-${useId()}`

// Modal: focus moves in on open (an `autofocus` element, else the first control past the handle and close
// button), Tab stays inside, and closing returns focus to the opener
const sheetPanelEl = ref<HTMLElement>()
useFocusTrap(() => sheetPanelEl.value, () => props.modelValue, {
  initialFocus: () => {
    const root = sheetPanelEl.value
    if (!root) return null
    return root.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? focusableIn(root).find((el) => !el.closest('[data-sheet-handle], [data-sheet-close]'))
  },
})

</script>

<template>
  <MPortal>
    <Transition :css="false" @enter="motion.onEnter" @leave="motion.onLeave" appear>
      <div v-if="modelValue" class="fixed inset-0 flex justify-end" :style="{ zIndex: layer }" @wheel="containWheel">
        <!-- Scrim -->
        <div data-sheet-scrim class="absolute inset-0 bg-scrim/32" @click="close" />

        <!-- Panel -->
        <aside
          ref="sheetPanelEl"
          data-sheet-panel
          role="dialog"
          aria-modal="true"
          :aria-labelledby="title || $slots.header ? titleId : undefined"
          class="relative flex h-full flex-col bg-surface-container-low shadow-elevation-3"
          :class="[width, 'max-w-[90vw]', safeArea ? 'pe-(--m3-safe-end) pt-(--m3-safe-top) pb-(--m3-safe-bottom)' : '']"
        >
          <!-- Drag edge -->
          <div
            class="absolute top-0 start-0 h-full w-3 cursor-ew-resize touch-none"
            @pointerdown="motion.onDragStart"
            @pointermove="motion.onDragMove"
            @pointerup="motion.onDragEnd"
            @pointercancel="motion.onDragEnd"
          />

          <!-- Header -->
          <div v-if="title || $slots.header" class="flex shrink-0 items-center justify-between border-b border-outline-variant px-6 py-4">
            <div :id="titleId" class="min-w-0">
              <slot name="header">
                <h2 class="text-title-large text-on-surface">{{ title }}</h2>
              </slot>
            </div>
            <button
              data-sheet-close
              :aria-label="locale.close"
              type="button"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8"
              @click="close"
            >
              <MIcon name="close" :size="20" />
            </button>
          </div>

          <!-- Content -->
          <div class="flex-1 overflow-y-auto px-6 py-4">
            <slot />
          </div>

          <!-- Actions -->
          <div v-if="$slots.actions" class="shrink-0 border-t border-outline-variant px-6 py-4">
            <slot name="actions" />
          </div>
        </aside>
      </div>
    </Transition>
  </MPortal>
</template>
