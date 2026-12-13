<script setup lang="ts">
// Internal (not exported): MApiRequest's editable key / value table (query params, path variables, headers, form
// fields), as in Postman: a checkbox to include a row, key and value inputs, a remove button, and an empty last row
// that becomes a real one as you type in it. The rows are keyed by index and the empty row is the last item of the
// same list, so the input you're typing in stays the same element when it turns into a row.
import { computed } from 'vue'
import MCheckbox from './MCheckbox.vue'
import MIconButton from './MIconButton.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import type { ApiKeyValue } from '../composables/apiRequest'

const props = withDefaults(
  defineProps<{
    modelValue: ApiKeyValue[]
    /** Keys are fixed (path variables): no checkbox, no removing, no new rows */
    lockedKeys?: boolean
    /** Names offered while typing a key (header names) */
    keySuggestions?: string[]
    label: string
  }>(),
  { lockedKeys: false },
)
const emit = defineEmits<{ 'update:modelValue': [rows: ApiKeyValue[]] }>()
const t = useLocale()
const listId = `m3-kv-${Math.random().toString(36).slice(2, 8)}`

const rows = computed(() => (props.lockedKeys ? props.modelValue : [...props.modelValue, { key: '', value: '', enabled: true, ghost: true }]))

function set(i: number, patch: Partial<ApiKeyValue>) {
  const next = props.modelValue.map((r) => ({ ...r }))
  if (i >= next.length) next.push({ key: '', value: '', enabled: true, ...patch })
  else next[i] = { ...next[i]!, ...patch }
  emit('update:modelValue', next)
}
function remove(i: number) {
  emit('update:modelValue', props.modelValue.filter((_, k) => k !== i))
}
const input = 'h-9 w-full min-w-0 bg-transparent px-2 text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant/70 focus:bg-surface-container-highest'
</script>

<template>
  <div class="overflow-x-auto rounded-md border border-outline-variant" role="table" :aria-label="label">
    <div role="row" class="grid border-b border-outline-variant bg-surface-container text-label-medium text-on-surface-variant" :class="lockedKeys ? 'grid-cols-[minmax(8rem,1fr)_minmax(10rem,2fr)]' : 'grid-cols-[2.75rem_minmax(8rem,1fr)_minmax(10rem,2fr)_2.5rem]'">
      <span v-if="!lockedKeys" role="columnheader" class="sr-only">{{ t.apiInclude }}</span>
      <span role="columnheader" class="px-2 py-1.5">{{ t.apiKey }}</span>
      <span role="columnheader" class="border-s border-outline-variant px-2 py-1.5">{{ t.apiValue }}</span>
      <span v-if="!lockedKeys" role="columnheader" class="sr-only">{{ t.apiRemoveRow }}</span>
    </div>
    <div
      v-for="(r, i) in rows"
      :key="i"
      role="row"
      class="grid items-center border-b border-outline-variant last:border-0"
      :class="[lockedKeys ? 'grid-cols-[minmax(8rem,1fr)_minmax(10rem,2fr)]' : 'grid-cols-[2.75rem_minmax(8rem,1fr)_minmax(10rem,2fr)_2.5rem]', r.enabled === false && 'text-on-surface-variant']"
      :data-kv-row="'ghost' in r ? 'new' : i"
    >
      <span v-if="!lockedKeys" role="cell" class="flex justify-center">
        <MCheckbox
          v-if="!('ghost' in r)"
          :model-value="r.enabled !== false"
          :aria-label="formatMessage(t.apiIncludeRow, { name: r.key || t.apiKey })"
          @update:model-value="(v: boolean) => set(i, { enabled: v })"
        />
      </span>
      <span role="cell" class="min-w-0">
        <span v-if="lockedKeys" class="block truncate px-2 font-mono text-body-medium text-on-surface">:{{ r.key }}</span>
        <input
          v-else
          :value="r.key"
          :class="[input, r.enabled === false && 'line-through']"
          :placeholder="t.apiKey"
          :aria-label="t.apiKey"
          :list="keySuggestions?.length ? listId : undefined"
          spellcheck="false"
          autocomplete="off"
          @input="set(i, { key: ($event.target as HTMLInputElement).value })"
        >
      </span>
      <span role="cell" class="min-w-0 border-s border-outline-variant">
        <input
          :value="r.value"
          :class="input"
          :placeholder="t.apiValue"
          :aria-label="lockedKeys ? r.key : formatMessage(t.apiValueOf, { name: r.key || t.apiKey })"
          spellcheck="false"
          autocomplete="off"
          @input="set(i, { value: ($event.target as HTMLInputElement).value })"
        >
      </span>
      <span v-if="!lockedKeys" role="cell" class="flex justify-center">
        <MIconButton v-if="!('ghost' in r)" icon="close" size="xs" :label="t.apiRemoveRow" @click="remove(i)" />
      </span>
    </div>
    <datalist v-if="keySuggestions?.length" :id="listId">
      <option v-for="s in keySuggestions" :key="s" :value="s" />
    </datalist>
  </div>
</template>
