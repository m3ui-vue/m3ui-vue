<script setup lang="ts">
/**
 * A pulsing dot on something new, that explains it only to who asks: nothing opens until it's clicked, and once read
 * it's gone for good (remembered by `id`, with the tours of `useTour()`). Wraps the element it's about.
 *
 * @slot default What it's about; the dot sits on its corner
 * @slot content Replaces the card's title and text. Scope: `{ close }`
 * @event open The dot was clicked
 * @event dismiss The card was closed, or the tour started: the dot goes away
 */
import { computed, onMounted, ref } from 'vue'
import MTour, { type TourStep } from './MTour.vue'
import { useLocale } from '../composables/useLocale'
import { __loadTours, __tourState, __writeTour, useTour } from '../composables/useTour'

const props = withDefaults(defineProps<{
  /** What it's remembered by once read */
  id: string
  /** The card's title, and the dot's accessible name */
  title: string
  /** The card's text */
  content?: string
  /** An image over the text */
  image?: string
  /** Starts this tour (a `defineTour()` id) instead of opening the card */
  tour?: string
  /** Change it to show the dot again to who has already read it */
  version?: string | number
  /** The card's side of the element */
  placement?: TourStep['placement']
  /** The corner the dot sits on */
  position?: 'top-end' | 'top-start' | 'bottom-end' | 'bottom-start'
  /** The dot's color role */
  color?: 'primary' | 'secondary' | 'tertiary' | 'error'
}>(), { position: 'top-end', color: 'tertiary' })
const emit = defineEmits<{ open: []; dismiss: [] }>()

const locale = useLocale()
const { records, ready } = __tourState
const root = ref<HTMLElement | null>(null)
const open = ref(false)
onMounted(() => void __loadTours())

const read = computed(() => {
  const r = records.value[props.id]
  return !!r?.seen && r.version === props.version
})
const steps = computed<TourStep[]>(() => [{
  target: () => root.value?.firstElementChild,
  title: props.title,
  content: props.content,
  image: props.image,
  placement: props.placement,
}])

function dismiss() {
  open.value = false
  __writeTour(props.id, { seen: true }, props.version)
  emit('dismiss')
}
function press() {
  emit('open')
  if (props.tour) {
    if (useTour().start(props.tour)) dismiss()
  } else open.value = true
}
</script>

<template>
  <span ref="root" class="m3-tour-beacon">
    <slot />
    <button
      v-if="ready && !read"
      type="button"
      class="m3-tour-beacon__dot"
      :class="[`m3-tour-beacon__dot--${position}`, open && 'm3-tour-beacon__dot--open']"
      :style="{ '--m3-tour-beacon-color': `var(--color-${color})` }"
      :aria-label="locale.tourNew.replace('{title}', title)"
      :aria-expanded="tour ? undefined : open"
      @click.stop="press"
    />
    <MTour :model-value="open" :steps="steps" interactive :finish-label="locale.tourGotIt" @update:model-value="(v) => !v && dismiss()">
      <template v-if="$slots.content" #content><slot name="content" :close="dismiss" /></template>
    </MTour>
  </span>
</template>

<style>
@layer base {
  .m3-tour-beacon {
    position: relative;
    display: inline-flex;
  }
}
.m3-tour-beacon__dot {
  position: absolute;
  z-index: 1;
  width: 12px;
  height: 12px;
  cursor: pointer;
  border-radius: 9999px;
  background-color: var(--m3-tour-beacon-color);
  animation: m3-tour-beacon-in 200ms ease-out;
}
.m3-tour-beacon__dot--top-end { top: -4px; inset-inline-end: -4px; }
.m3-tour-beacon__dot--top-start { top: -4px; inset-inline-start: -4px; }
.m3-tour-beacon__dot--bottom-end { bottom: -4px; inset-inline-end: -4px; }
.m3-tour-beacon__dot--bottom-start { bottom: -4px; inset-inline-start: -4px; }
/* 32px to press, without covering much of what's under it */
.m3-tour-beacon__dot::before { content: ''; position: absolute; inset: -10px; border-radius: inherit; }
.m3-tour-beacon__dot::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background-color: inherit;
  pointer-events: none;
  animation: m3-tour-beacon 2s cubic-bezier(0.2, 0, 0, 1) infinite;
}
.m3-tour-beacon__dot--open::after { animation: none; }
.m3-tour-beacon__dot:focus-visible { outline: 3px solid var(--color-secondary); outline-offset: 2px; }
@keyframes m3-tour-beacon {
  from { opacity: 0.6; transform: scale(1); }
  70%, to { opacity: 0; transform: scale(2.8); }
}
@keyframes m3-tour-beacon-in {
  from { opacity: 0; transform: scale(0); }
}
@media (prefers-reduced-motion: reduce) {
  .m3-tour-beacon__dot, .m3-tour-beacon__dot::after { animation: none; }
}
:root[data-m3-motion='reduce'] :is(.m3-tour-beacon__dot, .m3-tour-beacon__dot::after) { animation: none; }
</style>
