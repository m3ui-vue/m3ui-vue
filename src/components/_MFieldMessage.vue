<script setup lang="ts">
/**
 * The line below a field (internal, not exported): its error (role=alert) or else its hint, under `id` (the id the
 * field's `aria-describedby` points to). Renders nothing without either.
 */
defineProps<{
  id?: string
  error?: string | null
  hint?: string
}>()
</script>

<template>
  <p v-if="error" :id="id" role="alert" class="px-4 text-body-small text-error">{{ error }}</p>
  <p v-else-if="hint" :id="id" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
</template>
