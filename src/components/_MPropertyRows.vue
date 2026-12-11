<script setup lang="ts">
/**
 * Internal (MPropertyGrid): renders a level of the property tree: groups and nested objects/arrays as collapsible
 * sections (a heading holding a toggle button, the body an MCollapse region), plain properties as label | editor
 * rows. Recursive; the grid's slots are forwarded down.
 */
import { computed, inject, type Component } from 'vue'
import MCollapse from './MCollapse.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import PropertyEditor from './_MPropertyEditor.vue'
import SelfComponent from './_MPropertyRows.vue'
import { vFocusRing } from '../directives/vFocusRing'
import { vRipple } from '../directives/vRipple'
import { formatMessage, useLocale } from '../composables/useLocale'
import { MIXED, PROPERTY_GRID_KEY, flag, mixedInPlaceholder, getPath, newArrayItem, pathId, valuesEqual, type PropertyNode } from '../composables/_propertyGrid'

// Typed loosely: a recursive component's own slot types can't be inferred from itself
const Self: Component = SelfComponent

const props = withDefaults(defineProps<{ nodes: PropertyNode[]; depth?: number }>(), { depth: 0 })

const ctx = inject(PROPERTY_GRID_KEY)!
const t = useLocale()

const compact = computed(() => ctx.density() === 'compact')
const heading = computed(() => `h${Math.min(6, ctx.headingLevel() + props.depth)}`)
const open = (id: string) => ctx.searching() || ctx.isOpen(id)
const sid = (node: PropertyNode, s: string) => pathId(ctx.uid, node.id, s)

const value = (path: string) => getPath(ctx.model(), path)
const isDisabled = (node: PropertyNode) => node.kind !== 'group' && flag(node.field.disabled, ctx.model())
const isReadonly = (node: Extract<PropertyNode, { kind: 'field' }>) => ctx.readonly() || node.type === 'readonly'

/** Has a default that differs from the value */
function canReset(path: string): boolean {
  const d = ctx.defaults()
  if (!d || ctx.readonly()) return false
  const def = getPath(d, path)
  return def !== undefined && !valuesEqual(def, value(path))
}

// ── Arrays ───────────────────────────────────────────────────────────────────────────────────────────
function list(path: string): unknown[] {
  const v = value(path)
  return Array.isArray(v) ? v : []
}
function addItem(node: Extract<PropertyNode, { kind: 'array' }>) {
  const l = list(node.path)
  ctx.set(node.path, [...l, newArrayItem(node.field, l)])
}
function removeItem(arrayPath: string, i: number) {
  const l = list(arrayPath).slice()
  l.splice(i, 1)
  ctx.set(arrayPath, l)
}
function moveItem(arrayPath: string, i: number, by: number, e?: Event) {
  const l = list(arrayPath).slice()
  const j = i + by
  if (j < 0 || j >= l.length) return
  ;[l[i], l[j]] = [l[j], l[i]]
  ctx.set(arrayPath, l)
  // Keep focus on the same action of the row that moved
  const btn = (e?.currentTarget as HTMLElement | undefined)
  const action = btn?.dataset.propertyAction
  if (btn && action) {
    const root = btn.closest('.m3-property-grid')
    requestAnimationFrame(() => {
      const target = root?.querySelector<HTMLElement>(`[data-property-path="${arrayPath}.${j}"] [data-property-action="${action}"]:not(:disabled)`)
      target?.focus()
    })
  }
}

const sectionHeader = computed(() => [
  'relative flex w-full min-w-0 items-center gap-1 rounded-sm text-start text-on-surface outline-none',
  'hover:bg-on-surface/8 active:bg-on-surface/10',
  compact.value ? 'min-h-8 px-1 text-label-large' : 'min-h-10 px-2 text-title-small',
])
const rowClass = computed(() => [
  'm3-property-grid__row grid items-center gap-x-3',
  compact.value ? 'gap-y-0.5 py-0.5' : 'gap-y-1 py-1',
  ctx.stacked.value ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[var(--m3-property-grid-label-width)_minmax(0,1fr)_auto]',
])
const labelClass = computed(() => [
  'm3-property-grid__label min-w-0 truncate',
  ctx.stacked.value ? 'col-span-2 text-label-medium' : compact.value ? 'text-body-small' : 'text-body-medium',
  'text-on-surface-variant',
])
const fieldScope = (node: Extract<PropertyNode, { kind: 'field' }>) => ({
  field: node.field,
  path: node.path,
  value: value(node.path),
  update: (v: unknown) => ctx.set(node.path, v),
  id: sid(node, 'input'),
  labelId: sid(node, 'label'),
  disabled: isDisabled(node),
  readonly: ctx.readonly(),
  error: ctx.error(node.path, node.field),
  density: ctx.density(),
  mixed: ctx.mixed(node.path),
})
</script>

<template>
  <template v-for="node in nodes" :key="node.id">
    <!-- A group, a nested object or an array: a collapsible section -->
    <section
      v-if="node.kind !== 'field'"
      class="m3-property-grid__section"
      :class="node.kind === 'group' ? 'm3-property-grid__group' : 'm3-property-grid__nested'"
      :data-property-path="node.kind === 'group' ? undefined : node.path"
      :data-property-group="node.kind === 'group' ? node.name : undefined"
    >
      <div class="flex min-w-0 items-center gap-1">
        <component :is="heading" class="m-0 min-w-0 flex-1">
          <button
            :id="sid(node, 'header')"
            v-ripple
            v-focus-ring
            type="button"
            :class="sectionHeader"
            :aria-expanded="open(node.id)"
            :aria-controls="sid(node, 'body')"
            :disabled="ctx.searching() || undefined"
            @click="ctx.toggle(node.id)"
          >
            <MIcon
              name="chevron_right"
              :size="compact ? 18 : 20"
              class="shrink-0 text-on-surface-variant transition-transform duration-200 m3-rtl:-scale-x-100"
              :class="open(node.id) && 'rotate-90 m3-rtl:-rotate-90'"
            />
            <slot
              v-if="node.kind === 'group'"
              name="group-header"
              :group="node.name"
              :open="open(node.id)"
              :count="node.children.length"
            >
              <span class="min-w-0 flex-1 truncate">{{ node.name }}</span>
            </slot>
            <template v-else>
              <span class="min-w-0 truncate" >{{ node.label }}</span>
              <span v-if="node.kind === 'array'" class="shrink-0 text-body-small text-on-surface-variant">[{{ list(node.path).length }}]</span>
            </template>
          </button>
        </component>
        <MIconButton
          v-if="node.kind !== 'group' && ctx.drillable()"
          icon="arrow_forward"
          size="xs"
          :label="formatMessage(t.propertyOpen, { name: node.label }, t.lang)"
          data-property-action="open"
          @click="ctx.drill(node.path)"
        />
        <template v-if="node.kind !== 'group' && !ctx.readonly()">
          <MIconButton
            v-if="canReset(node.path)"
            icon="restart_alt"
            size="xs"
            :label="t.propertyReset"
            data-property-action="reset"
            @click="ctx.reset(node.path)"
          />
          <template v-if="node.kind === 'object' && node.arrayPath !== undefined">
            <MIconButton icon="arrow_upward" size="xs" :label="t.propertyMoveUp" data-property-action="up" :disabled="node.index === 0 || isDisabled(node)" @click="moveItem(node.arrayPath!, node.index!, -1, $event)" />
            <MIconButton icon="arrow_downward" size="xs" :label="t.propertyMoveDown" data-property-action="down" :disabled="node.index === node.arrayLength! - 1 || isDisabled(node)" @click="moveItem(node.arrayPath!, node.index!, 1, $event)" />
            <MIconButton icon="delete" size="xs" :label="t.remove" data-property-action="remove" :disabled="isDisabled(node)" @click="removeItem(node.arrayPath!, node.index!)" />
          </template>
          <MIconButton
            v-if="node.kind === 'array'"
            icon="add"
            size="xs"
            :label="t.propertyAddItem"
            data-property-action="add"
            :disabled="isDisabled(node)"
            @click="addItem(node)"
          />
        </template>
      </div>
      <MCollapse
        :id="sid(node, 'body')"
        :open="open(node.id)"
        role="region"
        :aria-labelledby="sid(node, 'header')"
      >
        <div :class="node.kind === 'group' ? 'pb-1' : 'ms-3 border-s border-outline-variant ps-2'">
          <Self :nodes="node.kind === 'array' ? node.items : node.children" :depth="depth + 1">
            <template v-for="(_, name) in $slots" #[name]="scope"><slot :name="name" v-bind="scope ?? {}" /></template>
          </Self>
        </div>
      </MCollapse>
    </section>

    <!-- A property: label | editor | actions -->
    <div
      v-else
      :class="rowClass"
      :data-property-path="node.path"
    >
      <label :id="sid(node, 'label')" :for="sid(node, 'input')" :class="labelClass" :title="node.label">{{ node.label }}</label>
      <div class="min-w-0">
        <slot
          v-if="$slots[`field-${node.path}`]"
          :name="`field-${node.path}`"
          v-bind="fieldScope(node)"
        />
        <slot
          v-else-if="node.type === 'custom' && $slots.field"
          name="field"
          v-bind="fieldScope(node)"
        />
        <PropertyEditor
          v-else
          :type="node.type"
          :field="node.field"
          :value="value(node.path)"
          :label="node.label"
          :disabled="isDisabled(node)"
          :readonly="isReadonly(node)"
          :invalid="!!ctx.error(node.path, node.field)"
          :mixed="ctx.mixed(node.path)"
          :density="ctx.density()"
          :input-id="sid(node, 'input')"
          :label-id="sid(node, 'label')"
          :described-by="[node.field.description ? sid(node, 'desc') : '', ctx.error(node.path, node.field) ? sid(node, 'error') : ''].filter(Boolean).join(' ') || undefined"
          @update="ctx.set(node.path, $event)"
        />
      </div>
      <div class="flex shrink-0 items-center">
        <span
          v-if="ctx.mixed(node.path) && !ctx.readonly() && !mixedInPlaceholder(node.type, compact)"
          class="m3-property-grid__mixed px-1 text-body-medium text-on-surface-variant"
          aria-hidden="true"
          :title="t.propertyMixed"
        >{{ MIXED }}</span>
        <MIconButton
          v-if="canReset(node.path)"
          icon="restart_alt"
          size="xs"
          :label="t.propertyReset"
          data-property-action="reset"
          :disabled="isDisabled(node)"
          @click="ctx.reset(node.path)"
        />
        <template v-if="node.arrayPath !== undefined && !ctx.readonly()">
          <MIconButton icon="arrow_upward" size="xs" :label="t.propertyMoveUp" data-property-action="up" :disabled="node.index === 0 || isDisabled(node)" @click="moveItem(node.arrayPath!, node.index!, -1, $event)" />
          <MIconButton icon="arrow_downward" size="xs" :label="t.propertyMoveDown" data-property-action="down" :disabled="node.index === node.arrayLength! - 1 || isDisabled(node)" @click="moveItem(node.arrayPath!, node.index!, 1, $event)" />
          <MIconButton icon="delete" size="xs" :label="t.remove" data-property-action="remove" :disabled="isDisabled(node)" @click="removeItem(node.arrayPath!, node.index!)" />
        </template>
      </div>
      <p
        v-if="node.field.description"
        :id="sid(node, 'desc')"
        class="text-body-small text-on-surface-variant"
        :class="ctx.stacked.value ? 'col-span-2' : 'col-start-2 col-span-2'"
      >{{ node.field.description }}</p>
      <p
        v-if="ctx.error(node.path, node.field)"
        :id="sid(node, 'error')"
        role="alert"
        class="text-body-small text-error"
        :class="ctx.stacked.value ? 'col-span-2' : 'col-start-2 col-span-2'"
      >{{ ctx.error(node.path, node.field) }}</p>
    </div>
  </template>
</template>
