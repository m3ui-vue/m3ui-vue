<script lang="ts">
// How many splashes are on screen: <html data-m3-splash> is set while any is, so a native shell's own chrome (the
// Electron title bar's native buttons, which no page element can cover) can take the splash's colors
let onScreen = 0
function markOnScreen(by: 1 | -1) {
  onScreen = Math.max(0, onScreen + by)
  if (typeof document === 'undefined') return
  if (onScreen) document.documentElement.setAttribute('data-m3-splash', '')
  else document.documentElement.removeAttribute('data-m3-splash')
}
</script>

<script setup lang="ts">
/**
 * A launch screen over the whole app while it starts: the app's logo (or a Material Symbol) centered on the surface
 * color, a loading indicator if it takes a while, and an exit where the logo grows a little as everything fades,
 * as Android's splash screen leaves. Not an M3 spec component (M3 leaves the launch screen to the platform).
 *
 * In a native shell it continues the system's own splash: show it from the start, and hide the native one once it's
 * on screen (`@shown`; `@m3ui-vue/capacitor/splash` has `hideNativeSplash()`), so nothing blinks in between. While
 * it's on screen (until its exit ends) `<html>` carries `data-m3-splash`.
 *
 * @slot default Replaces the logo
 * @slot footer Under everything, at the bottom (a brand line, a version)
 * @event shown It's on screen with its logo loaded (image decoded, fonts ready): the moment to hide a native splash under it
 * @event hidden Its exit finished and it's gone
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MPortal from './_MPortal.vue'
import MIcon from './MIcon.vue'
import MLoadingIndicator from './MLoadingIndicator.vue'
import { prefersReducedMotion } from '../composables/_springAnimation'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Shown while true; false plays the exit (after `minDuration`) */
    modelValue: boolean
    /** Image URL of the logo */
    logo?: string
    /** A Material Symbol instead of an image */
    icon?: string
    /** The logo's size in px */
    size?: number
    /** The app's name, under the logo (also its accessible name) */
    title?: string
    /** Shows a loading indicator when it's still up after `loadingDelay` ms */
    loading?: boolean
    loadingDelay?: number
    /** Stays at least this long (ms) once shown, so a fast start doesn't flash it */
    minDuration?: number
  }>(),
  { size: 112, loading: true, loadingDelay: 800, minDuration: 0 },
)

const emit = defineEmits<{ shown: []; hidden: [] }>()

const shownAt = ref(0)
const visible = ref(props.modelValue)
const showIndicator = ref(false)
let indicatorTimer: ReturnType<typeof setTimeout> | undefined
let hideTimer: ReturnType<typeof setTimeout> | undefined

function startIndicator() {
  clearTimeout(indicatorTimer)
  showIndicator.value = false
  if (props.loading) indicatorTimer = setTimeout(() => (showIndicator.value = true), props.loadingDelay)
}

const rootEl = ref<HTMLElement>()

let marked = false
function mark(on: boolean) {
  if (on === marked) return
  marked = on
  markOnScreen(on ? 1 : -1)
}

// The logo is ready when its image is decoded and the fonts (the icon's symbol font, the title's) are loaded: a
// native splash hidden before that uncovered an empty screen, then the title, then the icon. Capped, so a font that
// never loads can't hold the native splash forever
function logoReady(): Promise<unknown> {
  const img = rootEl.value?.querySelector('img')
  const waits: Promise<unknown>[] = []
  // fonts.ready alone resolves before layout has even asked for a font: load the ones the logo and title use
  if (typeof document !== 'undefined' && document.fonts && rootEl.value) {
    for (const el of rootEl.value.querySelectorAll<HTMLElement>('[data-splash-logo] *')) {
      if (!el.childElementCount && el.textContent?.trim()) {
        const cs = getComputedStyle(el)
        waits.push(document.fonts.load(`${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, el.textContent).catch(() => {}))
      }
    }
  }
  if (img) waits.push(img.decode().catch(() => {}))
  return Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 1500))])
}

function markShown() {
  shownAt.value = performance.now()
  startIndicator()
  // On screen with its logo: painted after that
  void logoReady().then(() => requestAnimationFrame(() => requestAnimationFrame(() => emit('shown'))))
}

onMounted(() => {
  if (visible.value) {
    mark(true)
    markShown()
  }
})

watch(
  () => props.modelValue,
  (on) => {
    clearTimeout(hideTimer)
    if (on) {
      if (!visible.value) {
        visible.value = true
        mark(true)
        markShown()
      }
      return
    }
    const wait = Math.max(0, props.minDuration - (performance.now() - shownAt.value))
    hideTimer = setTimeout(() => (visible.value = false), wait)
  },
)

onBeforeUnmount(() => {
  clearTimeout(indicatorTimer)
  clearTimeout(hideTimer)
  mark(false)
})

const label = computed(() => props.title)

// Exit: the logo grows a little while everything fades (Android 12's default splash exit is a fade; the slight
// scale gives it the M3 emphasized feel). Plays as a Web Animation, on the compositor
function onLeave(el: Element, done: () => void) {
  clearTimeout(indicatorTimer)
  const root = el as HTMLElement
  const reduce = prefersReducedMotion()
  const easing = 'cubic-bezier(0.3, 0, 0.8, 0.15)'
  const fade = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 150 : 300, easing, fill: 'forwards' })
  const logo = root.querySelector<HTMLElement>('[data-splash-logo]')
  if (logo && !reduce) logo.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }], { duration: 300, easing, fill: 'forwards' })
  fade.onfinish = () => {
    // Shown again during its exit: still on screen
    if (!visible.value) mark(false)
    done()
    emit('hidden')
  }
}
</script>

<template>
  <MPortal>
    <Transition :css="false" @leave="onLeave">
      <div
        v-if="visible"
        ref="rootEl"
        v-bind="$attrs"
        class="m3-splash fixed inset-0 z-[2000] flex flex-col items-center justify-center bg-surface text-on-surface"
        role="status"
        aria-busy="true"
        :aria-label="label"
      >
        <div data-splash-logo class="flex flex-col items-center gap-4">
          <slot>
            <img v-if="logo" :src="logo" alt="" :width="size" :height="size" class="object-contain" :style="{ width: `${size}px`, height: `${size}px` }" />
            <MIcon v-else-if="icon" :name="icon" :size="size" class="text-primary" />
          </slot>
          <p v-if="title" class="text-title-large">{{ title }}</p>
        </div>
        <div class="absolute inset-x-0 flex justify-center" :style="{ top: `calc(50% + ${size / 2 + (title ? 72 : 40)}px)` }">
          <Transition enter-active-class="transition-opacity duration-300" enter-from-class="opacity-0">
            <MLoadingIndicator v-if="showIndicator" :size="40" />
          </Transition>
        </div>
        <div v-if="$slots.footer" class="absolute inset-x-0 bottom-[calc(1.5rem+var(--m3-safe-bottom))] flex justify-center text-body-medium text-on-surface-variant">
          <slot name="footer" />
        </div>
      </div>
    </Transition>
  </MPortal>
</template>
