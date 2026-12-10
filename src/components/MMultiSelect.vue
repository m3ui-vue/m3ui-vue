<script setup lang="ts">
/**
 * Select multiple values with removable chips and an optional in-dropdown search.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the trigger.
 *
 * @slot no-results Custom content shown in the dropdown when no options match the search query
 * @event update:modelValue Emitted with the new array of selected values.
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import MSelectChips from './_MSelectChips.vue'
import { SELECT_PANEL_EXPRESSIVE, SELECT_PANEL_STANDARD, selectOptionClasses, selectOptionRadius } from '../composables/_selectMenuStyle'
import { useSelectField, sameValue, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { useListboxNav } from '../composables/_useListboxNav'
import { computed, ref, nextTick, watch } from 'vue'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import MCheckbox from './MCheckbox.vue'
import { FIELD_PADDING_END, FIELD_VALUE, fieldLabelClasses, fieldLabelColor, fieldLayoutVariant, type FieldEndInset, fieldBoxClasses } from '../composables/_fieldLayout'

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
    modelValue: () => [],
    variant: 'filled',
    mode: 'docked',
    expressiveMenu: true,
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
const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-16' : 'end-10'))

const layout = computed(() => fieldLayoutVariant(props.variant, props.tonal))
const triggerClasses = computed(() => [
  'flex min-h-[56px] w-full min-w-0 items-center gap-1.5 flex-wrap outline-none',
  'transition-[border-color,border-width] duration-150',
  isDisabled.value ? 'cursor-not-allowed' : 'cursor-pointer',
  props.leadingIcon ? 'ps-12' : 'ps-4',
  FIELD_PADDING_END[rightInset.value],
  layout.value === 'outlined' ? 'py-2' : ['pb-2', hasValue.value || highlighted.value ? 'pt-7' : 'pt-4'].join(' '),
  fieldBoxClasses({ variant: props.variant ?? 'filled', disabled: isDisabled.value, error: hasError.value, active: highlighted.value, tonal: props.tonal }),
].join(' '))

const labelClasses = computed(() =>
  fieldLabelClasses({
    variant: layout.value,
    leading: !!props.leadingIcon,
    right: rightInset.value,
    floated: highlighted.value || hasValue.value,
    color: fieldLabelColor({ variant: props.variant, disabled: isDisabled.value, error: hasError.value, active: highlighted.value, tonal: props.tonal }),
  }),
)

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})

</script>

<template>
  <div ref="rootEl" class="flex flex-col gap-1" v-bind="rootAttrs()" @focusout="onFocusOut">
    <div
      ref="fieldEl"
      class="group/field relative"
      :class="layout === 'outlined' ? 'mt-2' : ''"
      :style="layout === 'outlined' ? { '--field-bg': resolvedFieldBg } : undefined"
    >
      <div
        v-if="leadingIcon"
        class="pointer-events-none absolute start-3.5"
        :class="[
          layout === 'filled' ? 'top-4.5' : 'top-4',
          isDisabled ? 'text-on-surface/38' : 'text-on-surface-variant',
        ]"
      >
        <MIcon :name="leadingIcon" :size="24" />
      </div>

      <!-- Trigger field -->
      <div
        v-bind="inputAttrs()"
        :id="controlId()"
        ref="triggerEl"
        :class="triggerClasses"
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

      <label :id="`${id}-label`" :class="labelClasses">
        {{ label }}<span v-if="required" class="text-error">&nbsp;*</span>
      </label>

      <button
        :aria-label="locale.clear"
        v-if="clearable && hasValue && !isDisabled"
        type="button"
        class="absolute end-9 top-4 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
        @click.stop="emit('update:modelValue', []); close()"
      >
        <MIcon name="close" :size="18" />
      </button>

      <div class="pointer-events-none absolute end-2 top-4">
        <MIcon
          name="arrow_drop_down"
          :size="24"
          class="transition-transform duration-200"
          :class="[
            open || modalOpen ? 'rotate-180' : '',
            isDisabled ? 'text-on-surface/38' : 'text-on-surface-variant',
          ]"
        />
      </div>
    </div>

    <p v-if="errorMessage" :id="messageId" role="alert" class="px-4 text-body-small text-error">{{ errorMessage }}</p>
    <p v-else-if="hint" :id="messageId" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
  </div>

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
          <div
            v-for="(opt, i) in filteredOptions"
            :id="optionId(i)"
            :key="i"
            role="option"
            :aria-selected="includes(modelValue, opt.value)"
            :aria-disabled="opt.disabled || undefined"
            :class="[
              expressiveMenu
                ? selectOptionClasses({ on: includes(modelValue, opt.value), disabled: opt.disabled })
                : ['flex cursor-pointer items-center gap-3 px-4 py-2 hover:bg-on-surface/8', opt.disabled ? 'cursor-not-allowed opacity-38' : ''],
              // The keyboard's active option: the focus ring of a menu item (MMenuItem's focus-visible)
              nav.fromKeyboard.value && nav.active.value === i ? 'outline-3 outline-solid outline-secondary -outline-offset-3' : '',
            ]"
            :style="expressiveMenu ? { borderRadius: selectOptionRadius(i, filteredOptions.length, includes(modelValue, opt.value)) } : undefined"
            @click="!opt.disabled && toggle(opt.value)"
            @pointermove="!opt.disabled && nav.active.value !== i && nav.setActive(i)"
          >
            <!-- Only the look of a checkbox: the option is what's focused, read and clicked -->
            <!-- Expressive: a checked item (Compose's DropdownMenuItem(checked)) instead of a checkbox -->
            <template v-if="expressiveMenu">
              <MIcon v-if="includes(modelValue, opt.value)" name="check" :size="20" class="shrink-0" />
              {{ opt.label }}
            </template>
            <template v-else>
              <span inert class="pointer-events-none flex">
                <MCheckbox :model-value="includes(modelValue, opt.value)" :disabled="opt.disabled" />
              </span>
              <span class="text-body-large text-on-surface">{{ opt.label }}</span>
            </template>
          </div>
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
