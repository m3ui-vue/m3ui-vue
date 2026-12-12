<script lang="ts">
export type TrigProjection = 'sin' | 'cos' | 'tan'

const SQ2 = '√2/2'
const SQ3 = '√3/2'
// Exact sin/cos of the multiples of 30° and 45°, by degrees in the first quadrant
const EXACT: Record<number, [sin: string, cos: string, tan: string]> = {
  0: ['0', '1', '0'], 30: ['1/2', SQ3, '√3/3'], 45: [SQ2, SQ2, '1'], 60: [SQ3, '1/2', '√3'], 90: ['1', '0', '∞'],
}

/** sin, cos and tan of an angle in degrees written exactly (`√3/2`), or null when it isn't a special angle */
export function exactTrig(deg: number): { sin: string; cos: string; tan: string | null } | null {
  const d = ((Math.round(deg * 1e6) / 1e6) % 360 + 360) % 360
  const ref = d <= 90 ? d : d <= 180 ? 180 - d : d <= 270 ? d - 180 : 360 - d
  const e = EXACT[Math.round(ref * 1e6) / 1e6]
  if (!e) return null
  const sSign = d > 180 && d < 360 ? '−' : ''
  const cSign = d > 90 && d < 270 ? '−' : ''
  const sign = (s: string, v: string) => (v === '0' ? '0' : s + v)
  const sin = sign(sSign, e[0])
  const cos = sign(cSign, e[1])
  const tan = e[2] === '∞' ? null : sign((sSign === '−') !== (cSign === '−') ? '−' : '', e[2])
  return { sin, cos, tan }
}

/** An angle in degrees as a multiple of π (`5π/6`), when it's a multiple of 15° */
export function piFraction(deg: number): string | null {
  const twelfths = deg / 15
  if (Math.abs(twelfths - Math.round(twelfths)) > 1e-9) return null
  let n = Math.round(twelfths), d = 12
  if (n === 0) return '0'
  const g = (a: number, b: number): number => (b ? g(b, a % b) : Math.abs(a))
  const k = g(n, d)
  n /= k; d /= k
  const num = n === 1 ? 'π' : n === -1 ? '−π' : `${n < 0 ? '−' : ''}${Math.abs(n)}π`
  return d === 1 ? num : `${num}/${d}`
}
</script>

<script setup lang="ts">
/**
 * The unit circle: drag the point (or use the keyboard) to set an angle (v-model, in degrees or radians) and see
 * its sine, cosine and tangent as segments, with the special angles marked and their exact values (`√3/2`) in the
 * readout. Dragging is drawn to the special angles when it comes close (`magnet`). The point is a slider for
 * keyboards and screen readers: arrows step by `step` degrees (Shift for 15°), Page Up/Down jump between special
 * angles, Home goes back to 0.
 *
 * Always counterclockwise from the positive x axis, also in right-to-left pages. From the `/math` entry point.
 * Not an M3 spec component.
 *
 * @slot readout Replaces the values under the figure: `{ degrees, radians, sin, cos, tan, exact }`
 * @event update:modelValue The angle, in `unit`
 * @event change The angle once a drag or a key press ends
 */
import { computed, ref } from 'vue'
import { useLocale } from '../composables/useLocale'
import { clean } from '../composables/_mathFigure'

defineOptions({ name: 'MUnitCircle' })

const props = withDefaults(
  defineProps<{
    /** The angle (v-model), in `unit` */
    modelValue?: number
    /** Degrees or radians, for the model and the readout */
    unit?: 'deg' | 'rad'
    /** Which projections to draw */
    projections?: TrigProjection[]
    /** Marks the multiples of 30° and 45°, with their labels */
    specialAngles?: boolean
    /** How the special angles are labeled: degrees, radians (as multiples of π) or both */
    labels?: 'deg' | 'rad' | 'both' | 'none'
    /** Degrees per arrow key step, and what a drag rounds to (0 for none) */
    step?: number
    /** A drag within this many degrees of a special angle lands on it (0 to turn off) */
    magnet?: number
    /** Shows the angle and its sin, cos and tan under the figure */
    showValues?: boolean
    /** Largest width in px; it shrinks with its container */
    size?: number
    disabled?: boolean
  }>(),
  {
    modelValue: 0, unit: 'deg', projections: () => ['sin', 'cos'], specialAngles: true, labels: 'deg', step: 1,
    magnet: 3, showValues: true, size: 360,
  },
)

const emit = defineEmits<{ 'update:modelValue': [number]; change: [number] }>()
const t = useLocale()

const degrees = computed(() => {
  const d = props.unit === 'rad' ? (props.modelValue * 180) / Math.PI : props.modelValue
  return ((d % 360) + 360) % 360
})
const rad = computed(() => (degrees.value * Math.PI) / 180)
const cos = computed(() => clean(Math.cos(rad.value)))
const sin = computed(() => clean(Math.sin(rad.value)))
const tan = computed(() => (Math.abs(cos.value) < 1e-12 ? null : clean(Math.tan(rad.value))))
const exact = computed(() => exactTrig(degrees.value))

const SPECIAL = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330]

function setDegrees(d: number, kind: 'update:modelValue' | 'change' = 'update:modelValue') {
  let nd = ((d % 360) + 360) % 360
  if (Math.abs(nd - 360) < 1e-9) nd = 0
  const out = props.unit === 'rad' ? clean((nd * Math.PI) / 180) : clean(nd)
  if (kind === 'change') emit('change', out)
  else if (out !== props.modelValue) emit('update:modelValue', out)
}

// ─── Geometry (SVG units: the circle has radius 1, y up through a flipped group) ─────────────────────────────
const VIEW = 1.5
const px = computed(() => cos.value)
const py = computed(() => sin.value)
const arcPath = computed(() => {
  const r = 0.22
  const d = degrees.value
  if (d < 0.01) return ''
  const large = d > 180 ? 1 : 0
  const x = r * Math.cos(rad.value), y = r * Math.sin(rad.value)
  return `M ${r} 0 A ${r} ${r} 0 ${large} 1 ${x} ${y}`
})
const tanY = computed(() => (tan.value == null ? null : Math.max(-VIEW, Math.min(VIEW, tan.value))))
const specialMarks = computed(() => SPECIAL.map((d) => {
  const r = (d * Math.PI) / 180
  const deg = `${d}°`
  const pi = piFraction(d) ?? ''
  const text = props.labels === 'rad' ? pi : props.labels === 'both' ? `${deg} · ${pi}` : props.labels === 'none' ? '' : deg
  return { d, x: Math.cos(r), y: Math.sin(r), lx: Math.cos(r) * 1.2, ly: Math.sin(r) * 1.2, text }
}))

// ─── Dragging ────────────────────────────────────────────────────────────────────────────────────────────────────
const svg = ref<SVGSVGElement | null>(null)
const handle = ref<SVGGElement | null>(null)
const dragging = ref(false)

function degreesAt(e: PointerEvent): number | null {
  const r = svg.value!.getBoundingClientRect()
  const x = e.clientX - (r.left + r.width / 2)
  const y = (r.top + r.height / 2) - e.clientY
  if (Math.hypot(x, y) < 2) return null
  let d = (Math.atan2(y, x) * 180) / Math.PI
  if (d < 0) d += 360
  if (props.magnet) {
    for (const s of [...SPECIAL, 360]) if (Math.abs(d - s) <= props.magnet) return s
  }
  return props.step ? Math.round(d / props.step) * props.step : d
}

function onDown(e: PointerEvent) {
  if (props.disabled || e.button > 0) return
  const d = degreesAt(e)
  dragging.value = true
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  if (d != null) setDegrees(d)
  ;(handle.value as unknown as HTMLElement | null)?.focus?.({ preventScroll: true })
  e.preventDefault()
}
function onMove(e: PointerEvent) {
  if (!dragging.value) return
  const d = degreesAt(e)
  if (d != null) setDegrees(d)
}
function onUp() {
  if (!dragging.value) return
  dragging.value = false
  setDegrees(degrees.value, 'change')
}

function onKey(e: KeyboardEvent) {
  if (props.disabled) return
  const d = degrees.value
  const small = e.shiftKey ? 15 : props.step || 1
  let next: number | null = null
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = d + small
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = d - small
  else if (e.key === 'PageUp') next = SPECIAL.find((s) => s > d + 1e-9) ?? 360
  else if (e.key === 'PageDown') next = [...SPECIAL].reverse().find((s) => s < d - 1e-9) ?? (d > 0 ? 0 : 330)
  else if (e.key === 'Home') next = 0
  if (next == null) return
  e.preventDefault()
  setDegrees(next)
  setDegrees(next, 'change')
}

const nf = computed(() => new Intl.NumberFormat(t.lang, { maximumFractionDigits: 3 }))
const fmt = (v: number) => nf.value.format(v).replace('-', '−')
const angleText = computed(() => {
  const pi = piFraction(degrees.value)
  const radText = pi ?? fmt(rad.value)
  return props.unit === 'rad' ? `${radText} (${fmt(degrees.value)}°)` : `${fmt(degrees.value)}° (${radText}${pi ? '' : ' rad'})`
})
const has = (p: TrigProjection) => props.projections.includes(p)
</script>

<template>
  <div class="m3-unit-circle flex w-full flex-col items-center gap-3 select-none" dir="ltr" :style="{ maxWidth: `${size}px` }">
    <!-- Drawn in unit coordinates (a 0.08 font): an inherited letter-spacing in px would scatter the labels' digits -->
    <svg
      ref="svg"
      :viewBox="`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`"
      class="aspect-square w-full touch-none overflow-visible"
      style="letter-spacing: 0"
      :class="disabled ? 'opacity-[0.38]' : 'cursor-pointer'"
      role="group"
      :aria-label="t.unitCircle"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <g transform="scale(1,-1)">
        <!-- Axes and the circle -->
        <line :x1="-VIEW + 0.05" y1="0" :x2="VIEW - 0.05" y2="0" class="stroke-outline" stroke-width="0.008" />
        <line x1="0" :y1="-VIEW + 0.05" x2="0" :y2="VIEW - 0.05" class="stroke-outline" stroke-width="0.008" />
        <circle r="1" fill="none" class="stroke-on-surface-variant" stroke-width="0.012" />
        <template v-if="specialAngles">
          <circle v-for="m in specialMarks" :key="m.d" :cx="m.x" :cy="m.y" r="0.018" class="fill-on-surface-variant" data-special />
        </template>

        <!-- Projections -->
        <line v-if="has('tan') && tanY != null" x1="1" :y1="-VIEW" x2="1" :y2="VIEW" class="stroke-outline-variant" stroke-width="0.006" stroke-dasharray="0.03 0.03" />
        <line v-if="has('tan') && tanY != null" x1="0" y1="0" x2="1" :y2="tanY" class="stroke-secondary" stroke-width="0.008" stroke-dasharray="0.03 0.02" />
        <line v-if="has('tan') && tanY != null" x1="1" y1="0" x2="1" :y2="tanY" class="stroke-secondary" stroke-width="0.03" stroke-linecap="round" data-projection="tan" />
        <line v-if="has('cos')" x1="0" y1="0" :x2="px" y2="0" class="stroke-primary" stroke-width="0.03" stroke-linecap="round" data-projection="cos" />
        <line v-if="has('sin')" :x1="px" y1="0" :x2="px" :y2="py" class="stroke-tertiary" stroke-width="0.03" stroke-linecap="round" data-projection="sin" />

        <!-- Angle and radius -->
        <path v-if="arcPath" :d="arcPath" fill="none" class="stroke-primary" stroke-width="0.012" />
        <line x1="0" y1="0" :x2="px" :y2="py" class="stroke-on-surface" stroke-width="0.014" />
        <circle r="0.02" class="fill-on-surface" />

        <g
          ref="handle"
          role="slider"
          :tabindex="disabled ? -1 : 0"
          :aria-label="t.unitCircleAngle"
          :aria-valuemin="0"
          :aria-valuemax="unit === 'rad' ? 6.283 : 360"
          :aria-valuenow="modelValue"
          :aria-valuetext="angleText"
          :aria-disabled="disabled || undefined"
          class="group outline-none"
          @keydown="onKey"
        >
          <circle :cx="px" :cy="py" r="0.16" class="fill-primary opacity-0 transition-opacity duration-150 group-hover:opacity-[0.08] group-focus-visible:opacity-[0.12]" :class="dragging ? 'opacity-[0.12]' : ''" />
          <circle :cx="px" :cy="py" r="0.13" fill="none" class="stroke-secondary opacity-0 group-focus-visible:opacity-100" stroke-width="0.02" />
          <circle :cx="px" :cy="py" r="0.06" class="fill-primary stroke-surface" stroke-width="0.015" data-handle />
        </g>
      </g>

      <!-- Labels, outside the flipped group so text reads upright -->
      <template v-if="specialAngles && labels !== 'none'">
        <text
          v-for="m in specialMarks"
          :key="'l' + m.d"
          :x="m.lx"
          :y="-m.ly"
          text-anchor="middle"
          dominant-baseline="central"
          class="fill-on-surface-variant"
          :style="{ fontSize: labels === 'both' ? '0.065px' : '0.08px' }"
        >{{ m.text }}</text>
      </template>
      <text x="0.3" :y="-0.08" class="fill-primary" style="font-size: 0.1px" dominant-baseline="central">θ</text>
    </svg>

    <div v-if="showValues" class="grid w-full grid-cols-2 gap-2 text-body-medium tabular-nums sm:grid-cols-4" aria-live="polite">
      <slot name="readout" :degrees="degrees" :radians="rad" :sin="sin" :cos="cos" :tan="tan" :exact="exact">
        <div class="rounded-xl bg-surface-container-high px-3 py-2">
          <div class="text-label-medium text-on-surface-variant">θ</div>
          <div class="text-title-medium text-on-surface">{{ angleText }}</div>
        </div>
        <div v-for="row in ([['sin', sin, exact?.sin, 'text-tertiary'], ['cos', cos, exact?.cos, 'text-primary'], ['tan', tan, exact?.tan, 'text-secondary']] as const)" :key="row[0]" class="rounded-xl bg-surface-container-high px-3 py-2" :data-value="row[0]">
          <div class="text-label-medium" :class="row[3]">{{ row[0] }} θ</div>
          <div class="text-title-medium text-on-surface">
            <template v-if="row[1] == null">±∞</template>
            <template v-else-if="row[2] && row[2] !== fmt(row[1])">{{ row[2] }} <span class="text-body-small text-on-surface-variant">≈ {{ fmt(row[1]) }}</span></template>
            <template v-else>{{ fmt(row[1]) }}</template>
          </div>
        </div>
      </slot>
    </div>
  </div>
</template>
