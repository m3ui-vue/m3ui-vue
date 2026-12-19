<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the modal list of the select family (MSelect, MMultiSelect, MAutocomplete,
 * MMultiAutocomplete with mode="modal"): the scrim, a dialog titled by the field's label with a close button, an
 * optional search box, and the list (the default slot, which gets the title's id for its aria-labelledby). It goes
 * inside the component's MPortal; the component keeps the open state, the scroll lock and Escape.
 */
import { useId } from 'vue'
import { backdropClick } from '../composables/_backdropClick'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import { containWheel } from '../composables/_useScrollLock'

defineProps<{
  open: boolean
  /** The dialog's title (the field's label) */
  title?: string
  /** Its z-index, from useModalLayer */
  layer: number
  closeLabel: string
  /** The search box's text; leave undefined for no search box */
  search?: string
  searchPlaceholder?: string
}>()

const emit = defineEmits<{ close: []; 'update:search': [string] }>()
defineSlots<{ default(props: { titleId: string }): unknown }>()

const titleId = `${useId()}-title`

// The backdrop closes on a click that started on it, not on a drag that ended there (a slider dragged out)
const backdrop = backdropClick(() => emit('close'))
</script>

<template>
  <Transition name="m3-select-modal">
    <div
      v-if="open"
      class="fixed inset-0 flex items-center justify-center bg-scrim/32 p-4"
      :style="{ zIndex: layer }"
      @wheel="containWheel"
      v-on="backdrop"
    >
      <div
        class="m3-select-modal-box flex max-h-[80vh] w-full max-w-sm flex-col overflow-hidden rounded-[28px] bg-surface-container-high shadow-elevation-3"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
      >
        <!-- The close button keeps its container 24px from the edge and the header's height: its 48px minimum
             interactive box takes 4px of the end padding and gives back its 4px above and below -->
        <div class="flex items-center justify-between ps-6 pe-5 pt-6 pb-4">
          <h2 :id="titleId" class="text-headline-small text-on-surface">{{ title }}</h2>
          <MIconButton icon="close" :label="closeLabel" class="-my-1" @click="emit('close')" />
        </div>

        <div v-if="search !== undefined" class="px-6 pb-3">
          <div class="flex items-center gap-2 rounded-full bg-surface-container-highest px-3 py-2">
            <MIcon name="search" :size="16" class="shrink-0 text-on-surface-variant" />
            <input
              :value="search"
              type="text"
              :placeholder="searchPlaceholder"
              class="w-full bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant"
              @input="emit('update:search', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>

        <div class="h-px bg-outline-variant" />

        <slot :title-id="titleId" />
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.m3-select-modal-enter-active,
.m3-select-modal-leave-active {
  transition: opacity 0.15s ease;
}
.m3-select-modal-enter-from,
.m3-select-modal-leave-to {
  opacity: 0;
}
.m3-select-modal-enter-active .m3-select-modal-box,
.m3-select-modal-leave-active .m3-select-modal-box {
  transition: transform 0.15s ease;
}
.m3-select-modal-enter-from .m3-select-modal-box,
.m3-select-modal-leave-to .m3-select-modal-box {
  transform: scale(0.95);
}
</style>
