<script setup lang="ts">
// The searchable, provider-grouped list of models behind MModelSelector (its `list` variant, and the panel of its
// `menu` variant). A listbox whose active option follows the arrow keys from the search field
// (aria-activedescendant), so typing and moving never fight over focus.
import { computed, nextTick, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MAvatar from './MAvatar.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatCompact } from '../composables/_aiKit'
import type { AiModel } from './MModelSelector.vue'

const props = defineProps<{
  models: AiModel[]
  modelValue?: string
  searchable: boolean
  grouped: boolean
  /** Shows the capability chips, context and speed/cost hints */
  details: boolean
  /** Fills the box it's in and scrolls (the menu panel), instead of growing with its rows */
  scroll?: boolean
  label?: string
}>()
const emit = defineEmits<{ select: [model: AiModel] }>()
defineSlots<{ model?: (p: { model: AiModel; selected: boolean; active: boolean }) => unknown }>()

const t = useLocale()
const id = useId()
const query = ref('')
const searchEl = ref<HTMLInputElement>()
const listEl = ref<HTMLElement>()

const CAPS: Record<string, { icon: string; key: keyof typeof t }> = {
  vision: { icon: 'visibility', key: 'aiCapVision' },
  tools: { icon: 'build', key: 'aiCapTools' },
  reasoning: { icon: 'psychology', key: 'aiCapReasoning' },
  audio: { icon: 'graphic_eq', key: 'aiCapAudio' },
  code: { icon: 'code', key: 'aiCapCode' },
  web: { icon: 'travel_explore', key: 'aiCapWeb' },
}
function cap(c: string) {
  const known = CAPS[c]
  return known ? { icon: known.icon, label: String(t[known.key]) } : { icon: 'label', label: c }
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const filtered = computed(() => {
  const q = norm(query.value.trim())
  if (!q) return props.models
  return props.models.filter((m) =>
    [m.label, m.provider, m.description, ...(m.capabilities ?? []).map((c) => cap(c).label)].some((s) => s && norm(s).includes(q)),
  )
})

interface Group { provider: string; models: AiModel[] }
const groups = computed<Group[]>(() => {
  if (!props.grouped) return [{ provider: '', models: filtered.value }]
  const map = new Map<string, AiModel[]>()
  for (const m of filtered.value) {
    const k = m.provider ?? ''
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(m)
  }
  return [...map].map(([provider, models]) => ({ provider, models }))
})
const flat = computed(() => groups.value.flatMap((g) => g.models))
const enabled = computed(() => flat.value.filter((m) => !m.disabled))

const active = ref<string | undefined>(props.modelValue)
watch(filtered, () => {
  if (!enabled.value.some((m) => m.value === active.value)) active.value = enabled.value[0]?.value
})
const optionId = (m: AiModel) => `${id}-opt-${m.value.replace(/[^\w-]/g, '_')}`

function move(delta: number | 'first' | 'last') {
  const list = enabled.value
  if (!list.length) return
  const i = list.findIndex((m) => m.value === active.value)
  const next = delta === 'first' ? 0 : delta === 'last' ? list.length - 1 : (i < 0 ? (delta > 0 ? 0 : list.length - 1) : (i + delta + list.length) % list.length)
  active.value = list[next]!.value
  nextTick(() => listEl.value?.querySelector(`#${CSS.escape(optionId(list[next]!))}`)?.scrollIntoView?.({ block: 'nearest' }))
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') move(1)
  else if (e.key === 'ArrowUp') move(-1)
  else if (e.key === 'Home' && !query.value) move('first')
  else if (e.key === 'End' && !query.value) move('last')
  else if (e.key === 'Enter') {
    const m = enabled.value.find((x) => x.value === active.value)
    if (m) emit('select', m)
  } else return
  e.preventDefault()
}

function choose(m: AiModel) {
  if (m.disabled) return
  active.value = m.value
  emit('select', m)
}

function avatarProps(m: AiModel) {
  if (m.providerSrc) return { src: m.providerSrc, alt: m.provider }
  if (m.providerIcon) return { icon: m.providerIcon }
  return { name: m.provider ?? m.label }
}
const level = (n?: number) => Math.max(0, Math.min(3, Math.round(n ?? 0)))

function focus() {
  ;(searchEl.value ?? listEl.value)?.focus()
}
defineExpose({ focus, reset: () => { query.value = ''; active.value = props.modelValue } })
</script>

<template>
  <div class="m3-model-list flex min-h-0 flex-col" :class="scroll && 'h-full'">
    <div v-if="searchable" class="shrink-0 px-3 pb-2 pt-1">
      <div class="flex h-10 items-center gap-2 rounded-full bg-surface-container-highest px-3 text-on-surface-variant focus-within:outline-2 focus-within:outline-secondary">
        <MIcon name="search" :size="20" />
        <input
          ref="searchEl"
          v-model="query"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="true"
          :aria-controls="`${id}-list`"
          :aria-activedescendant="active && flat.some((m) => m.value === active) ? optionId(flat.find((m) => m.value === active)!) : undefined"
          class="min-w-0 flex-1 bg-transparent text-body-large text-on-surface outline-none placeholder:text-on-surface-variant"
          :placeholder="t.aiSearchModels"
          :aria-label="t.aiSearchModels"
          @keydown="onKeydown"
        >
      </div>
    </div>

    <div
      :id="`${id}-list`"
      ref="listEl"
      role="listbox"
      :aria-label="label ?? t.aiModel"
      :tabindex="searchable ? -1 : 0"
      :aria-activedescendant="!searchable && active ? optionId(flat.find((m) => m.value === active) ?? flat[0]!) : undefined"
      class="min-h-0 outline-none"
      :class="scroll && 'flex-1 overflow-y-auto overscroll-contain'"
      @keydown="!searchable && onKeydown($event)"
    >
      <p v-if="!flat.length" class="px-4 py-6 text-center text-body-medium text-on-surface-variant">{{ t.aiNoModels }}</p>
      <div v-for="g in groups" :key="g.provider" role="group" :aria-label="g.provider || undefined">
        <div v-if="grouped && g.provider" class="px-4 pb-1 pt-3 text-label-medium text-on-surface-variant" aria-hidden="true">{{ g.provider }}</div>
        <div
          v-for="m in g.models"
          :id="optionId(m)"
          :key="m.value"
          role="option"
          :aria-selected="m.value === modelValue"
          :aria-disabled="m.disabled || undefined"
          :data-active="m.value === active || undefined"
          class="m3-model-list__row relative mx-2 flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5"
          :class="[
            m.value === modelValue ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface',
            m.disabled && 'cursor-default opacity-38',
          ]"
          @click="choose(m)"
          @pointermove="!m.disabled && (active = m.value)"
        >
          <span class="m3-model-list__layer pointer-events-none absolute inset-0 rounded-[inherit] bg-on-surface opacity-0 transition-opacity duration-150" aria-hidden="true" />
          <slot name="model" :model="m" :selected="m.value === modelValue" :active="m.value === active">
            <MAvatar v-bind="avatarProps(m)" :size="32" class="mt-0.5 shrink-0" />
            <span class="flex min-w-0 flex-1 flex-col gap-1">
              <span class="flex min-w-0 items-center gap-2">
                <span class="truncate text-title-small">{{ m.label }}</span>
                <span v-if="m.badge" class="shrink-0 rounded-full bg-tertiary-container px-2 text-label-small leading-5 text-on-tertiary-container">{{ m.badge }}</span>
              </span>
              <span v-if="m.description" class="text-body-small" :class="m.value === modelValue ? '' : 'text-on-surface-variant'">{{ m.description }}</span>
              <span v-if="details && (m.capabilities?.length || m.context || m.speed || m.cost)" class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span v-if="m.capabilities?.length" class="flex flex-wrap gap-1">
                  <span
                    v-for="c in m.capabilities"
                    :key="c"
                    class="inline-flex h-6 items-center gap-1 rounded-lg border border-outline-variant px-1.5 text-label-small"
                    :class="m.value === modelValue ? 'border-on-secondary-container/30' : 'text-on-surface-variant'"
                  >
                    <MIcon :name="cap(c).icon" :size="14" />{{ cap(c).label }}
                  </span>
                </span>
                <span v-if="m.context" class="text-label-small tabular-nums" :class="m.value === modelValue ? '' : 'text-on-surface-variant'">
                  {{ formatMessage(t.aiContextWindow, { size: formatCompact(m.context, t.lang) }, t.lang) }}
                </span>
                <span v-if="m.speed" class="inline-flex" role="img" :aria-label="formatMessage(t.aiSpeedLevel, { level: level(m.speed) }, t.lang)">
                  <MIcon v-for="n in 3" :key="n" name="bolt" :size="14" :filled="n <= level(m.speed)" :class="n <= level(m.speed) ? 'text-primary' : 'text-outline-variant'" />
                </span>
                <span v-if="m.cost" class="inline-flex text-label-small font-medium" role="img" :aria-label="formatMessage(t.aiCostLevel, { level: level(m.cost) }, t.lang)">
                  <span v-for="n in 3" :key="n" :class="n <= level(m.cost) ? 'text-tertiary' : 'text-outline-variant'" aria-hidden="true">$</span>
                </span>
              </span>
            </span>
            <MIcon v-if="m.value === modelValue" name="check" :size="20" class="mt-1.5 shrink-0" />
          </slot>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
.m3-model-list__row:not([aria-disabled]):hover .m3-model-list__layer,
.m3-model-list__row[data-active] .m3-model-list__layer { opacity: 0.08; }
.m3-model-list__row:not([aria-disabled]):active .m3-model-list__layer { opacity: 0.1; }
/* The active option while the list (or its search field) has focus: aria-activedescendant's visible cursor */
.m3-model-list [role='listbox']:focus .m3-model-list__row[data-active],
.m3-model-list:has(input:focus) .m3-model-list__row[data-active] { outline: 2px solid var(--color-secondary); outline-offset: -2px; }
</style>
