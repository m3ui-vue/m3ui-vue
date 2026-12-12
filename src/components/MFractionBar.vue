<script setup lang="ts">
/**
 * A fraction drawn for teaching: a bar or a circle cut into `denominator` equal parts with the numerator's parts
 * shaded. Parts are buttons: by default tapping one shades up to it (v-model: the numerator; tapping the last
 * shaded part takes it back), and with an array model each part toggles on its own. `wholes` draws several bars or
 * circles for fractions greater than one (`7/4`). Stack bars of the same width to compare fractions or show
 * equivalent ones; `simplify` writes the reduced form beside it (`6/8 = 3/4`).
 *
 * Arrow keys move between parts; Enter or Space taps one. From the `/math` entry point. Not an M3 spec component.
 *
 * @slot label Replaces the label beside it: `{ numerator, denominator, simplified, value }`
 * @event update:modelValue The numerator (a number model) or which parts are shaded (an array model)
 */
import { computed, ref } from 'vue'
import { useLocale } from '../composables/useLocale'
import { FIGURE_COLORS, type FigureColor } from '../composables/_mathFigure'

defineOptions({ name: 'MFractionBar' })

const props = withDefaults(
  defineProps<{
    /** The numerator (v-model), or which parts are shaded, one boolean per part */
    modelValue?: number | boolean[]
    /** How many equal parts a whole is cut into */
    denominator?: number
    /** How many wholes are drawn, for fractions greater than one */
    wholes?: number
    /** Bars or circles (pie) */
    shape?: 'bar' | 'circle'
    /** The label beside it: the fraction, a decimal, a percent, or none */
    label?: 'fraction' | 'mixed' | 'decimal' | 'percent' | 'none'
    /** Adds the reduced form to a fraction label (`6/8 = 3/4`) */
    simplify?: boolean
    /** Writes `1/d` in each part */
    partLabels?: boolean
    color?: FigureColor
    /** Shows it without letting parts be tapped */
    readonly?: boolean
    /** Size of a circle, in px (bars take the container's width) */
    size?: number
  }>(),
  { modelValue: 0, denominator: 4, wholes: 1, shape: 'bar', label: 'fraction', color: 'primary', size: 160 },
)

const emit = defineEmits<{ 'update:modelValue': [number | boolean[]] }>()
const t = useLocale()

const d = computed(() => Math.max(1, Math.floor(props.denominator)))
const total = computed(() => d.value * Math.max(1, Math.floor(props.wholes)))
const filled = computed<boolean[]>(() => {
  const m = props.modelValue
  if (Array.isArray(m)) return Array.from({ length: total.value }, (_, i) => !!m[i])
  return Array.from({ length: total.value }, (_, i) => i < m)
})
const numerator = computed(() => filled.value.filter(Boolean).length)

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
const simplified = computed<[number, number]>(() => {
  const g = gcd(numerator.value, d.value) || 1
  return [numerator.value / g, d.value / g]
})

const nf = computed(() => new Intl.NumberFormat(t.lang, { maximumFractionDigits: 3 }))
const pf = computed(() => new Intl.NumberFormat(t.lang, { style: 'percent', maximumFractionDigits: 1 }))
const labelText = computed(() => {
  const n = numerator.value, den = d.value
  switch (props.label) {
    case 'decimal': return nf.value.format(n / den)
    case 'percent': return pf.value.format(n / den)
    case 'mixed': {
      const whole = Math.floor(n / den), rest = n % den
      if (!whole) return `${rest}/${den}`
      return rest ? `${whole} ${rest}/${den}` : String(whole)
    }
    case 'none': return ''
    default: {
      const [sn, sd] = simplified.value
      return props.simplify && (sn !== n || sd !== den) ? `${n}/${den} = ${sd === 1 ? sn : `${sn}/${sd}`}` : `${n}/${den}`
    }
  }
})

function tap(i: number) {
  if (props.readonly) return
  if (Array.isArray(props.modelValue)) {
    const next = [...filled.value]
    next[i] = !next[i]
    emit('update:modelValue', next)
  } else {
    // Tapping the last shaded part takes it back; any other part shades up to it
    emit('update:modelValue', numerator.value === i + 1 ? i : i + 1)
  }
}

const parts = ref<(HTMLElement | SVGElement)[]>([])
function onKey(e: KeyboardEvent, i: number) {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
  let to: number | null = step ? i + step : e.key === 'Home' ? 0 : e.key === 'End' ? total.value - 1 : null
  if (to == null) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(i) }
    return
  }
  e.preventDefault()
  to = Math.min(total.value - 1, Math.max(0, to))
  ;(parts.value[to] as HTMLElement | undefined)?.focus()
}

const partAria = (i: number) => t.fractionPart.replace('{i}', String((i % d.value) + 1)).replace('{d}', String(d.value))
const groupAria = computed(() => t.fractionValue.replace('{n}', String(numerator.value)).replace('{d}', String(d.value)))
const colors = computed(() => FIGURE_COLORS[props.color])

// Pie slices of radius 1 around (0, 0), starting at 12 o'clock and going clockwise
function slice(k: number): string {
  if (d.value === 1) return 'M 0 -1 A 1 1 0 1 1 -0.0001 -1 Z'
  const a0 = (k / d.value) * Math.PI * 2 - Math.PI / 2
  const a1 = ((k + 1) / d.value) * Math.PI * 2 - Math.PI / 2
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M 0 0 L ${Math.cos(a0)} ${Math.sin(a0)} A 1 1 0 ${large} 1 ${Math.cos(a1)} ${Math.sin(a1)} Z`
}
function sliceLabel(k: number): [number, number] {
  const a = ((k + 0.5) / d.value) * Math.PI * 2 - Math.PI / 2
  const r = d.value === 1 ? 0 : 0.62
  return [Math.cos(a) * r, Math.sin(a) * r]
}
const wholeIndexes = computed(() => Array.from({ length: Math.max(1, Math.floor(props.wholes)) }, (_, w) => w))
</script>

<template>
  <div class="m3-fraction-bar flex flex-wrap items-center gap-x-4 gap-y-2" role="group" :aria-label="groupAria">
    <div class="flex min-w-0 flex-1 flex-wrap gap-3" :class="shape === 'bar' ? 'flex-col' : ''">
      <template v-for="w in wholeIndexes" :key="w">
        <!-- A bar -->
        <div v-if="shape === 'bar'" class="flex h-12 w-full gap-0.5">
          <button
            v-for="k in d"
            :key="k"
            :ref="(el) => { if (el) parts[w * d + k - 1] = el as HTMLElement }"
            type="button"
            class="group relative flex flex-1 items-center justify-center overflow-hidden rounded-sm text-label-large outline-none transition-colors duration-200 first:rounded-s-xl last:rounded-e-xl focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
            :class="[
              filled[w * d + k - 1] ? [colors.bg, colors.on] : 'bg-surface-container-highest text-on-surface-variant',
              readonly ? 'cursor-default' : 'cursor-pointer',
            ]"
            :aria-pressed="filled[w * d + k - 1]"
            :aria-label="partAria(w * d + k - 1)"
            :aria-disabled="readonly || undefined"
            :tabindex="readonly ? -1 : 0"
            data-part
            @click="tap(w * d + k - 1)"
            @keydown="onKey($event, w * d + k - 1)"
          >
            <span v-if="!readonly" class="absolute inset-0 bg-current opacity-0 transition-opacity duration-150 group-hover:opacity-[0.08] group-active:opacity-[0.12]" aria-hidden="true" />
            <span v-if="partLabels" class="relative">1/{{ d }}</span>
          </button>
        </div>

        <!-- A circle -->
        <svg v-else viewBox="-1.06 -1.06 2.12 2.12" :width="size" :height="size" class="overflow-visible">
          <g
            v-for="k in d"
            :key="k"
            :ref="(el) => { if (el) parts[w * d + k - 1] = el as SVGElement }"
            role="button"
            :tabindex="readonly ? -1 : 0"
            :aria-pressed="filled[w * d + k - 1]"
            :aria-label="partAria(w * d + k - 1)"
            :aria-disabled="readonly || undefined"
            class="group outline-none"
            :class="readonly ? '' : 'cursor-pointer'"
            data-part
            @click="tap(w * d + k - 1)"
            @keydown="onKey($event, w * d + k - 1)"
          >
            <path
              :d="slice(k - 1)"
              class="stroke-surface transition-colors duration-200 group-focus-visible:stroke-secondary"
              :class="filled[w * d + k - 1] ? colors.fill : 'fill-surface-container-highest'"
              stroke-width="0.03"
              stroke-linejoin="round"
            />
            <path v-if="!readonly" :d="slice(k - 1)" class="pointer-events-none fill-on-surface opacity-0 transition-opacity duration-150 group-hover:opacity-[0.08]" />
            <text
              v-if="partLabels"
              :x="sliceLabel(k - 1)[0]"
              :y="sliceLabel(k - 1)[1]"
              text-anchor="middle"
              dominant-baseline="central"
              class="pointer-events-none"
              :class="filled[w * d + k - 1] ? colors.onFill : 'fill-on-surface-variant'"
              style="font-size: 0.16px"
            >1/{{ d }}</text>
          </g>
        </svg>
      </template>
    </div>

    <div v-if="label !== 'none'" class="shrink-0 text-title-large tabular-nums" :class="colors.text" data-label>
      <slot name="label" :numerator="numerator" :denominator="d" :simplified="simplified" :value="numerator / d">{{ labelText }}</slot>
    </div>
  </div>
</template>
