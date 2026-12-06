<script setup lang="ts">
/**
 * Explains why the app needs a permission before the system asks for it (Android's "request rationale"): an M3
 * dialog with the permission's icon, what it's for, "Continue" (then the system's own prompt) and "Not now". Once
 * the user has denied it for good, the system no longer asks, so `denied` turns it into the way out: what to
 * change and an "Open settings" button. Not an M3 spec component; built on MDialog.
 *
 * `@m3ui-vue/capacitor`'s `usePermission()` drives it from a Capacitor plugin's `checkPermissions`/`requestPermissions`.
 *
 * @slot default Replaces the text (a list of what the permission enables, an illustration)
 * @event allow "Continue": the moment to ask the system
 * @event dismiss "Not now", Escape, back or the scrim
 * @event settings "Open settings" (only with `denied`)
 */
import MDialog from './MDialog.vue'
import MButton from './MButton.vue'
import MIcon from './MIcon.vue'
import { useLocale } from '../composables/useLocale'

withDefaults(
  defineProps<{
    modelValue: boolean
    /** The permission's Material Symbol (photo_camera, location_on, notifications, mic…) */
    icon?: string
    title: string
    /** What the app does with it, in one or two sentences */
    text?: string
    /** Denied for good: the system won't ask again, so it offers the settings instead */
    denied?: boolean
    /** The text once denied (default: `text`) */
    deniedText?: string
    /** Hide "Open settings" when the app can't open them */
    settings?: boolean
  }>(),
  { settings: true },
)

const emit = defineEmits<{ 'update:modelValue': [boolean]; allow: []; dismiss: []; settings: [] }>()
const locale = useLocale()

// Each button closes it first, so the system's prompt (or the settings) never opens over it
function act(event: 'allow' | 'settings') {
  emit('update:modelValue', false)
  if (event === 'allow') emit('allow')
  else emit('settings')
}

function onModel(open: boolean) {
  if (open) return
  emit('update:modelValue', false)
  emit('dismiss')
}
</script>

<template>
  <MDialog :model-value="modelValue" :title="title" max-width="max-w-[400px]" :closable="false" class="m3-permission-prompt" @update:model-value="onModel">
    <template v-if="icon" #icon>
      <MIcon :name="icon" :size="24" />
    </template>
    <slot>
      <p class="text-body-medium text-on-surface-variant">{{ (denied && deniedText) || text }}</p>
    </slot>
    <template #actions>
      <MButton variant="text" @click="onModel(false)">{{ denied && !settings ? locale.close : locale.permissionNotNow }}</MButton>
      <MButton v-if="!denied" variant="text" @click="act('allow')">{{ locale.permissionAllow }}</MButton>
      <MButton v-else-if="settings" variant="text" @click="act('settings')">{{ locale.openSettings }}</MButton>
    </template>
  </MDialog>
</template>
