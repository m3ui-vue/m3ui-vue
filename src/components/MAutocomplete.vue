<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * Like MSelect but with a text input for filtering. Type to search, arrow keys to navigate, Enter to select. With
 * `allow-custom` it's Compose's editable exposed dropdown menu instead: the typed text is the value, and the list only
 * suggests.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the `<input>`.
 *
 * @event update:modelValue Emitted on selection — powers v-model (`null` when the clear button empties it); with
 *   `allow-custom`, also with the text on every keystroke
 * @event debounced Emitted debounce ms after the user stops typing the search query (only when debounce > 0)
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import { SELECT_PANEL_EXPRESSIVE, SELECT_PANEL_STANDARD } from '../composables/_selectMenuStyle'
import MSelectOption from './_MSelectOption.vue'
import { useSelectField, sameValue, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { computed, ref, watch, nextTick, watchEffect } from 'vue'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import { useDebounce } from '../composables/useDebounce'
import type { SelectOption } from './MSelect.vue'
import { FIELD_ICON_BOX, FIELD_TRAILING, vOverflowTitle, type FieldEndInset } from '../composables/_fieldLayout'
import MFieldShell from './_MFieldShell.vue'

// Root is a fragment (field div + a sibling Teleport for the dropdown panel), so Vue can't
// auto-apply a consumer's class/attrs to either one — forward them onto the field div below.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<SelectFieldBaseProps & {
    /** Text before the value, shown while the label is small (Compose's `prefix`) */
    prefix?: string
    /** Text after the value, shown while the label is small (Compose's `suffix`) */
    suffix?: string
    /** Selected value (v-model) */
    modelValue: unknown
    /** The options to choose from; see `SelectOption`. */
    options: SelectOption[]
    /** Delay (ms) before filtering and firing @debounced. Selection is always instant */
    debounce?: number
    /**
     * Free text (Compose's editable `ExposedDropdownMenuAnchorType.PrimaryEditable`, EditableExposedDropdownMenuSample):
     * what the user types is the value (v-model gets the text on every keystroke), the list only suggests options
     * matching it and hides when none does; picking one still gives its `value`. Enter without a highlighted option
     * keeps the text. Always the docked list (`mode` is ignored)
     */
    allowCustom?: boolean
  }>(),
  {
    tonal: () => globalDefault('MAutocomplete', 'tonal', false),
    modelValue: undefined,
    variant: 'filled',
    mode: 'docked',
    expressiveMenu: () => globalDefault('MAutocomplete', 'expressiveMenu', true),
    disabled: false,
    required: false,
    clearable: false,
    debounce: 0,
    allowCustom: false,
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
const selectedLabel = computed(() => {
  const label = props.options.find((o) => eq(o.value, props.modelValue))?.label
  if (label !== undefined) return label
  // allowCustom: a value that's no option is the text itself
  const v = props.modelValue
  return props.allowCustom && (typeof v === 'string' || typeof v === 'number') ? String(v) : ''
})
// allowCustom always lists docked, under the text being typed
const listMode = computed(() => (props.allowCustom ? 'docked' : props.mode))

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
  if (listMode.value === 'modal') {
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
}

// Focused with the list closed (after Escape or a pick) still looks focused, as M3's text field
const focused = ref(false)
const active = computed(() => open.value || focused.value)

function onInputFocus() {
  focused.value = true
  // allowCustom: the text stays and filters the suggestions (Compose filters by the field's text)
  if (props.allowCustom) updateSearch(selectedLabel.value)
  else search.value = ''
  openDropdown()
}

function onInputBlur(e: FocusEvent) {
  focused.value = false
  if (modalOpen.value) return
  const related = e.relatedTarget as Node | null
  if (dropdownEl.value?.contains(related) || fieldEl.value?.contains(related)) return
  closeDropdown()
}

function onInput(e: Event) {
  const text = (e.target as HTMLInputElement).value
  updateSearch(text)
  if (props.allowCustom) emit('update:modelValue', text)
  if (!open.value) openDropdown()
  highlightIndex.value = -1
  nextTick(place)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Closing the list uses the key: keep it from also closing a dialog around the field. With nothing open it
    // passes on. The focus stays in the field (WAI-ARIA combobox; Compose's editable ExposedDropdownMenu): the
    // arrows or typing open the list again
    if (open.value || modalOpen.value) e.stopPropagation()
    closeDropdown()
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
    // allowCustom: nothing highlighted keeps the typed text
    if (props.allowCustom && (highlightIndex.value < 0 || !opts.length)) {
      closeDropdown()
      return
    }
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

// Open, and with allowCustom only while something matches the text (Compose: expanded = allowExpanded &&
// filteredOptions.isNotEmpty())
const listShown = computed(() => open.value && (!props.allowCustom || filteredOptions.value.length > 0))

// Recompute dropdown position when filtered options change while open
watch(filteredOptions, () => {
  if (open.value) nextTick(place)
})

const displayValue = computed(() => {
  if (open.value) return search.value
  return selectedLabel.value
})

// The text and the label stop before the clear button and the arrow
const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-25' : 'end-13'))

const triggerClasses = computed(() => [
  'flex h-14 w-full min-w-0 items-center text-body-large transition-[border-color,box-shadow] duration-150',
].join(' '))
// The box's padding by layout (the rest of the box, the label and the icon come from _MFieldShell)
const shellPadding = computed(() => ({ outlined: '', filled: 'pt-6 pb-2' }))

const isFloated = computed(() => hasValue.value || active.value)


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
    :input-id="controlId()"
    :leading-icon="leadingIcon"
    :leading-icon-filled="leadingIconFilled"
    :disabled="isDisabled"
    :error="hasError"
    :right-inset="rightInset"
    :field-bg="fieldBg"
    :floated="isFloated"
    :label-active="active"
    :box-active="active"
    :has-message="!!(errorMessage || hint)"
    :placeholder="!!placeholder"
    :prefix="prefix"
    :suffix="suffix"
    :padding="shellPadding"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle, placeholderClass }">
      <!-- Input trigger -->
      <input
        v-bind="inputAttrs()"
        :id="controlId()"
        ref="inputEl"
        :aria-describedby="describedBy()"
        type="text"
        :value="displayValue"
        :placeholder="placeholder"
        :disabled="isDisabled"
        autocomplete="off"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="listShown || modalOpen"
        :aria-controls="listShown || modalOpen ? listId : undefined"
        :aria-activedescendant="activeOption"
        :aria-required="required || undefined"
        :aria-invalid="hasError || undefined"
        :aria-disabled="isDisabled"
        v-overflow-title
        :style="boxStyle"
        :class="[
          triggerClasses,
          boxClass,
          placeholderClass,
          'peer outline-none text-on-surface cursor-text',
          hasError ? 'caret-error' : 'caret-primary',
          'disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-on-surface/38',
        ]"
        @focus="onInputFocus"
        @blur="onInputBlur"
        @input="onInput"
        @keydown="onKeydown"
      />
    </template>

    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <!-- Compose's trailing slot: 48dp boxes flush with the end edge (see _fieldLayout's FIELD_TRAILING): the
           clear button, then the arrow (ExposedDropdownMenuDefaults.TrailingIcon, 12dp from the edge) -->
      <div :class="FIELD_TRAILING">
        <span v-if="clearable && hasValue && !isDisabled" :class="FIELD_ICON_BOX">
          <button
            :aria-label="locale.clear"
            type="button"
            @click.stop="emit('update:modelValue', null); closeDropdown()"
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
              listShown || modalOpen ? 'rotate-180' : '',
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
        v-if="listShown && listMode === 'docked'"
        :id="listId"
        ref="dropdownEl"
        role="listbox"
        :aria-label="label || undefined"
        class="fixed z-500 max-h-60 overflow-auto shadow-elevation-2"
        :class="expressiveMenu ? `${SELECT_PANEL_EXPRESSIVE} py-2` : `${SELECT_PANEL_STANDARD} py-1`"
        :style="dropPos"
      >
        <component
          :is="expressiveMenu ? MSelectOption : 'div'"
          v-bind="expressiveMenu ? { on: eq(opt.value, modelValue), index: i, count: filteredOptions.length, disabled: opt.disabled, highlighted: getEnabledIndex(opt) === highlightIndex } : {}"
          v-for="(opt, i) in filteredOptions"
          :id="optionId(i)"
          :key="i"
          role="option"
          :aria-selected="eq(opt.value, modelValue)"
          :aria-disabled="opt.disabled || undefined"
          data-option
          :class="expressiveMenu
            ? ''
            : [
              'flex cursor-pointer items-center gap-3 px-4 py-3 text-body-large',
              opt.disabled ? 'cursor-not-allowed opacity-38 text-on-surface' : 'text-on-surface hover:bg-on-surface/8',
              eq(opt.value, modelValue) ? 'bg-secondary-container text-on-secondary-container font-medium' : '',
              getEnabledIndex(opt) === highlightIndex && !opt.disabled ? 'bg-on-surface/12' : '',
            ]"
          @mousedown.prevent="select(opt)"
        >
          <MIcon
            v-if="!expressiveMenu && eq(opt.value, modelValue)"
            name="check"
            :size="18"
            class="shrink-0 text-on-secondary-container"
          />
          <span v-else-if="!expressiveMenu" class="w-[18px] shrink-0" />
          {{ opt.label }}
        </component>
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
      :open="modalOpen && listMode === 'modal'"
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
