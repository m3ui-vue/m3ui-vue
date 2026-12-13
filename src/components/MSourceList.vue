<script setup lang="ts">
/**
 * The sources an AI answer drew on, numbered like its `MSourceCitation` markers. Not an M3 component (built from M3
 * pieces). `list` stacks them (site, title, snippet); `cards` lays them out as a row of small cards that scrolls
 * sideways, as answer engines show them above or under a reply. Each opens its page in a new tab.
 *
 * @slot title Replaces the header text; `count`
 * @slot source Replaces a source's content; `source`, `index` (1-based)
 * @event open A source was followed
 */
import { computed } from 'vue'
import MIcon from './MIcon.vue'
import MAvatar from './MAvatar.vue'
import { useLocale } from '../composables/useLocale'
import { siteOf } from '../composables/_aiKit'
import type { AiSource } from './MSourceCitation.vue'

const props = withDefaults(
  defineProps<{
    /** The sources, in citation order */
    sources: AiSource[]
    /** Stacked rows or a sideways row of cards */
    variant?: 'list' | 'cards'
    /** Header text (default: the locale's "Sources") */
    title?: string
    /** Show the snippets */
    snippets?: boolean
    /** The number of the source to highlight (e.g. the marker being hovered) */
    highlight?: number
  }>(),
  { variant: 'list', snippets: true },
)
const emit = defineEmits<{ open: [source: AiSource, index: number] }>()

const t = useLocale()
const rows = computed(() => props.sources.map((s, i) => ({ source: s, index: i + 1, site: s.site ?? siteOf(s.url) })))
</script>

<template>
  <section class="m3-source-list flex min-w-0 flex-col gap-2" :aria-label="title ?? t.aiSources">
    <h4 class="flex items-center gap-2 text-label-large text-on-surface-variant">
      <MIcon name="library_books" :size="18" />
      <slot name="title" :count="sources.length">{{ title ?? t.aiSources }} · {{ sources.length }}</slot>
    </h4>
    <ol
      class="m-0 flex list-none p-0"
      :class="variant === 'cards' ? 'snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:none]' : 'flex-col gap-1'"
    >
      <li v-for="r in rows" :key="r.index" :class="variant === 'cards' && 'w-52 shrink-0 snap-start'">
        <a
          :href="r.source.url"
          target="_blank"
          rel="noopener noreferrer"
          class="m3-source-list__item relative flex h-full gap-3 rounded-xl text-start outline-none focus-visible:outline-2 focus-visible:outline-secondary"
          :class="[
            variant === 'cards' ? 'flex-col bg-surface-container p-3' : 'items-start px-2 py-2',
            highlight === r.index && 'bg-secondary-container',
          ]"
          :data-highlight="highlight === r.index || undefined"
          @click="emit('open', r.source, r.index)"
        >
          <span class="m3-source-list__layer pointer-events-none absolute inset-0 rounded-[inherit] bg-on-surface opacity-0 transition-opacity duration-150" aria-hidden="true" />
          <slot name="source" :source="r.source" :index="r.index">
            <template v-if="variant === 'cards'">
              <span class="line-clamp-2 text-title-small text-on-surface">{{ r.source.title }}</span>
              <span class="mt-auto flex min-w-0 items-center gap-1.5 text-label-medium text-on-surface-variant">
                <MAvatar :src="r.source.favicon" :name="r.site" :size="16" class="shrink-0" />
                <span class="truncate">{{ r.site }}</span>
                <span class="ms-auto shrink-0 tabular-nums">{{ r.index }}</span>
              </span>
            </template>
            <template v-else>
              <span class="mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-secondary-container px-1 text-label-small tabular-nums text-on-secondary-container">{{ r.index }}</span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="flex min-w-0 items-center gap-1.5 text-label-medium text-on-surface-variant">
                  <MAvatar :src="r.source.favicon" :name="r.site" :size="16" class="shrink-0" />
                  <span class="truncate">{{ r.site }}</span>
                  <span v-if="r.source.date" class="shrink-0">· {{ r.source.date }}</span>
                </span>
                <span class="truncate text-title-small text-on-surface">{{ r.source.title }}</span>
                <span v-if="snippets && r.source.snippet" class="line-clamp-2 text-body-small text-on-surface-variant">{{ r.source.snippet }}</span>
              </span>
              <MIcon name="open_in_new" :size="18" class="mt-0.5 shrink-0 text-on-surface-variant" />
            </template>
          </slot>
        </a>
      </li>
    </ol>
  </section>
</template>

<style>
.m3-source-list__item:hover .m3-source-list__layer { opacity: 0.08; }
.m3-source-list__item:active .m3-source-list__layer { opacity: 0.1; }
</style>
