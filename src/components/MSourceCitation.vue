<script lang="ts">
/** A source an AI answer cites */
export interface AiSource {
  /** The page's title */
  title: string
  /** Its address */
  url: string
  /** A passage from it */
  snippet?: string
  /** The site's name (default: the URL's host) */
  site?: string
  /** The site's icon URL (else its initial) */
  favicon?: string
  /** When it was published, already formatted */
  date?: string
}
</script>

<script setup lang="ts">
/**
 * An inline citation marker for an AI answer: a small `1` pill (or a chip with the site's name) that opens a preview
 * card of the source (site, title, snippet, address) on hover, keyboard focus or a tap. Not an M3 component (built
 * from M3 pieces: the card is a rich MTooltip). Place it in your own text, or let `MCitedText` turn `[1]` markers into
 * these; `MSourceList` lists the sources under the answer.
 *
 * @slot preview Replaces the preview card's content; `source`, `index`
 * @event open The card's link was followed
 */
import { computed, ref } from 'vue'
import MIcon from './MIcon.vue'
import MAvatar from './MAvatar.vue'
import MTooltip from './MTooltip.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { siteOf } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** The source */
    source: AiSource
    /** Its number (1-based) */
    index: number
    /** A number pill, or a chip with the site's icon and name */
    variant?: 'number' | 'chip'
    /** Hover delay before the card opens, in ms */
    delay?: number
  }>(),
  { variant: 'number', delay: 250 },
)
const emit = defineEmits<{ open: [source: AiSource] }>()

const t = useLocale()
const open = ref(false)
const site = computed(() => props.source.site ?? siteOf(props.source.url))
const label = computed(() => formatMessage(t.aiSourceN, { n: props.index, title: props.source.title }, t.lang))
</script>

<template>
  <MTooltip v-model="open" rich :delay="delay" placement="top" class="m3-source-citation align-baseline">
    <button
      type="button"
      class="m3-source-citation__marker relative mx-0.5 inline-flex items-center justify-center gap-1 rounded-full align-[0.1em] text-label-small font-medium tabular-nums outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-secondary"
      :class="[
        variant === 'chip' ? 'h-5 max-w-40 pe-2 ps-0.5' : 'h-[18px] min-w-[18px] px-1',
        open ? 'bg-primary text-on-primary' : 'bg-secondary-container text-on-secondary-container',
      ]"
      :aria-label="label"
      :aria-expanded="open"
      @click="open = !open"
    >
      <template v-if="variant === 'chip'">
        <MAvatar :src="source.favicon" :name="site" :size="16" class="shrink-0" />
        <span class="truncate">{{ site }}</span>
      </template>
      <template v-else>{{ index }}</template>
    </button>
    <template #content>
      <div class="flex w-72 max-w-full flex-col gap-1.5 py-1">
        <slot name="preview" :source="source" :index="index">
          <span class="flex min-w-0 items-center gap-2 text-label-medium text-on-surface-variant">
            <MAvatar :src="source.favicon" :name="site" :size="20" class="shrink-0" />
            <span class="truncate">{{ site }}</span>
            <span v-if="source.date" class="shrink-0">· {{ source.date }}</span>
          </span>
          <a
            :href="source.url"
            target="_blank"
            rel="noopener noreferrer"
            class="line-clamp-2 text-title-small text-on-surface underline-offset-2 outline-none hover:underline focus-visible:underline"
            @click="emit('open', source)"
          >{{ source.title }}</a>
          <p v-if="source.snippet" class="line-clamp-3 text-body-small text-on-surface-variant">{{ source.snippet }}</p>
          <span class="flex min-w-0 items-center gap-1 text-body-small text-primary" dir="ltr">
            <MIcon name="link" :size="16" class="shrink-0" />
            <span class="truncate">{{ source.url.replace(/^https?:\/\//, '') }}</span>
          </span>
        </slot>
      </div>
    </template>
  </MTooltip>
</template>
