<script setup lang="ts">
/**
 * MDeviceTile — a smart-home device tile (a light, a plug, a lock, a thermostat, a camera…): the whole tile is an
 * on/off switch, with the device's icon, name and status. Not an M3 component (a plus), built from M3 pieces: off it
 * sits on surface-container-high, on it fills with the color's container, and the tile's corners and the shape behind
 * the icon morph on the Expressive fast spatial spring (reduced motion jumps). Two sizes: `small` (a row, 72dp tall)
 * and `large` (a card, with room for a level slider such as brightness and for extra content). No width of its own:
 * it fills its grid cell or flex item.
 *
 * @slot icon Replaces the icon; receives `{ on }`
 * @slot status Replaces the status text; receives `{ on, level }`
 * @slot default Extra content under the status in the large size (above the slider); receives `{ on }`
 * @event update:modelValue The new on/off state when the tile is clicked (or Space/Enter)
 * @event update:level The level while the slider moves
 */
import { computed, ref, useId } from 'vue'
import { useLocale } from '../composables/useLocale'
import { schemeSpring, useSpring } from '../composables/_useSpring'
import MIcon from './MIcon.vue'
import MShape, { type ShapeName } from './MShape.vue'
import MSlider from './MSlider.vue'

export type DeviceTileType = 'light' | 'plug' | 'lock' | 'thermostat' | 'camera' | 'fan' | 'speaker' | 'tv' | 'blinds' | 'generic'

const props = withDefaults(
  defineProps<{
    /** On (v-model) */
    modelValue?: boolean
    /** The device's name */
    label: string
    /** What kind of device: picks the default icon, the shape behind it when on, and (for `lock`) the status words */
    type?: DeviceTileType
    /** Material Symbols icon; defaults to the type's */
    icon?: string
    /** Icon when on (e.g. `lock` vs `lock_open`); defaults to `icon` or the type's */
    iconOn?: string
    /** Status text; defaults to On/Off (Locked/Unlocked for a lock), with the level when there is one */
    status?: string
    /** A level 0–100 (brightness, speed, volume…; v-model:level): a slider in the large size, a percentage in the status */
    level?: number | null
    /** `small` (a 72dp row) or `large` (a card) */
    size?: 'small' | 'large'
    /** The color role it fills with when on */
    color?: 'primary' | 'secondary' | 'tertiary'
    /** The shape behind the icon when on; defaults to the type's */
    shape?: ShapeName
    /** The shape behind the icon when off */
    offShape?: ShapeName
    /** Greyed and not interactive */
    disabled?: boolean
  }>(),
  {
    modelValue: false,
    type: 'generic',
    level: null,
    size: 'small',
    color: 'primary',
    offShape: 'Circle',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'update:level': [value: number]
}>()

const t = useLocale()
const statusId = `m3-device-tile-${useId()}`

const ICONS: Record<DeviceTileType, [string, string]> = {
  light: ['lightbulb', 'lightbulb'],
  plug: ['power', 'power'],
  lock: ['lock_open', 'lock'],
  thermostat: ['thermostat', 'thermostat'],
  camera: ['videocam_off', 'videocam'],
  fan: ['mode_fan_off', 'mode_fan'],
  speaker: ['speaker', 'speaker'],
  tv: ['tv_off', 'tv'],
  blinds: ['blinds', 'blinds_closed'],
  generic: ['devices_other', 'devices_other'],
}
const SHAPES: Record<DeviceTileType, ShapeName> = {
  light: 'Sunny',
  plug: 'Cookie4Sided',
  lock: 'Cookie6Sided',
  thermostat: 'Cookie9Sided',
  camera: 'Clover4Leaf',
  fan: 'Clover8Leaf',
  speaker: 'Cookie12Sided',
  tv: 'Square',
  blinds: 'Slanted',
  generic: 'Cookie9Sided',
}

const on = computed(() => props.modelValue)
const iconName = computed(() => (on.value ? props.iconOn ?? props.icon ?? ICONS[props.type][1] : props.icon ?? ICONS[props.type][0]))
const shapeName = computed(() => (on.value ? props.shape ?? SHAPES[props.type] : props.offShape))
const hasLevel = computed(() => props.level != null && Number.isFinite(props.level))
const pct = computed(() => new Intl.NumberFormat(t.lang, { style: 'percent' }).format(Math.min(100, Math.max(0, props.level ?? 0)) / 100))
const statusText = computed(() => {
  if (props.status) return props.status
  const word = props.type === 'lock' ? (on.value ? t.deviceLocked : t.deviceUnlocked) : on.value ? t.deviceOn : t.deviceOff
  return on.value && hasLevel.value ? `${word} · ${pct.value}` : word
})

const large = computed(() => props.size === 'large')
const colors = computed(() =>
  on.value
    ? {
        '--m3-tile-bg': `var(--color-${props.color}-container)`,
        '--m3-tile-fg': `var(--color-on-${props.color}-container)`,
        '--m3-tile-fg-variant': `var(--color-on-${props.color}-container)`,
        '--m3-tile-shape': `var(--color-${props.color})`,
        '--m3-tile-icon': `var(--color-on-${props.color})`,
      }
    : {
        '--m3-tile-bg': 'var(--color-surface-container-high)',
        '--m3-tile-fg': 'var(--color-on-surface)',
        '--m3-tile-fg-variant': 'var(--color-on-surface-variant)',
        '--m3-tile-shape': 'var(--color-surface-container-highest)',
        '--m3-tile-icon': 'var(--color-on-surface-variant)',
      },
)

// Corners morph with the state: rounder (a pill on the small row) when on, on the Expressive fast spatial spring
const root = ref<HTMLElement>()
const radius = computed(() => (on.value ? (large.value ? 40 : 36) : large.value ? 24 : 20))
useSpring(
  () => [radius.value],
  ([r]) => { if (root.value) root.value.style.borderRadius = `${r}px` },
  schemeSpring('fastSpatial', () => 'expressive'),
)

function toggle() {
  if (props.disabled) return
  emit('update:modelValue', !on.value)
}
</script>

<template>
  <div
    ref="root"
    class="m3-device-tile"
    :class="[large ? 'm3-device-tile-large' : 'm3-device-tile-small', { 'm3-device-tile-disabled': disabled }]"
    :style="colors"
    :data-on="on || undefined"
  >
    <button
      type="button"
      role="switch"
      class="m3-device-tile-switch focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
      :aria-checked="on"
      :aria-label="label"
      :aria-describedby="statusId"
      :disabled="disabled"
      @click="toggle"
    >
      <span class="m3-device-tile-state" />
    </button>

    <span class="m3-device-tile-icon" :class="large ? 'size-12' : 'size-10'">
      <MShape :shape="shapeName" class="m3-device-tile-icon-shape" />
      <span class="relative flex items-center justify-center" aria-hidden="true">
        <slot name="icon" :on="on"><MIcon :name="iconName" :size="24" :filled="on" /></slot>
      </span>
    </span>

    <span class="m3-device-tile-text">
      <span class="truncate" :class="large ? 'text-title-medium' : 'text-title-small'">{{ label }}</span>
      <span :id="statusId" class="truncate" :class="large ? 'text-body-medium' : 'text-body-small'" style="color: var(--m3-tile-fg-variant)">
        <slot name="status" :on="on" :level="level">{{ statusText }}</slot>
      </span>
    </span>

    <div v-if="large && $slots.default" class="m3-device-tile-extra">
      <slot :on="on" />
    </div>

    <div v-if="large && hasLevel" class="m3-device-tile-slider">
      <MSlider
        :model-value="level ?? 0"
        :min="0"
        :max="100"
        :disabled="disabled || !on"
        :color="color"
        :aria-label="t.deviceLevel.replace('{label}', label)"
        @update:model-value="(v: number | [number, number]) => emit('update:level', Array.isArray(v) ? v[0] : v)"
      />
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-device-tile {
    position: relative;
    display: flex;
    min-width: 0;
    overflow: hidden;
    border-radius: 20px;
    background: var(--m3-tile-bg);
    color: var(--m3-tile-fg);
    transition: background-color 250ms cubic-bezier(0.2, 0, 0, 1), color 250ms cubic-bezier(0.2, 0, 0, 1);
  }
}
.m3-device-tile-small {
  min-height: 72px;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding: 12px 16px 12px 16px;
}
.m3-device-tile-large {
  min-height: 152px;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
}
.m3-device-tile-switch {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  cursor: pointer;
  outline: none;
  -webkit-tap-highlight-color: transparent;
}
.m3-device-tile-switch:disabled { cursor: default; }
.m3-device-tile-state {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: currentColor;
  opacity: 0;
  transition: opacity 150ms linear;
  pointer-events: none;
}
.m3-device-tile-switch:not(:disabled):hover .m3-device-tile-state { opacity: 0.08; }
.m3-device-tile-switch:not(:disabled):active .m3-device-tile-state { opacity: 0.1; }
.m3-device-tile-icon {
  position: relative;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  color: var(--m3-tile-icon);
  pointer-events: none;
}
.m3-device-tile-icon-shape {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--m3-tile-shape);
  transition: color 250ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-device-tile-text {
  position: relative;
  display: flex;
  min-width: 0;
  flex-direction: column;
  pointer-events: none;
}
.m3-device-tile-large .m3-device-tile-text { margin-top: auto; }
.m3-device-tile-extra { position: relative; width: 100%; }
.m3-device-tile-slider {
  position: relative;
  width: 100%;
  /* Above the tile's switch, so the slider takes its own presses */
  z-index: 1;
}
.m3-device-tile-disabled > :not(.m3-device-tile-switch) { opacity: 0.38; }
@media (prefers-reduced-motion: reduce) {
  .m3-device-tile, .m3-device-tile-icon-shape { transition: none; }
}
</style>
