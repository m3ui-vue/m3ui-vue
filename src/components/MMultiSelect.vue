<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * Select multiple values with removable chips and an optional in-dropdown search.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the trigger.
 *
 * @slot no-results Custom content shown in the dropdown when no options match the search query
 * @event update:modelValue Emitted with the new array of selected values.
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import MSelectChips from './_MSelectChips.vue'
import { SELECT_PANEL_EXPRESSIVE, SELECT_PANEL_STANDARD } from '../composables/_selectMenuStyle'
import MSelectOption from './_MSelectOption.vue'
import { useSelectField, sameValue, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { useListboxNav } from '../composables/_useListboxNav'
import { computed, ref, nextTick, watch, watchEffect } from 'vue'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import MCheckbox from './MCheckbox.vue'
import { FIELD_ICON_BOX, FIELD_TRAILING_TOP, FIELD_VALUE, chipFieldPadding, type FieldEndInset } from '../composables/_fieldLayout'
import MFieldShell from './_MFieldShell.vue'

export interface MultiSelectOption {
  label: string
  value: unknown
  disabled?: boolean
}

// Root is a fragment (field div + a sibling Teleport for the dropdown panel), so Vue can't
// auto-apply a consumer's class/attrs to either one — forward them onto the field div below.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<SelectFieldBaseProps & {
    /** Selected values (any type — v-model) */
    modelValue: unknown[]
    /** The options to choose from; see `MultiSelectOption`. */
    options: MultiSelectOption[]
    /** Show search in dropdown */
    searchable?: boolean
    /** Max visible chips before "+N" */
    maxChips?: number
    /** Placeholder for search input in dropdown — defaults to the current locale's string */
    searchPlaceholder?: string
    /** Remove already-selected options from the dropdown */
    hideSelected?: boolean
  }>(),
  {
    tonal: () => globalDefault('MMultiSelect', 'tonal', false),
    modelValue: () => [],
    variant: 'filled',
    mode: 'docked',
    expressiveMenu: () => globalDefault('MMultiSelect', 'expressiveMenu', true),
    disabled: false,
    required: false,
    searchable: true,
    maxChips: 3,
    clearable: false,
    hideSelected: false,
  },
)

const emit = defineEmits<{ blur: []; 'update:modelValue': [unknown[]] }>()

const {
  validation, isDisabled, hasError, errorMessage, messageId, locale, id, rootAttrs, inputAttrs, controlId, describedBy,
  listId, optionId, open, modalOpen, expanded, layer, rootEl, fieldEl, dropdownEl, resolvedFieldBg, dropPos, onFocusOut,
} = useSelectField(props, {
  setValue: (v) => emit('update:modelValue', v as unknown[]),
  control: () => fieldEl.value?.querySelector<HTMLElement>('[tabindex]'),
  validationEl: () => fieldEl.value,
  close: () => close(),
  onBlur: () => emit('blur'),
})
const eq = sameValue
// Focused (from the keyboard too) looks like open: M3's focused field, 2dp primary indicator and primary label,
// instead of the browser's own outline
const focused = ref(false)
const highlighted = computed(() => expanded.value || focused.value)
const modalSearch = ref('')
const search = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const triggerEl = ref<HTMLElement | null>(null)

function includes(arr: unknown[], val: unknown): boolean {
  return arr.some((v) => eq(v, val))
}

const hasValue = computed(() => props.modelValue.length > 0)

const filteredOptions = computed(() => {
  let opts = props.options
  if (props.hideSelected) {
    opts = opts.filter((o) => !includes(props.modelValue, o.value))
  }
  if (!search.value) return opts
  const q = search.value.toLowerCase()
  return opts.filter((o) => o.label.toLowerCase().includes(q))
})

function labelOf(v: unknown) {
  return props.options.find((o) => eq(o.value, v))?.label ?? String(v)
}

function toggle(value: unknown) {
  const current = props.modelValue
  if (includes(current, value)) {
    emit('update:modelValue', current.filter((v) => !eq(v, value)))
  } else {
    emit('update:modelValue', [...current, value])
  }
}

function removeChip(value: unknown) {
  if (isDisabled.value) return
  emit('update:modelValue', props.modelValue.filter((v) => !eq(v, value)))
}

async function openDropdown() {
  if (isDisabled.value) return
  if (props.mode === 'modal') {
    modalOpen.value = true
    modalSearch.value = ''
    return
  }
  open.value = true
  search.value = ''
  await nextTick()
  searchInput.value?.focus()
}

function close() {
  // Closing from inside the list (its search box) gives the focus back to the field, not to the page
  if (dropdownEl.value?.contains(document.activeElement)) triggerEl.value?.focus()
  open.value = false
  modalOpen.value = false
  search.value = ''
  modalSearch.value = ''
}

const modalFilteredOptions = computed(() => {
  let opts = props.options
  if (props.hideSelected) {
    opts = opts.filter((o) => !includes(props.modelValue, o.value))
  }
  if (!modalSearch.value) return opts
  const q = modalSearch.value.toLowerCase()
  return opts.filter((o) => o.label.toLowerCase().includes(q))
})

// The docked list's keyboard (a multi-select listbox, as MSelect's): the arrows move an active option, Enter or Space
// checks or unchecks it and the list stays open. Without a search box the field keeps the focus; with one, the search
// box does, and letters, Space, Home and End stay with its text
const nav = useListboxNav({
  options: () => filteredOptions.value,
  isOpen: () => open.value,
  open: () => { openDropdown() },
  close: () => close(),
  selected: () => filteredOptions.value.findIndex((o) => includes(props.modelValue, o.value)),
  pick: (i) => { const opt = filteredOptions.value[i]; if (opt && !opt.disabled) toggle(opt.value) },
  listEl: dropdownEl,
  optionId,
  multiple: true,
  get editable() { return !!props.searchable },
})
// A new search starts with nothing active, as an editable combobox
watch(search, () => nav.setActive(-1))

function onTriggerKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') return onTriggerEscape(e)
  // Keys on a chip's remove button are the chip's
  if (e.target !== e.currentTarget || isDisabled.value) return
  if (props.mode === 'modal' || (open.value && props.searchable)) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (open.value || modalOpen.value) close(); else openDropdown() }
    return
  }
  nav.onKeydown(e)
}

function onTriggerEscape(e: KeyboardEvent) {
  // Used to close the list: keep it from also closing a dialog around the select
  if (open.value || modalOpen.value) e.stopPropagation()
  close()
}

// Chips wrap before the trailing controls; the label stops there too
const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-25' : 'end-13'))

const triggerClasses = computed(() => [
  'flex min-h-[56px] w-full min-w-0 items-center gap-1.5 flex-wrap outline-none',
  'transition-[border-color,box-shadow] duration-150',
  isDisabled.value ? 'cursor-not-allowed' : 'cursor-pointer',
].join(' '))
// The box's padding by layout (the rest of the box, the label and the icon come from _MFieldShell)
const shellPadding = computed(() => chipFieldPadding(hasValue.value || highlighted.value || !!props.labelAlwaysMinimized))


defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})

// rootEl / fieldEl (the dropdown's anchor, focus-leave) are the shell's root and box. Followed through its exposed
// refs, synchronously: the shell sets them after this component's own refs, and a list opening must find them
const shellRef = ref<InstanceType<typeof MFieldShell> | null>(null)
watchEffect(() => {
  rootEl.value = shellRef.value?.root ?? null
  fieldEl.value = shellRef.value?.field ?? null
}, { flush: 'sync' })
</script>

<template>
  <MFieldShell
    ref="shellRef"
    v-bind="rootAttrs()"
    :variant="variant"
    :tonal="tonal"
    :label-position="labelPosition"
    :label-always-minimized="labelAlwaysMinimized"
    :label-alignment="labelAlignment"
    :label-expanded-alignment="labelExpandedAlignment"
    :label="label"
    :required="required"
    :label-id="`${id}-label`"
    :leading-icon="leadingIcon"
    :leading-icon-filled="leadingIconFilled"
    :disabled="isDisabled"
    :error="hasError"
    :right-inset="rightInset"
    :field-bg="fieldBg"
    :floated="highlighted || hasValue"
    :label-active="highlighted"
    :box-active="highlighted"
    :has-message="!!(errorMessage || hint)"
    :padding="shellPadding"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle }">
      <!-- Trigger field -->
      <div
        v-bind="inputAttrs()"
        :id="controlId()"
        ref="triggerEl"
        :class="[triggerClasses, boxClass]"
        :style="boxStyle"
        :role="searchable ? 'button' : 'combobox'"
        :tabindex="isDisabled ? -1 : 0"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        :aria-expanded="open || modalOpen"
        aria-haspopup="listbox"
        :aria-controls="open ? listId : undefined"
        :aria-activedescendant="!searchable && mode === 'docked' ? nav.activeId.value : undefined"
        :aria-labelledby="label ? `${id}-label` : undefined"
        @click="open ? close() : openDropdown()"
        @keydown="onTriggerKeydown"
        @focus="focused = true"
        @blur="focused = false"
      >
        <template v-if="hasValue">
          <MSelectChips :values="modelValue" :label-of="labelOf" :max="maxChips" :disabled="isDisabled" @remove="removeChip" />
        </template>
        <span v-else-if="!open" :class="[FIELD_VALUE, 'text-body-large text-on-surface-variant opacity-0']">
          {{ placeholder }}
        </span>
      </div>
    </template>

    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <!-- Compose's trailing slot: 48dp boxes flush with the end edge (see _fieldLayout's FIELD_TRAILING): the
           clear button, then the arrow (ExposedDropdownMenuDefaults.TrailingIcon, 12dp from the edge) -->
      <div :class="FIELD_TRAILING_TOP">
        <span v-if="clearable && hasValue && !isDisabled" :class="FIELD_ICON_BOX">
          <button
            :aria-label="locale.clear"
            type="button"
            @click.stop="emit('update:modelValue', []); close()"
            class="pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
          >
            <MIcon name="close" :size="18" />
          </button>
        </span>
        <span :class="FIELD_ICON_BOX">
          <MIcon
            name="arrow_drop_down"
            :size="24"
            class="transition-transform duration-200"
            :class="[
              open || modalOpen ? 'rotate-180' : '',
              isDisabled ? 'text-on-surface/38' : 'text-on-surface-variant',
            ]"
          />
        </span>
      </div>
    </template>

    <template #after>
  <p v-if="errorMessage" :id="messageId" role="alert" class="px-4 text-body-small text-error">{{ errorMessage }}</p>
    <p v-else-if="hint" :id="messageId" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
    </template>
  </MFieldShell>

  <!-- Docked dropdown -->
  <MPortal>
    <Transition
      enter-active-class="transition-[opacity,transform] duration-150"
      enter-from-class="opacity-0 -translate-y-1 scale-[0.98]"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition-[opacity,transform] duration-100"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 -translate-y-1 scale-[0.98]"
    >
      <div
        v-if="open && mode === 'docked'"
        ref="dropdownEl"
        class="fixed z-500 max-h-60 overflow-auto shadow-elevation-2"
        :class="[expressiveMenu ? SELECT_PANEL_EXPRESSIVE : SELECT_PANEL_STANDARD, searchable ? 'scroll-pt-14' : '']"
        :style="dropPos"
      >
        <div v-if="searchable" class="sticky top-0 z-10 px-3 py-2" :class="expressiveMenu ? 'bg-surface-container-low' : 'bg-surface-container'">
          <div class="flex items-center gap-2 rounded-full bg-surface-container-high px-3 py-1.5">
            <MIcon name="search" :size="16" class="shrink-0 text-on-surface-variant" />
            <input
              ref="searchInput"
              v-model="search"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              :aria-controls="listId"
              :aria-activedescendant="nav.activeId.value"
              :aria-label="searchPlaceholder ?? locale.search"
              @keydown="nav.onKeydown"
              :placeholder="searchPlaceholder ?? locale.search"
              class="w-full bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant"
            />
          </div>
        </div>

        <div :id="listId" role="listbox" aria-multiselectable="true" :aria-label="label || undefined" class="flex flex-col" :class="expressiveMenu ? (searchable ? 'pb-2' : 'py-2') : 'py-1'">
          <component
            :is="expressiveMenu ? MSelectOption : 'div'"
            v-bind="expressiveMenu ? { on: includes(modelValue, opt.value), index: i, count: filteredOptions.length, disabled: opt.disabled } : {}"
            v-for="(opt, i) in filteredOptions"
            :id="optionId(i)"
            :key="i"
            role="option"
            :aria-selected="includes(modelValue, opt.value)"
            :aria-disabled="opt.disabled || undefined"
            :class="[
              expressiveMenu
                ? ''
                : ['flex cursor-pointer items-center gap-3 px-4 py-2 hover:bg-on-surface/8', opt.disabled ? 'cursor-not-allowed opacity-38' : ''],
              // The keyboard's active option: the focus ring of a menu item (MMenuItem's focus-visible)
              nav.fromKeyboard.value && nav.active.value === i ? 'outline-3 outline-solid outline-secondary -outline-offset-3' : '',
            ]"
            @click="!opt.disabled && toggle(opt.value)"
            @pointermove="!opt.disabled && nav.active.value !== i && nav.setActive(i)"
          >
            <!-- Only the look of a checkbox: the option is what's focused, read and clicked -->
            <!-- Expressive: a checked item (Compose's DropdownMenuItem(checked)) instead of a checkbox -->
            <template v-if="expressiveMenu">
              {{ opt.label }}
            </template>
            <template v-else>
              <span inert class="pointer-events-none flex">
                <MCheckbox :model-value="includes(modelValue, opt.value)" :disabled="opt.disabled" />
              </span>
              <span class="text-body-large text-on-surface">{{ opt.label }}</span>
            </template>
          </component>
          <slot v-if="filteredOptions.length === 0" name="no-results">
            <p class="px-4 py-3 text-center text-body-small text-on-surface-variant">
              {{ noResultsText ?? locale.noResults }}
            </p>
          </slot>
        </div>
      </div>
    </Transition>

    <!-- Modal -->
    <MSelectModal
      :open="modalOpen && mode === 'modal'"
      :title="label || placeholder"
      :layer="layer"
      :close-label="locale.close"
      :search="searchable ? modalSearch : undefined"
      :search-placeholder="searchPlaceholder ?? locale.search"
      @update:search="modalSearch = $event"
      @close="close"
    >
      <template #default>
        <div class="flex-1 overflow-y-auto py-2">
          <label
            v-for="(opt, i) in modalFilteredOptions"
            :key="i"
            class="flex cursor-pointer items-center gap-4 px-6 py-3 transition-colors hover:bg-on-surface/8"
            :class="opt.disabled ? 'cursor-not-allowed opacity-38' : ''"
          >
            <MCheckbox
              :model-value="includes(modelValue, opt.value)"
              :disabled="opt.disabled"
              @update:model-value="!opt.disabled && toggle(opt.value)"
            />
            <span class="text-body-large text-on-surface">{{ opt.label }}</span>
          </label>
          <p
            v-if="!modalFilteredOptions.length"
            class="px-6 py-4 text-center text-body-medium text-on-surface-variant"
          >
            {{ noResultsText ?? locale.noResults }}
          </p>
        </div>
      </template>
    </MSelectModal>
  </MPortal>
</template>
