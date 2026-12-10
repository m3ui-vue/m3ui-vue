<script setup lang="ts">
/**
 * Like MSelect but with a text input for filtering. Type to search, arrow keys to navigate, Enter to select.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the `<input>`.
 *
 * @event update:modelValue Emitted on selection — powers v-model (`null` when the clear button empties it)
 * @event debounced Emitted debounce ms after the user stops typing the search query (only when debounce > 0)
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import { useSelectField, sameValue, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { computed, ref, watch, nextTick } from 'vue'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import { useDebounce } from '../composables/useDebounce'
import type { SelectOption } from './MSelect.vue'
import { FIELD_PADDING_END, fieldLabelClasses, vOverflowTitle, type FieldEndInset } from '../composables/_fieldLayout'

// Root is a fragment (field div + a sibling Teleport for the dropdown panel), so Vue can't
// auto-apply a consumer's class/attrs to either one — forward them onto the field div below.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<SelectFieldBaseProps & {
    /** Selected value (v-model) */
    modelValue: unknown
    /** The options to choose from; see `SelectOption`. */
    options: SelectOption[]
    /** Delay (ms) before filtering and firing @debounced. Selection is always instant */
    debounce?: number
  }>(),
  {
    modelValue: undefined,
    variant: 'filled',
    mode: 'docked',
    disabled: false,
    required: false,
    clearable: false,
    debounce: 0,
  },
)

const emit = defineEmits<{ blur: []; 'update:modelValue': [unknown]; debounced: [string] }>()

const {
  validation, isDisabled, hasError, errorMessage, messageId, locale, id, rootAttrs, inputAttrs, controlId, describedBy,
  listId, optionId, open, modalOpen, layer, rootEl, fieldEl, dropdownEl, resolvedFieldBg, dropPos, place, onFocusOut,
} = useSelectField(props, {
  setValue: (v) => emit('update:modelValue', v as unknown),
  control: () => inputEl.value,
  close: () => closeDropdown(),
  onBlur: () => emit('blur'),
})
const eq = sameValue
const inputEl = ref<HTMLInputElement | null>(null)
const modalSearch = ref('')
const search = ref('')
const highlightIndex = ref(-1)
// ARIA combobox + listbox: the input points at the open list and the option the arrow keys are on
const activeOption = computed(() => {
  if (!open.value && !modalOpen.value) return undefined
  const i = filteredOptions.value.findIndex((o) => !o.disabled && getEnabledIndex(o) === highlightIndex.value)
  return i >= 0 ? optionId(i) : undefined
})
const filterQuery = ref('')
const modalFilterQuery = ref('')

const { debounced: setFilterQuery } = useDebounce((v: string) => { filterQuery.value = v; emit('debounced', v) }, props.debounce)
const { debounced: setModalFilterQuery } = useDebounce((v: string) => { modalFilterQuery.value = v; emit('debounced', v) }, props.debounce)

function updateSearch(v: string) {
  search.value = v
  if (props.debounce > 0) setFilterQuery(v)
  else filterQuery.value = v
}

function updateModalSearch(v: string) {
  modalSearch.value = v
  if (props.debounce > 0) setModalFilterQuery(v)
  else modalFilterQuery.value = v
}

const hasValue = computed(() => props.modelValue != null && props.modelValue !== '')
const selectedLabel = computed(
  () => props.options.find((o) => eq(o.value, props.modelValue))?.label ?? '',
)

const filteredOptions = computed(() => {
  if (!filterQuery.value) return props.options
  const q = filterQuery.value.toLowerCase()
  return props.options.filter((o) => o.label.toLowerCase().includes(q))
})

const resolvedNoResultsText = computed(() => props.noResultsText ?? locale.noResults)

const modalFilteredOptions = computed(() => {
  if (!modalFilterQuery.value) return props.options
  const q = modalFilterQuery.value.toLowerCase()
  return props.options.filter((o) => o.label.toLowerCase().includes(q))
})

function openDropdown() {
  if (isDisabled.value || open.value) return
  if (props.mode === 'modal') {
    modalOpen.value = true
    modalSearch.value = ''
    return
  }
  open.value = true
  highlightIndex.value = -1
}

function closeDropdown() {
  open.value = false
  modalOpen.value = false
  search.value = ''
  modalSearch.value = ''
  filterQuery.value = ''
  modalFilterQuery.value = ''
  highlightIndex.value = -1
}

function select(opt: SelectOption) {
  if (opt.disabled) return
  emit('update:modelValue', opt.value)
  closeDropdown()
  nextTick(() => inputEl.value?.blur())
}

function onInputFocus() {
  search.value = ''
  openDropdown()
}

function onInputBlur(e: FocusEvent) {
  if (modalOpen.value) return
  const related = e.relatedTarget as Node | null
  if (dropdownEl.value?.contains(related) || fieldEl.value?.contains(related)) return
  closeDropdown()
}

function onInput(e: Event) {
  updateSearch((e.target as HTMLInputElement).value)
  if (!open.value) openDropdown()
  highlightIndex.value = -1
  nextTick(place)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Closing the list uses the key: keep it from also closing a dialog around the field. With nothing open it
    // only leaves the field and passes on
    if (open.value || modalOpen.value) e.stopPropagation()
    closeDropdown()
    inputEl.value?.blur()
    return
  }

  if (!open.value) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      openDropdown()
      return
    }
    return
  }

  const opts = filteredOptions.value.filter((o) => !o.disabled)
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    highlightIndex.value = highlightIndex.value < opts.length - 1 ? highlightIndex.value + 1 : 0
    scrollToHighlighted()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    highlightIndex.value = highlightIndex.value > 0 ? highlightIndex.value - 1 : opts.length - 1
    scrollToHighlighted()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const idx = highlightIndex.value >= 0 ? highlightIndex.value : 0
    const target = opts[idx]
    if (target) {
      select(target)
    }
  }
}

function scrollToHighlighted() {
  nextTick(() => {
    if (!dropdownEl.value) return
    const items = dropdownEl.value.querySelectorAll('[data-option]')
    const item = items[highlightIndex.value] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  })
}

// Map highlight index to the full filteredOptions index (skipping disabled)
function getEnabledIndex(opt: SelectOption): number {
  return filteredOptions.value.filter((o) => !o.disabled).indexOf(opt)
}

// Recompute dropdown position when filtered options change while open
watch(filteredOptions, () => {
  if (open.value) nextTick(place)
})

const displayValue = computed(() => {
  if (open.value) return search.value
  return selectedLabel.value
})

// The text and the label stop before the clear button and the arrow
const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-16' : 'end-10'))

const triggerClasses = computed(() => {
  const pl = props.leadingIcon ? 'ps-12' : 'ps-4'
  const base = [
    'flex w-full min-w-0 items-center text-body-large transition-[border-color,border-width] duration-150',
    pl,
    FIELD_PADDING_END[rightInset.value],
  ]

  if (props.variant === 'outlined') {
    const border = isDisabled.value
      ? 'border-on-surface/12'
      : open.value
        ? (hasError.value ? 'border-2 border-error' : 'border-2 border-primary')
        : (hasError.value ? 'border-error' : 'border-outline hover:border-on-surface')
    return [...base, 'h-14 rounded-xs border bg-transparent', border].join(' ')
  }

  const border = isDisabled.value
    ? 'border-on-surface/38'
    : open.value
      ? (hasError.value ? 'border-b-2 border-error' : 'border-b-2 border-primary')
      : (hasError.value ? 'border-error' : 'border-on-surface-variant hover:border-on-surface')
  const bg = isDisabled.value
    ? 'bg-[color-mix(in_srgb,var(--color-on-surface)_4%,var(--color-surface-container-highest))]'
    : 'bg-surface-container-highest'
  return [...base, 'h-14 rounded-t-xs border-b pt-6 pb-2', bg, border].join(' ')
})

const isFloated = computed(() => hasValue.value || open.value)

const labelClasses = computed(() =>
  fieldLabelClasses({
    variant: props.variant,
    leading: !!props.leadingIcon,
    right: rightInset.value,
    floated: isFloated.value,
    color: [
      open.value
        ? (hasError.value ? 'text-error' : 'text-primary')
        : (hasError.value ? 'text-error' : 'text-on-surface-variant'),
      'peer-disabled:text-on-surface/38',
    ].join(' '),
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
      class="relative"
      :class="variant === 'outlined' ? 'mt-2' : ''"
      :style="variant === 'outlined' ? { '--field-bg': resolvedFieldBg } : undefined"
    >
      <!-- Leading icon -->
      <div
        v-if="leadingIcon"
        class="pointer-events-none absolute start-3.5"
        :class="[
          variant === 'filled' ? 'top-4.5' : 'top-4',
          isDisabled ? 'text-on-surface/38' : 'text-on-surface-variant',
        ]"
      >
        <MIcon :name="leadingIcon" :size="24" />
      </div>

      <!-- Input trigger -->
      <input
        v-bind="inputAttrs()"
        :id="controlId()"
        ref="inputEl"
        :aria-describedby="describedBy()"
        type="text"
        :value="displayValue"
        :placeholder="!label ? placeholder : undefined"
        :disabled="isDisabled"
        autocomplete="off"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="open || modalOpen"
        :aria-controls="open || modalOpen ? listId : undefined"
        :aria-activedescendant="activeOption"
        :aria-required="required || undefined"
        :aria-invalid="hasError || undefined"
        :aria-disabled="isDisabled"
        v-overflow-title
        :class="[
          triggerClasses,
          'peer outline-none text-on-surface cursor-text',
          hasError ? 'caret-error' : 'caret-primary',
          'disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-on-surface/38',
        ]"
        @focus="onInputFocus"
        @blur="onInputBlur"
        @input="onInput"
        @keydown="onKeydown"
      />

      <!-- Floating label -->
      <label :for="controlId()" :class="labelClasses">
        {{ label }}<span v-if="required" class="text-error">&nbsp;*</span>
      </label>

      <!-- Clear button -->
      <button
        :aria-label="locale.clear"
        v-if="clearable && hasValue && !isDisabled"
        type="button"
        class="absolute end-9 top-1/2 -translate-y-1/2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
        @click.stop="emit('update:modelValue', null); closeDropdown()"
      >
        <MIcon name="close" :size="18" />
      </button>

      <!-- Arrow icon -->
      <div class="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 flex h-6 items-center">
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
        :id="listId"
        ref="dropdownEl"
        role="listbox"
        :aria-label="label || undefined"
        class="fixed z-500 max-h-60 overflow-auto rounded-xs bg-surface-container py-1 shadow-elevation-2"
        :style="dropPos"
      >
        <div
          v-for="(opt, i) in filteredOptions"
          :id="optionId(i)"
          :key="i"
          role="option"
          :aria-selected="eq(opt.value, modelValue)"
          :aria-disabled="opt.disabled || undefined"
          data-option
          class="flex cursor-pointer items-center gap-3 px-4 py-3 text-body-large"
          :class="[
            opt.disabled
              ? 'cursor-not-allowed opacity-38 text-on-surface'
              : 'text-on-surface hover:bg-on-surface/8',
            eq(opt.value, modelValue) ? 'bg-secondary-container text-on-secondary-container font-medium' : '',
            getEnabledIndex(opt) === highlightIndex && !opt.disabled ? 'bg-on-surface/12' : '',
          ]"
          @mousedown.prevent="select(opt)"
        >
          <MIcon
            v-if="eq(opt.value, modelValue)"
            name="check"
            :size="18"
            class="shrink-0 text-on-secondary-container"
          />
          <span v-else class="w-[18px] shrink-0" />
          {{ opt.label }}
        </div>
        <p
          v-if="!filteredOptions.length"
          class="px-4 py-3 text-center text-body-small text-on-surface-variant"
        >
          {{ resolvedNoResultsText }}
        </p>
      </div>
    </Transition>

    <!-- Modal -->
    <MSelectModal
      :open="modalOpen && mode === 'modal'"
      :title="label || placeholder"
      :layer="layer"
      :close-label="locale.close"
      :search="modalSearch"
      :search-placeholder="locale.search"
      @update:search="updateModalSearch"
      @close="closeDropdown"
    >
      <template #default="{ titleId }">
        <div :id="listId" role="listbox" :aria-labelledby="titleId" class="flex-1 overflow-y-auto py-2">
          <div
            v-for="(opt, i) in modalFilteredOptions"
            :id="optionId(i)"
            :key="i"
            role="option"
            :aria-selected="eq(opt.value, modelValue)"
            :aria-disabled="opt.disabled || undefined"
            class="flex cursor-pointer items-center gap-4 px-6 py-3.5 text-body-large transition-colors"
            :class="[
              opt.disabled
                ? 'cursor-not-allowed opacity-38 text-on-surface'
                : 'text-on-surface hover:bg-on-surface/8',
              eq(opt.value, modelValue) ? 'bg-secondary-container' : '',
            ]"
            @click="select(opt)"
          >
            <MIcon
              :name="eq(opt.value, modelValue) ? 'radio_button_checked' : 'radio_button_unchecked'"
              :size="20"
              :class="eq(opt.value, modelValue) ? 'text-on-secondary-container' : 'text-on-surface-variant'"
            />
            <span :class="eq(opt.value, modelValue) ? 'text-on-secondary-container font-medium' : ''">
              {{ opt.label }}
            </span>
          </div>
          <p
            v-if="!modalFilteredOptions.length"
            class="px-6 py-4 text-center text-body-medium text-on-surface-variant"
          >
            {{ resolvedNoResultsText }}
          </p>
        </div>
      </template>
    </MSelectModal>
  </MPortal>
</template>
