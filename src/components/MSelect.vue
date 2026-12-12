<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A single-value dropdown select, docked or as a modal dialog on smaller screens.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `aria-*`, native
 * listeners like `@keydown`) goes on the `role="combobox"` trigger.
 *
 * @event update:modelValue Emitted with the selected option's value (`null` when the clear button empties it).
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import MPortal from './_MPortal.vue'
import MSelectModal from './_MSelectModal.vue'
import { computed, ref, watchEffect } from 'vue'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import { SELECT_PANEL_EXPRESSIVE, SELECT_PANEL_STANDARD } from '../composables/_selectMenuStyle'
import MSelectOption from './_MSelectOption.vue'
import { useSelectField, sameValue, type SelectFieldBaseProps } from '../composables/_useSelectField'
import { useListboxNav } from '../composables/_useListboxNav'
import { FIELD_ICON_BOX, FIELD_TRAILING, FIELD_VALUE, vOverflowTitle, type FieldEndInset } from '../composables/_fieldLayout'
import MFieldShell from './_MFieldShell.vue'

export interface SelectOption {
  label: string
  value: unknown
  disabled?: boolean
}

// Root is a fragment (field div + a sibling Teleport for the dropdown panel), so Vue can't
// auto-apply a consumer's class/attrs to either one — forward them onto the field div below.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<SelectFieldBaseProps & {
    /** Text before the value, shown while the label is small (Compose's `prefix`) */
    prefix?: string
    /** Text after the value, shown while the label is small (Compose's `suffix`) */
    suffix?: string
    /** Selected value (any type — v-model) */
    modelValue: unknown
    /** The options to choose from; see `SelectOption`. */
    options: SelectOption[]
  }>(),
  {
    tonal: () => globalDefault('MSelect', 'tonal', false),
    modelValue: undefined,
    variant: 'filled',
    mode: 'docked',
    expressiveMenu: () => globalDefault('MSelect', 'expressiveMenu', true),
    disabled: false,
    required: false,
    clearable: false,
  },
)

const emit = defineEmits<{ blur: []; 'update:modelValue': [unknown] }>()

function closeAll() {
  open.value = false
  modalOpen.value = false
}
const {
  validation, isDisabled, hasError, errorMessage, messageId, locale, id, rootAttrs, inputAttrs, controlId, describedBy,
  listId, optionId, open, modalOpen, expanded, layer, rootEl, fieldEl, dropdownEl, resolvedFieldBg, dropPos, onFocusOut,
} = useSelectField(props, {
  setValue: (v) => emit('update:modelValue', v),
  control: () => fieldEl.value?.querySelector<HTMLElement>('[tabindex]'),
  validationEl: () => fieldEl.value,
  close: closeAll,
  onBlur: () => emit('blur'),
})
const eq = sameValue
// ARIA combobox + listbox: the trigger names itself by the label and points at the open list and its selected option
const labelId = `${id}-label`
const selectedIndex = computed(() => props.options.findIndex((o) => eq(o.value, props.modelValue)))
// Focused (from the keyboard too) looks like open: M3's focused field, 2dp primary indicator and primary label,
// instead of the browser's own outline
const focused = ref(false)
const highlighted = computed(() => expanded.value || focused.value)

const hasValue = computed(() => props.modelValue != null && props.modelValue !== '')
const selectedLabel = computed(
  () => props.options.find((o) => eq(o.value, props.modelValue))?.label ?? '',
)
const resolvedNoResultsText = computed(() => props.noResultsText ?? locale.noResults)

function toggle() {
  if (isDisabled.value) return
  if (props.mode === 'modal') {
    modalOpen.value = !modalOpen.value
    return
  }
  open.value = !open.value
}

function select(opt: SelectOption) {
  if (opt.disabled) return
  emit('update:modelValue', opt.value)
  open.value = false
  modalOpen.value = false
}

// The docked list's keyboard (select-only combobox, as Compose's ExposedDropdownMenu): the arrows move an active
// option without changing the value, Enter or Space picks it, typing jumps to an option
const nav = useListboxNav({
  options: () => props.options,
  isOpen: () => open.value,
  open: () => { if (!isDisabled.value) open.value = true },
  close: () => { open.value = false },
  selected: () => selectedIndex.value,
  pick: (i) => { const opt = props.options[i]; if (opt) select(opt) },
  listEl: dropdownEl,
  optionId,
})

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Used to close the list: keep it from also closing a dialog around the select (the escape stack)
    if (open.value || modalOpen.value) e.stopPropagation()
    open.value = false
    modalOpen.value = false
    return
  }
  if (isDisabled.value) return
  if (props.mode === 'modal') {
    if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowDown' && e.altKey)) { e.preventDefault(); toggle() }
    return
  }
  nav.onKeydown(e)
}

function closeModal() { modalOpen.value = false }

// The value and the label stop before the clear button and the arrow
const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-25' : 'end-13'))

const triggerClasses = computed(() => [
  'flex h-14 w-full min-w-0 items-center text-body-large outline-none transition-[border-color,box-shadow] duration-150',
  isDisabled.value ? 'cursor-not-allowed' : 'cursor-pointer',
].join(' '))
// The box's padding by layout (the rest of the box, the label and the icon come from _MFieldShell)
const shellPadding = computed(() => ({ outlined: '', filled: 'pt-6 pb-2' }))

const isFloated = computed(() => hasValue.value || highlighted.value)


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
    :label-id="labelId"
    :input-id="controlId()"
    :leading-icon="leadingIcon"
    :leading-icon-filled="leadingIconFilled"
    :disabled="isDisabled"
    :error="hasError"
    :right-inset="rightInset"
    :field-bg="fieldBg"
    :floated="isFloated"
    :label-active="highlighted"
    :box-active="highlighted"
    :has-message="!!(errorMessage || hint)"
    :prefix="prefix"
    :suffix="suffix"
    :padding="shellPadding"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle }">
      <!-- Custom trigger -->
      <div
        v-bind="inputAttrs()"
        :id="controlId()"
        :tabindex="isDisabled ? -1 : 0"
        :aria-describedby="describedBy()"
        role="combobox"
        aria-haspopup="listbox"
        :aria-expanded="open || modalOpen"
        :aria-controls="open || modalOpen ? listId : undefined"
        :aria-activedescendant="mode === 'docked' ? nav.activeId.value : undefined"
        :aria-labelledby="label ? labelId : undefined"
        :aria-required="required || undefined"
        :aria-invalid="hasError || undefined"
        :aria-disabled="isDisabled"
        :style="boxStyle"
        :class="[triggerClasses, boxClass, isDisabled ? 'pointer-events-none' : '']"
        @click="toggle"
        @keydown="onKeydown"
        @focus="focused = true"
        @blur="focused = false"
      >
        <span v-if="hasValue" v-overflow-title :class="[FIELD_VALUE, isDisabled ? 'text-on-surface/38' : 'text-on-surface']">{{ selectedLabel }}</span>
      </div>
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
            @click.stop="emit('update:modelValue', null); open = false"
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
        :id="listId"
        ref="dropdownEl"
        role="listbox"
        :aria-labelledby="label ? labelId : undefined"
        class="fixed z-500 max-h-60 overflow-auto shadow-elevation-2"
        :class="expressiveMenu ? `${SELECT_PANEL_EXPRESSIVE} py-2` : `${SELECT_PANEL_STANDARD} py-1`"
        :style="dropPos"
      >
        <component
          :is="expressiveMenu ? MSelectOption : 'div'"
          v-bind="expressiveMenu ? { on: eq(opt.value, modelValue), index: i, count: options.length, disabled: opt.disabled } : {}"
          v-for="(opt, i) in options"
          :id="optionId(i)"
          :key="i"
          role="option"
          :aria-selected="eq(opt.value, modelValue)"
          :aria-disabled="opt.disabled || undefined"
          :class="[
            // The keyboard's active option: the focus ring of a menu item (MMenuItem's focus-visible)
            nav.fromKeyboard.value && nav.active.value === i ? 'outline-3 outline-solid outline-secondary -outline-offset-3' : '',
            expressiveMenu
              ? ''
              : [
                'flex cursor-pointer items-center gap-3 px-4 py-3 text-body-large',
                opt.disabled ? 'cursor-not-allowed opacity-38 text-on-surface' : 'text-on-surface hover:bg-on-surface/8',
                eq(opt.value, modelValue) ? 'bg-secondary-container text-on-secondary-container font-medium' : '',
              ],
          ]"
          @click="select(opt)"
          @pointermove="!opt.disabled && nav.active.value !== i && nav.setActive(i)"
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
          v-if="!options.length"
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
      @close="closeModal"
    >
      <template #default="{ titleId }">
        <!-- Options list -->
        <div :id="listId" role="listbox" :aria-labelledby="titleId" class="flex-1 overflow-y-auto py-2">
          <div
            v-for="(opt, i) in options"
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
            v-if="!options.length"
            class="px-6 py-4 text-center text-body-medium text-on-surface-variant"
          >
            {{ resolvedNoResultsText }}
          </p>
        </div>
      </template>
    </MSelectModal>
  </MPortal>
</template>
