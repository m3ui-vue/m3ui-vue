<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * Multi-value autocomplete with inline search. Type to filter, Enter to toggle, Backspace to remove last chip.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the `<input>`.
 *
 * @event update:modelValue Emitted on selection change — powers v-model
 * @event debounced Emitted debounce ms after the user stops typing the search query (only when debounce > 0)
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import MSelectChips from './_MSelectChips.vue'
import { SELECT_PANEL_EXPRESSIVE, SELECT_PANEL_STANDARD } from '../composables/_selectMenuStyle'
import MSelectOption from './_MSelectOption.vue'
import { useSelectField, sameValue, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { computed, ref, watch, nextTick, watchEffect } from 'vue'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import MCheckbox from './MCheckbox.vue'
import { useDebounce } from '../composables/useDebounce'
import type { MultiSelectOption } from './MMultiSelect.vue'
import { FIELD_ICON_BOX, FIELD_TRAILING_TOP, chipFieldPadding, type FieldEndInset } from '../composables/_fieldLayout'
import MFieldShell from './_MFieldShell.vue'

// Root is a fragment (field div + a sibling Teleport for the dropdown panel), so Vue can't
// auto-apply a consumer's class/attrs to either one — forward them onto the field div below.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<SelectFieldBaseProps & {
    /** Selected values (v-model) */
    modelValue: unknown[]
    /** The options to choose from; see `MultiSelectOption`. */
    options: MultiSelectOption[]
    /** Max visible chips before "+N" */
    maxChips?: number
    /** Remove already-selected options from the dropdown */
    hideSelected?: boolean
    /** Delay (ms) before filtering and firing @debounced. Selection is always instant */
    debounce?: number
  }>(),
  {
    tonal: () => globalDefault('MMultiAutocomplete', 'tonal', false),
    modelValue: () => [],
    variant: 'filled',
    mode: 'docked',
    expressiveMenu: () => globalDefault('MMultiAutocomplete', 'expressiveMenu', true),
    disabled: false,
    required: false,
    clearable: false,
    maxChips: 3,
    hideSelected: false,
    debounce: 0,
  },
)

const emit = defineEmits<{ blur: []; 'update:modelValue': [unknown[]]; debounced: [string] }>()

const {
  validation, isDisabled, hasError, errorMessage, messageId, locale, id, rootAttrs, inputAttrs, controlId, describedBy,
  open, modalOpen, layer, rootEl, fieldEl, dropdownEl, resolvedFieldBg, dropPos, place, onFocusOut,
} = useSelectField(props, {
  setValue: (v) => emit('update:modelValue', v as unknown[]),
  control: () => inputEl.value,
  close: () => closeDropdown(),
  onBlur: () => emit('blur'),
})
const eq = sameValue
const inputEl = ref<HTMLInputElement | null>(null)
const modalSearch = ref('')
const search = ref('')
const highlightIndex = ref(-1)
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

function includes(arr: unknown[], val: unknown): boolean {
  return arr.some((v) => eq(v, val))
}

const hasValue = computed(() => props.modelValue.length > 0)

const filteredOptions = computed(() => {
  let opts = props.options
  if (props.hideSelected) {
    opts = opts.filter((o) => !includes(props.modelValue, o.value))
  }
  if (!filterQuery.value) return opts
  const q = filterQuery.value.toLowerCase()
  return opts.filter((o) => o.label.toLowerCase().includes(q))
})

const resolvedNoResultsText = computed(() => props.noResultsText ?? locale.noResults)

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
  search.value = ''
  nextTick(() => inputEl.value?.focus())
}

function removeChip(value: unknown) {
  if (isDisabled.value) return
  emit('update:modelValue', props.modelValue.filter((v) => !eq(v, value)))
  nextTick(() => inputEl.value?.focus())
}

const modalFilteredOptions = computed(() => {
  let opts = props.options
  if (props.hideSelected) {
    opts = opts.filter((o) => !includes(props.modelValue, o.value))
  }
  if (!modalFilterQuery.value) return opts
  const q = modalFilterQuery.value.toLowerCase()
  return opts.filter((o) => o.label.toLowerCase().includes(q))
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

// Focused with the list closed (after Escape or a pick) still looks focused, as M3's text field
const focused = ref(false)
const active = computed(() => open.value || focused.value)

function onInputFocus() {
  focused.value = true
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
  updateSearch((e.target as HTMLInputElement).value)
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

  if (e.key === 'Backspace' && !search.value && hasValue.value) {
    const last = props.modelValue[props.modelValue.length - 1]
    emit('update:modelValue', props.modelValue.filter((v) => !eq(v, last)))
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
      toggle(target.value)
      highlightIndex.value = -1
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

function getEnabledIndex(opt: MultiSelectOption): number {
  return filteredOptions.value.filter((o) => !o.disabled).indexOf(opt)
}

watch(filteredOptions, () => {
  if (open.value) nextTick(place)
})

const isFloated = computed(() => hasValue.value || active.value)

// Chips wrap before the trailing controls; the label stops there too
const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-25' : 'end-13'))

const triggerClasses = computed(() => [
  'flex min-h-[56px] w-full min-w-0 items-center gap-1.5 flex-wrap',
  'transition-[border-color,box-shadow] duration-150',
].join(' '))
// The box's padding by layout (the rest of the box, the label and the icon come from _MFieldShell)
const shellPadding = computed(() => chipFieldPadding(isFloated.value || !!props.labelAlwaysMinimized))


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
    :padding="shellPadding"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle, placeholderClass }">
      <!-- Trigger field with chips and inline input -->
      <div
        :style="boxStyle"
        :class="[
          triggerClasses,
          boxClass,
          isDisabled ? 'pointer-events-none' : 'cursor-text',
        ]"
        @click="inputEl?.focus()"
      >
        <template v-if="hasValue">
          <MSelectChips :values="modelValue" :label-of="labelOf" :max="maxChips" :disabled="isDisabled" @remove="removeChip" />
        </template>

        <input
          v-bind="inputAttrs()"
        :id="controlId()"
          ref="inputEl"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
          type="text"
          :value="search"
          :placeholder="!hasValue ? placeholder : undefined"
          :disabled="isDisabled"
          autocomplete="off"
          role="combobox"
          aria-autocomplete="list"
          :aria-controls="open ? `${id}-list` : undefined"
          :aria-expanded="open"
          :aria-disabled="isDisabled"
          :class="[
            'flex-1 min-w-[60px] bg-transparent text-body-large outline-none',
            placeholderClass,
            hasError ? 'caret-error' : 'caret-primary',
            isDisabled ? 'text-on-surface/38' : 'text-on-surface',
          ]"
          @focus="onInputFocus"
          @blur="onInputBlur"
          @input="onInput"
          @keydown="onKeydown"
        />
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
            @click.stop="emit('update:modelValue', []); closeDropdown()"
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
        :class="expressiveMenu ? SELECT_PANEL_EXPRESSIVE : SELECT_PANEL_STANDARD"
        :style="dropPos"
      >
        <div :id="`${id}-list`" role="group" :aria-label="label || undefined" class="flex flex-col" :class="expressiveMenu ? 'py-2' : 'py-1'">
          <component
            :is="expressiveMenu ? MSelectOption : 'label'"
            v-bind="expressiveMenu ? { on: includes(modelValue, opt.value), index: i, count: filteredOptions.length, disabled: opt.disabled, highlighted: getEnabledIndex(opt) === highlightIndex } : {}"
            v-for="(opt, i) in filteredOptions"
            :key="i"
            data-option
            :class="expressiveMenu
              ? ''
              : [
                'flex cursor-pointer items-center gap-3 px-4 py-2 hover:bg-on-surface/8',
                opt.disabled ? 'cursor-not-allowed opacity-38' : '',
                getEnabledIndex(opt) === highlightIndex && !opt.disabled ? 'bg-on-surface/12' : '',
              ]"
            @mousedown.prevent="!opt.disabled && toggle(opt.value)"
          >
            <!-- Expressive: a checked item (Compose's DropdownMenuItem(checked)) instead of a checkbox; the
                 checkbox-less label still needs its toggle state for assistive tech -->
            <template v-if="expressiveMenu">
              <input type="checkbox" class="sr-only" :checked="includes(modelValue, opt.value)" :disabled="opt.disabled" tabindex="-1" />
              {{ opt.label }}
            </template>
            <template v-else>
              <MCheckbox
                :model-value="includes(modelValue, opt.value)"
                :disabled="opt.disabled"
              />
              <span class="text-body-large text-on-surface">{{ opt.label }}</span>
            </template>
          </component>
          <p
            v-if="!filteredOptions.length"
            class="px-4 py-3 text-center text-body-small text-on-surface-variant"
          >
            {{ resolvedNoResultsText }}
          </p>
        </div>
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
            {{ resolvedNoResultsText }}
          </p>
        </div>
      </template>
    </MSelectModal>
  </MPortal>
</template>
