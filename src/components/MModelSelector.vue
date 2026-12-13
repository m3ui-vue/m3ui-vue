<script lang="ts">
/** A built-in model capability (shown as a chip with its icon); any other string shows as a plain chip */
export type AiModelCapability = 'vision' | 'tools' | 'reasoning' | 'audio' | 'code' | 'web'

/** A model MModelSelector offers */
export interface AiModel {
  /** The value v-model takes */
  value: string
  /** The name shown */
  label: string
  /** Who makes it; models are grouped by it */
  provider?: string
  /** A Material Symbol for the provider's avatar (else its initial) */
  providerIcon?: string
  /** A logo URL for the provider's avatar */
  providerSrc?: string
  /** A line under the name */
  description?: string
  /** What it can do: `vision`, `tools`, `reasoning`, `audio`, `code`, `web`, or your own words */
  capabilities?: (AiModelCapability | (string & {}))[]
  /** Its context window, in tokens (shown compact: "200K context") */
  context?: number
  /** Relative speed, 1–3 (bolts) */
  speed?: number
  /** Relative cost, 1–3 ($) */
  cost?: number
  /** A short tag after the name ("New", "Beta") */
  badge?: string
  /** Shown but can't be picked */
  disabled?: boolean
}
</script>

<script setup lang="ts">
/**
 * A model picker for an AI chat. Not an M3 component (built from M3 pieces). Each model shows its provider's
 * avatar (logo, icon or initial), name, a description, capability chips (vision, tools, reasoning…), its context
 * window and speed / cost hints; models are grouped by provider and a search field filters them by name, provider,
 * description or capability. The `menu` variant is a pill button that opens the list in a dropdown (put it in
 * MPromptInput's `#model` slot); the `list` variant is the list itself, for a settings page or a side panel. Arrow
 * keys move through the list from the search field, Enter picks, Escape closes the menu.
 *
 * @slot trigger Replaces the menu's button; `model` (the chosen one), `open`, `toggle()`
 * @slot model Replaces a row's content; `model`, `selected`, `active`
 * @event change A model was picked (also updates v-model)
 */
import { computed, nextTick, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MAvatar from './MAvatar.vue'
import MPortal from './_MPortal.vue'
import MModelList from './_MModelList.vue'
import { useLocale } from '../composables/useLocale'
import { DROPDOWN_TRANSITION, useDropdownPopup } from '../composables/_useDropdownPopup'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** The models */
    models: AiModel[]
    /** A dropdown behind a pill button, or the list inline */
    variant?: 'menu' | 'list'
    /** Shows the search field (default: when there are more than 5 models) */
    searchable?: boolean
    /** Groups the models under their provider */
    grouped?: boolean
    /** Shows the capability chips, context window and speed / cost hints */
    details?: boolean
    /** Accessible name (default: the locale's "Model") */
    label?: string
    /** Disables the menu button */
    disabled?: boolean
    /** The menu button's look: a quiet pill (like MPromptInput's own picker) or a tonal one */
    buttonVariant?: 'text' | 'tonal'
  }>(),
  { variant: 'menu', searchable: undefined, grouped: true, details: true, disabled: false, buttonVariant: 'text' },
)

/** The chosen model's value (v-model) */
const model = defineModel<string>()
const emit = defineEmits<{ change: [model: AiModel] }>()

const t = useLocale()
const id = useId()
const current = computed(() => props.models.find((m) => m.value === model.value))
const isSearchable = computed(() => props.searchable ?? props.models.length > 5)

const open = ref(false)
const buttonEl = ref<HTMLElement>()
const panelEl = ref<HTMLElement>()
const listRef = ref<InstanceType<typeof MModelList>>()

function close(refocus = false) {
  open.value = false
  if (refocus) nextTick(() => buttonEl.value?.focus())
}
function toggle() {
  if (props.disabled) return
  open.value = !open.value
}
watch(open, (v) => {
  if (v) {
    listRef.value?.reset()
    nextTick(() => listRef.value?.focus())
  }
})

const { style: panelPos } = useDropdownPopup({
  open: () => open.value,
  anchor: buttonEl,
  popup: panelEl,
  close: () => close(),
  width: (a) => Math.max(a.width, 340),
  escape: () => close(true),
})

function pick(m: AiModel) {
  model.value = m.value
  emit('change', m)
  if (props.variant === 'menu') close(true)
}

function avatarProps(m: AiModel) {
  if (m.providerSrc) return { src: m.providerSrc, alt: m.provider }
  if (m.providerIcon) return { icon: m.providerIcon }
  return { name: m.provider ?? m.label }
}
</script>

<template>
  <MModelList
    v-if="variant === 'list'"
    v-bind="$attrs"
    class="m3-model-selector m3-model-selector--list"
    :models="models"
    :model-value="model"
    :searchable="isSearchable"
    :grouped="grouped"
    :details="details"
    :label="label"
    @select="pick"
  >
    <template v-if="$slots.model" #model="s"><slot name="model" v-bind="s" /></template>
  </MModelList>

  <div v-else v-bind="$attrs" class="m3-model-selector inline-flex max-w-full">
    <span ref="buttonEl" class="inline-flex max-w-full">
      <slot name="trigger" :model="current" :open="open" :toggle="toggle">
        <button
          type="button"
          class="m3-model-selector__button relative flex h-10 max-w-full items-center gap-2 rounded-full pe-2 ps-1.5 text-label-large outline-none focus-visible:outline-2 focus-visible:outline-secondary disabled:opacity-38"
          :class="buttonVariant === 'tonal' ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant'"
          :disabled="disabled"
          aria-haspopup="listbox"
          :aria-expanded="open"
          :aria-controls="open ? `${id}-panel` : undefined"
          :aria-label="`${label ?? t.aiModel}: ${current?.label ?? ''}`"
          @click="toggle"
        >
          <span class="m3-model-selector__layer pointer-events-none absolute inset-0 rounded-full bg-on-surface opacity-0 transition-opacity duration-150" aria-hidden="true" />
          <MAvatar v-if="current" v-bind="avatarProps(current)" :size="28" class="shrink-0" />
          <span class="truncate" :class="!current && 'ps-1.5'">{{ current?.label ?? label ?? t.aiModel }}</span>
          <MIcon name="arrow_drop_down" :size="20" class="shrink-0 transition-transform duration-200" :class="open && 'rotate-180'" />
        </button>
      </slot>
    </span>

    <MPortal>
      <Transition v-bind="DROPDOWN_TRANSITION">
        <div
          v-if="open"
          :id="`${id}-panel`"
          ref="panelEl"
          class="m3-model-selector__panel fixed z-500 flex max-h-[min(480px,calc(100vh-16px))] flex-col overflow-hidden rounded-2xl bg-surface-container pb-2 pt-2 shadow-elevation-2"
          :style="panelPos"
        >
          <MModelList
            ref="listRef"
            :models="models"
            :model-value="model"
            :searchable="isSearchable"
            :grouped="grouped"
            :details="details"
            :label="label"
            scroll
            @select="pick"
          >
            <template v-if="$slots.model" #model="s"><slot name="model" v-bind="s" /></template>
          </MModelList>
        </div>
      </Transition>
    </MPortal>
  </div>
</template>

<style>
.m3-model-selector__button:not(:disabled):hover .m3-model-selector__layer { opacity: 0.08; }
.m3-model-selector__button:not(:disabled):active .m3-model-selector__layer { opacity: 0.1; }
</style>
