<script setup lang="ts">
/*
 * Internal: the drag handle of a resizable levitated pane (MListDetail, MSupportingPane), as AnimatedPane draws
 * `dragToResizeHandle`: a full-width row at the top of the pane that drags and clicks to resize it
 * (Modifier.dragToResize). The default look is the samples' BottomSheetDefaults.DragHandle (32×4dp,
 * on-surface-variant, 22dp above and below). It stays at the top while the pane scrolls.
 * Semantics (clickToResize): the click's label is the next state's action (expand / collapse / partially
 * expand), and the current state is its description.
 */
import { computed } from 'vue'
import { useLocale } from '../composables/useLocale'
import type { DragToResizeValue } from '../composables/_useLevitatedPane'

const props = defineProps<{
  state: DragToResizeValue
  next: DragToResizeValue
  handlers: Record<string, (e: never) => void>
}>()

const t = useLocale()
const action = computed(() => (props.next === 'expanded' ? t.expand : props.next === 'collapsed' ? t.collapse : t.panePartiallyExpand))
const stateLabel = computed(() =>
  props.state === 'expanded' ? t.paneExpanded : props.state === 'collapsed' ? t.paneCollapsed : t.panePartiallyExpanded,
)
</script>

<template>
  <div
    data-levitate-handle
    role="button"
    tabindex="0"
    :aria-label="action"
    :aria-description="stateLabel"
    class="sticky top-0 z-1 flex h-12 shrink-0 cursor-grab select-none items-center justify-center bg-inherit outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3 active:cursor-grabbing"
    style="touch-action: none"
    v-on="handlers"
  >
    <slot>
      <div class="h-1 w-8 rounded-full bg-on-surface-variant" />
    </slot>
  </div>
</template>
