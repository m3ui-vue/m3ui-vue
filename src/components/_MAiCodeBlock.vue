<script setup lang="ts">
// A fenced code block inside MAiMessage: language label and a copy button over a scrolling <pre>.
import MCopyButton from './MCopyButton.vue'
import { useLocale } from '../composables/useLocale'

defineProps<{ code: string; lang?: string }>()
const t = useLocale()
</script>

<template>
  <div class="m3-ai-code my-3 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-highest" dir="ltr">
    <div class="flex items-center justify-between gap-2 ps-4 pe-1 pt-1 text-label-medium text-on-surface-variant">
      <span class="truncate font-mono">{{ lang || t.code }}</span>
      <MCopyButton :value="code" :label="t.codeCopy" size="xs" />
    </div>
    <pre class="overflow-x-auto px-4 pb-3 pt-1 font-mono text-[0.8125rem] leading-relaxed text-on-surface"><code>{{ code }}</code></pre>
  </div>
</template>
