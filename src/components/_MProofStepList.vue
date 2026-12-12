<script setup lang="ts">
// Internal: one level of MProofSteps' list; renders itself again for substeps. `shown` caps how many steps are
// visible (stepwise reveal, top level only); everything below a visible step shows once expanded.
import { ref } from 'vue'
import MButton from './MButton.vue'
import MCollapse from './MCollapse.vue'
import { useLocale } from '../composables/useLocale'
import type { ProofStep } from './MProofSteps.vue'

defineOptions({ name: 'MProofStepList' })

interface StepScope { step: ProofStep; index: number; path: number[] }
defineSlots<{
  expr?: (scope: StepScope) => unknown
  reason?: (scope: StepScope) => unknown
}>()

const props = defineProps<{
  steps: ProofStep[]
  /** How many are shown (Infinity: all) */
  shown: number
  numbered: boolean
  /** Where this list sits: [] at the top, [2] inside step 3… */
  path: number[]
  expandAll: boolean
}>()

const locale = useLocale()
const open = ref<Record<number, boolean>>({})
const isOpen = (i: number) => open.value[i] ?? props.expandAll
const toggle = (i: number) => { open.value = { ...open.value, [i]: !isOpen(i) } }
const number = (i: number) => [...props.path.map((p) => p + 1), i + 1].join('.')
</script>

<template>
  <ol class="m3-proof-list" :class="{ 'm3-proof-sub': path.length }">
    <li v-for="(step, i) in steps" :key="step.id ?? i" class="m3-proof-item">
      <MCollapse :open="i < shown">
        <div class="m3-proof-row">
          <div v-if="numbered" class="m3-proof-rail" aria-hidden="true">
            <span class="m3-proof-badge">{{ number(i) }}</span>
            <span v-if="i < steps.length - 1 && i + 1 < shown" class="m3-proof-line" />
          </div>
          <div class="min-w-0 flex-1 pb-4">
            <span class="sr-only">{{ locale.proofStep.replace('{n}', number(i)) }}</span>
            <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <div v-if="step.expr || step.tex || step.text || $slots.expr" class="m3-proof-expr min-w-0">
                <slot name="expr" :step="step" :index="i" :path="[...path, i]">
                  <span v-if="step.expr || step.tex" class="font-mono">{{ step.expr ?? step.tex }}</span>
                  <span v-if="step.text" class="m3-proof-text" :class="{ 'ms-2': step.expr || step.tex }">{{ step.text }}</span>
                </slot>
              </div>
              <div v-if="step.reason || $slots.reason" class="m3-proof-reason">
                <slot name="reason" :step="step" :index="i" :path="[...path, i]">{{ step.reason }}</slot>
              </div>
            </div>
            <template v-if="step.substeps?.length">
              <MButton
                variant="text"
                size="xs"
                :icon="isOpen(i) ? 'expand_less' : 'expand_more'"
                icon-pos="trailing"
                class="-ms-3 mt-1"
                :aria-expanded="isOpen(i)"
                @click="toggle(i)"
              >
                {{ isOpen(i) ? locale.proofHideSubsteps : locale.proofShowSubsteps }}
              </MButton>
              <MCollapse :open="isOpen(i)">
                <MProofStepList :steps="step.substeps" :shown="Infinity" :numbered="numbered" :path="[...path, i]" :expand-all="expandAll">
                  <template v-if="$slots.expr" #expr="s"><slot name="expr" v-bind="s" /></template>
                  <template v-if="$slots.reason" #reason="s"><slot name="reason" v-bind="s" /></template>
                </MProofStepList>
              </MCollapse>
            </template>
          </div>
        </div>
      </MCollapse>
    </li>
  </ol>
</template>
