<script lang="ts">
export interface TourChecklistItem {
  /** Its key, and by default the tour it starts */
  id: string
  title: string
  description?: string
  icon?: string
  /** The tour it starts (a `defineTour()` id), when it isn't `id` */
  tour?: string
  /** Done or not, when the app knows better than the tour (the user already created an order). Default: the tour was finished */
  done?: boolean
}
</script>

<script setup lang="ts">
/**
 * "Getting started": a card with the things to learn and how many are done, each one starting its own short tour, so
 * the user picks what and when instead of sitting through everything at once. Progress is what `useTour()` remembers.
 *
 * @slot item Replaces an item's text. Scope: `{ item, done }`
 * @slot done Shown under the header once everything is done
 * @event update:collapsed Collapsed or expanded (v-model:collapsed)
 * @event select An item was clicked. Its tour starts too, if there's one registered. Payload: the item
 * @event complete The last item was just done
 * @event dismiss The X was clicked (with `dismissible`): hide the checklist
 */
import { computed, onMounted, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MProgressBar from './MProgressBar.vue'
import { useLocale } from '../composables/useLocale'
import { __loadTours, useTour } from '../composables/useTour'

const props = withDefaults(defineProps<{
  items: TourChecklistItem[]
  /** Default the locale string, 'Getting started' */
  title?: string
  description?: string
  /** Only the header and the progress (v-model:collapsed); without it the checklist keeps its own */
  collapsed?: boolean
  /** An X to put it away for good */
  dismissible?: boolean
}>(), { collapsed: undefined })
const emit = defineEmits<{
  'update:collapsed': [boolean]
  select: [TourChecklistItem]
  complete: []
  dismiss: []
}>()

const locale = useLocale()
const tour = useTour()
const listId = useId()
onMounted(() => void __loadTours())

const ownCollapsed = ref(false)
const isCollapsed = computed(() => props.collapsed ?? ownCollapsed.value)
function toggle() {
  ownCollapsed.value = !isCollapsed.value
  emit('update:collapsed', ownCollapsed.value)
}

const tourOf = (item: TourChecklistItem) => item.tour ?? item.id
const isDone = (item: TourChecklistItem) => item.done ?? tour.isDone(tourOf(item))
const doneCount = computed(() => props.items.filter(isDone).length)
const allDone = computed(() => props.items.length > 0 && doneCount.value === props.items.length)
/** The one to do next stands out */
const nextId = computed(() => props.items.find((i) => !isDone(i))?.id)
const progressText = computed(() =>
  locale.tourChecklistProgress.replace('{done}', String(doneCount.value)).replace('{total}', String(props.items.length)))

// Not when it was already complete once the records were read
watch([allDone, tour.ready], ([now, ready], [before, wasReady]) => { if (now && !before && ready && wasReady) emit('complete') })

function select(item: TourChecklistItem) {
  emit('select', item)
  if (tour.tours.value.some((t) => t.id === tourOf(item))) tour.start(tourOf(item))
}
</script>

<template>
  <section class="m3-tour-checklist rounded-xl bg-surface-container-low text-on-surface" :aria-label="title ?? locale.tourChecklistTitle">
    <div class="p-4">
      <div class="flex items-start gap-2">
        <div class="min-w-0 flex-1">
          <h3 class="text-title-medium font-medium">{{ title ?? locale.tourChecklistTitle }}</h3>
          <p v-if="description && !isCollapsed" class="mt-1 text-body-medium text-on-surface-variant">{{ description }}</p>
        </div>
        <button
          type="button"
          class="m3-tour-icon-button"
          :aria-label="isCollapsed ? locale.expand : locale.collapse"
          :aria-expanded="!isCollapsed"
          :aria-controls="listId"
          @click="toggle"
        >
          <MIcon name="keyboard_arrow_up" :size="20" class="transition-transform duration-200" :class="isCollapsed && 'rotate-180'" />
        </button>
        <button v-if="dismissible" type="button" class="m3-tour-icon-button" :aria-label="locale.close" @click="emit('dismiss')">
          <MIcon name="close" :size="18" />
        </button>
      </div>
      <MProgressBar class="mt-3" :value="items.length ? (doneCount / items.length) * 100 : 0" :label="progressText" hide-label />
      <p class="mt-2 text-label-medium text-on-surface-variant">{{ progressText }}</p>
      <slot v-if="allDone" name="done" />
    </div>
    <ul v-show="!isCollapsed" :id="listId" class="px-2 pb-2">
      <li v-for="item in items" :key="item.id">
        <button
          type="button"
          class="m3-tour-checklist__item"
          :class="item.id === nextId && 'bg-secondary-container text-on-secondary-container'"
          @click="select(item)"
        >
          <MIcon
            :name="isDone(item) ? 'check_circle' : (item.icon ?? 'radio_button_unchecked')"
            :filled="isDone(item)"
            :size="24"
            :class="isDone(item) ? 'text-primary' : item.id === nextId ? '' : 'text-on-surface-variant'"
          />
          <span class="min-w-0 flex-1">
            <slot name="item" :item="item" :done="isDone(item)">
              <span class="block text-body-large" :class="isDone(item) && 'text-on-surface-variant line-through'">{{ item.title }}</span>
              <span v-if="item.description && !isDone(item)" class="block text-body-medium opacity-80">{{ item.description }}</span>
            </slot>
          </span>
          <MIcon :name="isDone(item) ? 'replay' : 'chevron_right'" :size="20" />
        </button>
      </li>
    </ul>
  </section>
</template>

<style>
.m3-tour-checklist__item {
  position: relative;
  display: flex;
  width: 100%;
  min-height: 56px;
  cursor: pointer;
  align-items: center;
  gap: 12px;
  overflow: hidden;
  border-radius: 12px;
  padding: 8px 12px;
  text-align: start;
}
.m3-tour-checklist__item::after {
  content: '';
  position: absolute;
  inset: 0;
  background-color: currentColor;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms;
}
.m3-tour-checklist__item:hover::after { opacity: 0.08; }
.m3-tour-checklist__item:active::after { opacity: 0.1; }
.m3-tour-checklist__item:focus-visible { outline: 3px solid var(--color-secondary); outline-offset: -3px; }
</style>
