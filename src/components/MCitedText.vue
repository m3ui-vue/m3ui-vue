<script setup lang="ts">
/**
 * Text with citation markers: each `[1]` (or `[1, 3]`) becomes an `MSourceCitation` for that source, with its preview
 * card; blank lines split paragraphs. Not an M3 component. Use it on its own or in MAiMessage's `#content` slot (it
 * works while the text streams in: a marker shows once its closing bracket arrives). A number with no source stays
 * as text.
 *
 * @slot preview Replaces every preview card's content; `source`, `index`
 */
import { computed } from 'vue'
import MSourceCitation from './MSourceCitation.vue'
import type { AiSource } from './MSourceCitation.vue'
import { splitCitations } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** The text, with `[n]` markers */
    text: string
    /** The sources the markers number, from 1 */
    sources: AiSource[]
    /** The markers' look */
    variant?: 'number' | 'chip'
  }>(),
  { variant: 'number' },
)

/** The number of the marker under the pointer or focus, else null (v-model:highlight), to light up an MSourceList row */
const highlight = defineModel<number | null>('highlight', { default: null })

const paragraphs = computed(() =>
  props.text
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => splitCitations(p)),
)
</script>

<template>
  <div class="m3-cited-text flex flex-col gap-[0.75em]">
    <p v-for="(parts, i) in paragraphs" :key="i" class="whitespace-pre-wrap break-words">
      <template v-for="(part, j) in parts" :key="j">
        <template v-if="part.type === 'text'">{{ part.text }}</template>
        <template v-else>
          <template v-for="n in part.refs" :key="n">
            <MSourceCitation
              v-if="sources[n - 1]"
              :source="sources[n - 1]!"
              :index="n"
              :variant="variant"
              @pointerenter="highlight = n"
              @pointerleave="highlight = null"
              @focusin="highlight = n"
              @focusout="highlight = null"
            >
              <template v-if="$slots.preview" #preview="s"><slot name="preview" v-bind="s" /></template>
            </MSourceCitation>
            <template v-else>[{{ n }}]</template>
          </template>
        </template>
      </template>
    </p>
  </div>
</template>
