<script lang="ts">
/** A step of a solution or proof */
export interface ProofStep {
  /** The expression of this step, shown as written (`2x + 3 = 7`) */
  expr?: string
  /** The same in TeX, for the `#expr` slot (e.g. typeset with MMath from `/math-tex`); shown as is without one */
  tex?: string
  /** Words instead of, or after, the expression */
  text?: string
  /** Why it follows: the rule or the move (`subtract 3 from both sides`) */
  reason?: string
  /** Finer steps inside this one, behind a "Show details" toggle */
  substeps?: ProofStep[]
  id?: string
}
</script>

<script setup lang="ts">
/**
 * A step-by-step solution or proof: each step's expression with its justification beside it, numbered down a rail,
 * with finer substeps folded under a toggle. `stepwise` reveals one step at a time (Next, Show all, Start over), for
 * teaching or self-checking; each reveal is announced to screen readers. Expressions show as written (in the mono
 * font) unless the `#expr` slot typesets them, e.g. with MMath from `/math-tex`.
 *
 * No dependencies: from the `/math` entry point. Not an M3 spec component.
 *
 * @slot expr Replaces a step's expression: `{ step, index, path }` (`path`: indexes from the top, for substeps)
 * @slot reason Replaces a step's justification: `{ step, index, path }`
 * @slot controls Replaces the stepwise buttons: `{ next, showAll, restart, revealed, total }`
 * @event update:revealed How many top-level steps are shown, in stepwise mode (v-model:revealed)
 * @event complete Every step is shown (stepwise mode)
 */
import { computed, ref, watch } from 'vue'
import MButton from './MButton.vue'
import MProofStepList from './_MProofStepList.vue'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    steps?: ProofStep[]
    /** One step at a time, with Next / Show all / Start over */
    stepwise?: boolean
    /** How many steps are shown in stepwise mode (v-model:revealed); default 1 */
    revealed?: number
    /** Step numbers down a rail */
    numbered?: boolean
    /** Substeps start unfolded */
    expandAll?: boolean
    /** The buttons in stepwise mode */
    controls?: boolean
  }>(),
  { steps: () => [], stepwise: false, revealed: undefined, numbered: true, expandAll: false, controls: true },
)

const emit = defineEmits<{ 'update:revealed': [number]; complete: [] }>()

const locale = useLocale()
const count = ref(props.revealed ?? 1)
watch(() => props.revealed, (v) => { if (v != null) count.value = v })

const total = computed(() => props.steps.length)
const shown = computed(() => (props.stepwise ? Math.max(0, Math.min(count.value, total.value)) : Infinity))
const done = computed(() => !props.stepwise || shown.value >= total.value)

function set(n: number) {
  const v = Math.max(0, Math.min(total.value, n))
  if (v === count.value) return
  count.value = v
  emit('update:revealed', v)
  if (v >= total.value) emit('complete')
}
const next = () => set(count.value + 1)
const showAll = () => set(total.value)
const restart = () => set(1)

// What a screen reader hears after each reveal: the newest step
const announcement = computed(() => {
  if (!props.stepwise || shown.value < 1) return ''
  const s = props.steps[shown.value - 1]
  if (!s) return ''
  return `${locale.proofStep.replace('{n}', String(shown.value))}: ${[s.expr ?? s.tex ?? '', s.text ?? '', s.reason ?? ''].filter(Boolean).join(' — ')}`
})

defineExpose({ next, showAll, restart })
</script>

<template>
  <div class="m3-proof-steps">
    <MProofStepList :steps="steps" :shown="shown" :numbered="numbered" :path="[]" :expand-all="expandAll">
      <template v-if="$slots.expr" #expr="s"><slot name="expr" v-bind="s" /></template>
      <template v-if="$slots.reason" #reason="s"><slot name="reason" v-bind="s" /></template>
    </MProofStepList>

    <div v-if="stepwise && controls" class="mt-2 flex flex-wrap items-center gap-2">
      <slot name="controls" :next="next" :showAll="showAll" :restart="restart" :revealed="shown" :total="total">
        <MButton v-if="!done" variant="tonal" icon="arrow_downward" @click="next">{{ locale.proofNext }}</MButton>
        <MButton v-if="!done" variant="text" @click="showAll">{{ locale.proofShowAll }}</MButton>
        <MButton v-if="shown > 1" variant="text" icon="restart_alt" @click="restart">{{ locale.proofRestart }}</MButton>
        <span class="ms-auto text-label-medium text-on-surface-variant tabular-nums" aria-hidden="true">{{ shown }} / {{ total }}</span>
      </slot>
    </div>
    <div class="sr-only" aria-live="polite">{{ announcement }}</div>
  </div>
</template>

<style>
.m3-proof-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.m3-proof-sub {
  margin-top: 8px;
  padding-inline-start: 12px;
  border-inline-start: 2px solid var(--color-outline-variant);
}
.m3-proof-row {
  display: flex;
  gap: 12px;
}
.m3-proof-rail {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
}
.m3-proof-badge {
  display: grid;
  place-items: center;
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  border-radius: 9999px;
  background: var(--color-secondary-container);
  color: var(--color-on-secondary-container);
  font-size: var(--text-label-medium, 12px);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.m3-proof-sub .m3-proof-badge {
  min-width: 24px;
  height: 24px;
  background: var(--color-surface-container-high);
  color: var(--color-on-surface-variant);
  font-size: 11px;
}
.m3-proof-line {
  flex: 1;
  width: 2px;
  margin-top: 4px;
  border-radius: 1px;
  background: var(--color-outline-variant);
}
.m3-proof-expr {
  color: var(--color-on-surface);
  font-size: var(--text-title-medium, 16px);
  line-height: 28px;
  overflow-wrap: anywhere;
}
.m3-proof-text {
  font-size: var(--text-body-large, 16px);
}
.m3-proof-reason {
  color: var(--color-on-surface-variant);
  font-size: var(--text-body-medium, 14px);
  font-style: italic;
}
</style>
