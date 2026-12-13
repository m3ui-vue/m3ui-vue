<script lang="ts">
/** One of the responses MResponseCompare shows */
export interface CompareResponse {
  /** Unique id: the value v-model takes when it's picked */
  id: string
  /** Its heading (default: "Response {n}") */
  label?: string
  /** The model that wrote it, shown as a chip */
  model?: string
  /** The text */
  content: string
  /** A line in its footer ("1.4 s · 320 tokens") */
  meta?: string
}
</script>

<script setup lang="ts">
/**
 * Two or more AI responses to the same prompt side by side (stacked when its own box is narrow), to pick the better
 * one, as in a model arena or an "Which response do you prefer?" feedback step. Not an M3 component (built from M3
 * pieces). `diff` highlights the words each response has that the first one doesn't (and, in the first, the words the
 * second doesn't); `ratable` adds stars under each. The picked one gets a primary outline and a filled button.
 *
 * @slot content Replaces a response's text (e.g. an MAiMarkdownMessage); `response`, `index`, `parts` (the word diff
 *   when `diff` is on)
 * @slot header Extra content at the end of a response's header; `response`
 * @slot footer Extra content in a response's footer; `response`, `selected`
 * @event select A response was picked (also updates v-model)
 */
import { computed } from 'vue'
import MIcon from './MIcon.vue'
import MButton from './MButton.vue'
import MRating from './MRating.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { diffWords, type DiffPart } from '../composables/textDiff'

const props = withDefaults(
  defineProps<{
    /** The responses, in order */
    responses: CompareResponse[]
    /** Highlights the words that differ from the first response */
    diff?: boolean
    /** Shows stars to rate each response (v-model:ratings) */
    ratable?: boolean
    /** Stars in the rating */
    maxRating?: number
    /** Hides the "This one is better" buttons (only rating, or read-only) */
    hidePick?: boolean
    /** Narrowest width each response keeps side by side before they stack, in px */
    minColumnWidth?: number
  }>(),
  { diff: false, ratable: false, maxRating: 5, hidePick: false, minColumnWidth: 280 },
)

/** The picked response's id, or null (v-model) */
const selected = defineModel<string | null>({ default: null })
/** Each response's rating by id (v-model:ratings) */
const ratings = defineModel<Record<string, number>>('ratings', { default: () => ({}) })
const emit = defineEmits<{ select: [response: CompareResponse] }>()

const t = useLocale()

const parts = computed<(DiffPart[] | null)[]>(() => {
  const list = props.responses
  if (!props.diff || list.length < 2) return list.map(() => null)
  const base = list[0]!.content
  return list.map((r, i) =>
    i === 0
      ? diffWords(base, list[1]!.content).filter((p) => p.op !== 'add')
      : diffWords(base, r.content).filter((p) => p.op !== 'remove'),
  )
})

function pick(r: CompareResponse) {
  selected.value = r.id
  emit('select', r)
}
function rate(r: CompareResponse, v: number) {
  ratings.value = { ...ratings.value, [r.id]: v }
}
const labelOf = (r: CompareResponse, i: number) => r.label ?? formatMessage(t.aiResponseN, { n: i + 1 }, t.lang)
</script>

<template>
  <div class="m3-response-compare">
    <div class="m3-response-compare__grid" :style="{ '--m3-col-min': `${minColumnWidth}px` }">
      <article
        v-for="(r, i) in responses"
        :key="r.id"
        class="flex min-w-0 flex-col rounded-xl border bg-surface-container-low transition-[border-color,box-shadow,opacity] duration-300"
        :class="[
          selected === r.id ? 'border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]' : 'border-outline-variant',
          selected && selected !== r.id && 'opacity-75',
        ]"
        :aria-label="labelOf(r, i)"
        :data-selected="selected === r.id || undefined"
      >
        <header class="flex min-h-12 items-center gap-2 px-4 pt-3">
          <h4 class="text-title-small text-on-surface">{{ labelOf(r, i) }}</h4>
          <span v-if="r.model" class="truncate rounded-lg border border-outline-variant px-2 text-label-medium leading-6 text-on-surface-variant">{{ r.model }}</span>
          <span class="flex-1" />
          <slot name="header" :response="r" />
          <MIcon v-if="selected === r.id" name="check_circle" :size="20" filled class="shrink-0 text-primary" />
        </header>

        <div class="flex-1 px-4 py-3 text-body-medium text-on-surface">
          <slot name="content" :response="r" :index="i" :parts="parts[i]">
            <p class="whitespace-pre-wrap break-words">
              <template v-if="parts[i]">
                <template v-for="(p, j) in parts[i]" :key="j">
                  <mark v-if="p.op !== 'equal'" class="m3-response-compare__diff rounded-sm bg-tertiary-container text-on-tertiary-container">{{ p.text }}</mark>
                  <template v-else>{{ p.text }}</template>
                </template>
              </template>
              <template v-else>{{ r.content }}</template>
            </p>
          </slot>
        </div>

        <footer
          v-if="!hidePick || ratable || r.meta || $slots.footer"
          class="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-outline-variant px-4 py-2"
        >
          <span v-if="r.meta" class="text-body-small tabular-nums text-on-surface-variant">{{ r.meta }}</span>
          <MRating
            v-if="ratable"
            :model-value="ratings[r.id] ?? 0"
            :max="maxRating"
            :size="20"
            :aria-label="formatMessage(t.aiRateResponse, { label: labelOf(r, i) }, t.lang)"
            @update:model-value="rate(r, $event)"
          />
          <slot name="footer" :response="r" :selected="selected === r.id" />
          <span class="flex-1" />
          <MButton
            v-if="!hidePick"
            :variant="selected === r.id ? 'filled' : 'tonal'"
            size="sm"
            :icon="selected === r.id ? 'check' : 'thumb_up'"
            :aria-pressed="selected === r.id"
            @click="pick(r)"
          >{{ selected === r.id ? t.aiPreferred : t.aiPreferThis }}</MButton>
        </footer>
      </article>
    </div>
  </div>
</template>

<style>
.m3-response-compare__grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--m3-col-min, 280px)), 1fr));
}
.m3-response-compare__diff {
  padding: 0 1px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
</style>
