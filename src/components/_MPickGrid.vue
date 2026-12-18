<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the pill grid the date pickers lay over the weekday row and the days (the
 * parent wraps them in a `relative` box), as tall as them. The years are Compose's YearPicker: 72x36dp pills, 3 per
 * row, 16dp apart (DatePickerModalTokens SelectionYear*, YearsInRow, YearsVerticalPadding). The months (`monthPicker`,
 * not in M3) reuse the same pills, their four rows spread over the height. The item on view is filled, the current
 * one outlined, the disabled ones OnSurfaceVariant at 38%.
 */
import { computed, nextTick, ref, watch } from 'vue'
import { logicalKey } from '../composables/_rtl'

export interface PickGridItem {
  value: number
  /** What the pill shows */
  label: string
  /** What it reads, when the label is short ("Sep" → "September") */
  ariaLabel?: string
  disabled: boolean
}

const props = defineProps<{
  open: boolean
  items: PickGridItem[]
  /** The item on view: the selected pill */
  selected: number
  /** Today's year or month: the outlined pill */
  current?: number
  /** Spread the rows over the whole height (a few items, the months) instead of stacking them from the top */
  spread?: boolean
  /** The radiogroup's accessible name */
  label: string
}>()

const emit = defineEmits<{ pick: [value: number] }>()

const el = ref<HTMLElement>()

// The grid's Tab stop (and first focus): the item on view, else the first enabled one
const tabStop = computed(() => {
  const on = props.items.find((i) => i.value === props.selected && !i.disabled)
  return (on ?? props.items.find((i) => !i.disabled))?.value
})

// Opens on the item on view, in the middle of the grid, with the focus on it (Compose requests it too)
watch(() => props.open, async (open) => {
  if (!open) return
  await nextTick()
  const btn = el.value?.querySelector<HTMLElement>('[tabindex="0"]')
  if (!el.value || !btn) return
  el.value.scrollTop = btn.offsetTop - (el.value.clientHeight - btn.offsetHeight) / 2
  btn.focus({ preventScroll: true })
}, { immediate: true })

// Arrows move the focus across the enabled items (a row is 3), Home/End to the ends; Enter/Space pick
function onKey(e: KeyboardEvent) {
  const buttons = Array.from(el.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])
  const i = buttons.indexOf(document.activeElement as HTMLElement)
  if (i < 0) return
  const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, Home: -i, End: buttons.length - 1 - i }
  const key = logicalKey(e, e.currentTarget as Element)
  if (!(key in step)) return
  e.preventDefault()
  buttons[Math.min(buttons.length - 1, Math.max(0, i + step[key]!))]?.focus()
}
</script>

<template>
  <Transition name="m3-date-years">
    <div
      v-if="open"
      ref="el"
      class="absolute inset-0 grid grid-cols-3 justify-items-center overflow-y-auto bg-surface-container-high py-2"
      :class="spread ? 'content-evenly' : 'auto-rows-min gap-y-4'"
      role="radiogroup"
      :aria-label="label"
      @keydown="onKey"
    >
      <button
        v-for="item in items"
        :key="item.value"
        type="button"
        role="radio"
        :aria-checked="item.value === selected"
        :aria-label="item.ariaLabel"
        :disabled="item.disabled"
        :tabindex="item.value === tabStop ? 0 : -1"
        class="flex h-9 w-[72px] items-center justify-center rounded-full text-body-large capitalize outline-none transition-colors focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2"
        :class="
          item.value === selected
            ? item.disabled ? 'bg-primary/38 text-on-primary' : 'cursor-pointer bg-primary text-on-primary'
            : item.disabled
              ? 'cursor-not-allowed text-on-surface-variant/38' + (item.value === current ? ' border border-primary/38' : '')
              : item.value === current
                ? 'cursor-pointer border border-primary text-primary hover:bg-primary/8'
                : 'cursor-pointer text-on-surface-variant hover:bg-on-surface-variant/8'
        "
        @click="emit('pick', item.value)"
      >
        {{ item.label }}
      </button>
    </div>
  </Transition>
</template>

<style>
/* Compose: expandVertically + fadeIn from 0.6 (DefaultEffects) in, shrinkVertically + fadeOut (FastEffects) out */
.m3-date-years-enter-active {
  transition: clip-path 200ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-date-years-leave-active {
  transition: clip-path 150ms cubic-bezier(0.2, 0, 0, 1), opacity 150ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-date-years-enter-from {
  clip-path: inset(0 0 100% 0);
  opacity: 0.6;
}
.m3-date-years-leave-to {
  clip-path: inset(0 0 100% 0);
  opacity: 0;
}
</style>
