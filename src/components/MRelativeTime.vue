<script setup lang="ts">
/**
 * Renders a timestamp as human-readable relative text ("5 minutes ago", "in 2 hours") that keeps itself up to
 * date, formatted with the native Intl.RelativeTimeFormat. It renders a semantic `<time>` element, and hovering
 * it shows the full absolute date.
 */
import { computed, onUnmounted, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { intlRelative, relativeParts } from '../composables/_intl'

const props = withDefaults(
  defineProps<{
    /** Required. The timestamp to format: an ISO string, epoch milliseconds, or a Date */
    value: string | number | Date
    /** BCP-47 locale tag (e.g. 'es-ES'). Defaults to the app's locale (via createM3UI/useLocale), then the browser's locale. */
    locale?: string
  }>(),
  {},
)

const appLocale = useLocale()
const resolvedLocale = computed(() => props.locale ?? appLocale.lang)

const date = computed(() => new Date(props.value))
const now = ref(Date.now())

let timer: ReturnType<typeof setTimeout> | undefined

// Re-render at a cadence that matches the current magnitude: no point re-checking every second once it's
// already saying "3 hours ago"
function scheduleNext() {
  clearTimeout(timer)
  const { tick } = relativeParts(date.value.getTime(), now.value)
  if (tick > 0) timer = setTimeout(() => { now.value = Date.now(); scheduleNext() }, tick)
}

watch(date, () => { now.value = Date.now(); scheduleNext() }, { immediate: true })
onUnmounted(() => clearTimeout(timer))

const formatted = computed(() => {
  const { value, unit } = relativeParts(date.value.getTime(), now.value)
  return intlRelative(resolvedLocale.value, { numeric: 'auto' }).format(value, unit)
})

const absolute = computed(() => date.value.toLocaleString(resolvedLocale.value))
</script>

<template>
  <time :datetime="date.toISOString()" :title="absolute">{{ formatted }}</time>
</template>
