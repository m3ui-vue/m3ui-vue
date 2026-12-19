<script setup lang="ts">
/**
 * The generic M3 modal shell — Escape, scroll lock, focus and Teleport are handled internally. Supports a centered
 * card, a full-screen variant, and an optional icon that centers the title per spec.
 *
 * Focus follows the ARIA dialog pattern: on open it moves to an element with `autofocus` (or `data-autofocus`), else
 * the first control that isn't the close button; Tab and Shift+Tab stay inside; closing returns focus to the
 * element that opened it.
 *
 * Scrolling content shows M3's optional dividers by itself (`dividers`): one under the headline once the content has
 * scrolled away from the top, one above the actions while there's more below. A full-screen dialog's header takes
 * the on-scroll container color instead.
 *
 * @slot icon M3 AlertDialog's optional icon (Secondary color, 24dp expected). Its presence also centers the
 *   title, per spec.
 * @slot title Overrides the title prop with custom markup
 * @slot default Dialog body content — scrolls independently when taller than maxHeight. With `bare`, the whole
 *   dialog: it fills the box (no title, padding, close button or actions row)
 * @slot actions Row of action buttons — wraps to a new line instead of overflowing when labels are long
 * @event update:modelValue Emitted when the dialog should open/close — powers v-model
 */
import MPortal from './_MPortal.vue'
import { computed, nextTick, onUnmounted, ref, useAttrs, useId, useSlots, watch } from 'vue'
import { backdropClick } from '../composables/_backdropClick'
import { DEV, checkAccessibleName } from '../composables/_devWarn'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { containWheel, useScrollLock } from '../composables/_useScrollLock'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useModalLayer } from '../composables/_useModalLayer'
import { focusableIn, useFocusTrap } from '../composables/_useFocusTrap'
import { colorOf } from '../composables/_colorRole'

const props = withDefaults(
  defineProps<{
    /** Open/closed state (v-model) */
    modelValue: boolean
    /** Dialog title (overridable via the #title slot) */
    title?: string
    /** A Tailwind class (`max-w-sm`) or a CSS value (`420px`, `min(90vw, 40rem)`). */
    maxWidth?: string
    /**
     * Maximum height: a Tailwind class (`max-h-[60vh]`) or a CSS value (`480px`, `calc(100dvh - 4rem)`). When the
     * content is taller, the body scrolls and a divider appears above the actions.
     */
    // A Tailwind class (`max-h-[80vh]`) or a CSS value (`600px`). M3's `AlertDialogDefaults` has
    // no max-height token at all (only `DialogMaxWidth`) — the default here is a library-chosen
    // viewport-relative cap, not a spec value.
    maxHeight?: string
    /** Prevent closing by clicking the scrim, pressing Escape, or the X button */
    persistent?: boolean
    /**
     * Clicking the scrim closes the dialog (Compose's `DialogProperties.dismissOnClickOutside`). `persistent` turns
     * it off too
     */
    dismissOnScrim?: boolean
    /**
     * Escape (or a back gesture wired to the library's escape stack) closes the dialog (Compose's
     * `DialogProperties.dismissOnBackPress`). Off, the dialog still takes the key and stays. `persistent` turns it
     * off too
     */
    dismissOnEscape?: boolean
    /** Full-screen variant — slides up from the bottom, covers the entire viewport */
    fullscreen?: boolean
    /** Aria label for the close (X) button — falls back to the locale string when omitted */
    closeLabel?: string
    /**
     * Show the header close (X) button — a library addition, not part of the M3 AlertDialog spec, so it can be
     * turned off
     */
    // Whether the header shows a close ("X") icon button. M3's `AlertDialog` spec has no such
    // button — it expects only a Cancel/Confirm text button in the actions row — so this is a
    // deliberate library extension on top of the spec, kept opt-out (default `true`, matching
    // this component's existing behavior) rather than added unconditionally.
    closable?: boolean
    /**
     * Just the dialog's box (surface, shape, elevation), scrim, Escape, scroll lock and animation, with the default
     * slot filling it: no title row, padding, close button or actions. For dialogs that draw everything themselves
     * (the date and time pickers). With `fullscreen`, the slot fills the screen and draws its own top bar. `title`
     * then only names it for assistive technology
     */
    bare?: boolean
    /**
     * Keeps clear of the safe areas (notch, status and gesture bars), as Compose's `windowInsets` does, when the
     * page draws under them (viewport-fit=cover, Capacitor): a centered dialog stays out of them, a `fullscreen` one
     * pads itself by them. A `bare` full-screen one leaves them to its content (an MTopAppBar in it pads itself)
     */
    safeArea?: boolean
    /**
     * M3's optional dividers around scrolling content. `auto`: under the headline once the content has scrolled away
     * from the top, above the actions while there's more below (a full-screen dialog's header takes the on-scroll
     * container color, `surface-container`, instead). `always`: both shown (full-screen: a divider under the header,
     * the "with divider" variant). `never`: none, and a flat full-screen header
     */
    dividers?: 'auto' | 'always' | 'never'
    /** Container color, as AlertDialog's `containerColor`: an M3 role (`surface-container-highest`) or any CSS color */
    containerColor?: string
    /** Color of the #icon slot, as AlertDialog's `iconContentColor` (default `secondary`): a role or any CSS color */
    iconContentColor?: string
    /**
     * Title color, as AlertDialog's `titleContentColor` (default `on-surface`): a role or any CSS color. Also colors
     * a full-screen dialog's close icon
     */
    titleContentColor?: string
    /** Body text color, as AlertDialog's `textContentColor` (default `on-surface-variant`): a role or any CSS color */
    textContentColor?: string
  }>(),
  {
    safeArea: true,
    // AlertDialogDefaults.DialogMaxWidth = 560dp
    maxWidth: 'max-w-[560px]',
    // 90% of the window, but never into the system bars: in a phone held sideways (a 384px tall window) 90vh
    // reached under the status bar
    maxHeight: 'max-h-[min(90vh,calc(100dvh-2rem-var(--m3-safe-top)-var(--m3-safe-bottom)))]',
    persistent: false,
    dismissOnScrim: true,
    dismissOnEscape: true,
    fullscreen: false,
    closable: true,
    bare: false,
    dividers: 'auto',
  },
)

// The root is a Teleport, which can't take the consumer's class/style/attrs: they go on the dialog's surface
defineOptions({ inheritAttrs: false })

const locale = useLocale()

// maxWidth/maxHeight take either a Tailwind class or a CSS value: a bare length or a CSS function
// can't be a class, so those go to inline style instead.
const isCssValue = (v: string) => /^-?[\d.]+[a-z%]*$|^(calc|min|max|clamp|var)\(/i.test(v.trim())
const sizeClasses = computed(() => [props.maxWidth, props.maxHeight].filter((v) => !isCssValue(v)))
const sizeStyle = computed(() => ({
  ...(isCssValue(props.maxWidth) ? { maxWidth: props.maxWidth } : {}),
  ...(isCssValue(props.maxHeight) ? { maxHeight: props.maxHeight } : {}),
}))

const surfaceStyle = computed(() =>
  props.containerColor ? { ...sizeStyle.value, backgroundColor: colorOf(props.containerColor) } : sizeStyle.value)
const containerStyle = computed(() => (props.containerColor ? { backgroundColor: colorOf(props.containerColor) } : {}))
const iconStyle = computed(() => (props.iconContentColor ? { color: colorOf(props.iconContentColor) } : undefined))
const titleStyle = computed(() => (props.titleContentColor ? { color: colorOf(props.titleContentColor) } : undefined))
const textStyle = computed(() => (props.textContentColor ? { color: colorOf(props.textContentColor) } : undefined))

const emit = defineEmits<{ 'update:modelValue': [boolean] }>()

function close() {
  if (props.persistent) return
  emit('update:modelValue', false)
}
// DialogProperties: dismissOnClickOutside and dismissOnBackPress, each on its own
function onScrim() {
  if (props.dismissOnScrim) close()
}
function onEscape() {
  if (props.dismissOnEscape) close()
}


// M3's dialog anatomy lists optional dividers around scrolling content. Compose's AlertDialog.kt draws none; this
// follows Material Web's md-dialog (the M3 web implementation): one under the headline once the content has scrolled
// away from the top, one above the actions while there's more below, both positioned absolutely so showing them
// never shifts the layout. A full-screen dialog's header takes FullScreenDialog's header-on-scroll-container-color
// (surface-container) instead, as a top app bar does.
const contentEl = ref<HTMLElement>()
const contentInnerEl = ref<HTMLElement>()
const scrolledFromTop = ref(false)
const moreBelow = ref(false)
let resizeObserver: ResizeObserver | undefined

function updateDividerVisibility() {
  const el = contentEl.value
  if (!el) { scrolledFromTop.value = false; moreBelow.value = false; return }
  scrolledFromTop.value = el.scrollTop > 0
  moreBelow.value = el.scrollHeight - el.scrollTop - el.clientHeight > 1
}

const slots = useSlots()
const hasTitle = computed(() => !!(slots.title || props.title))
// No icon, title or close button: no header row at all, so the content starts at the dialog's 24dp padding
const hasHeader = computed(() => !!(slots.icon || hasTitle.value || (props.closable && !props.persistent)))
const showTopDivider = computed(() =>
  hasTitle.value && (props.dividers === 'always' || (props.dividers === 'auto' && scrolledFromTop.value)))
const showBottomDivider = computed(() =>
  !!slots.actions && (props.dividers === 'always' || (props.dividers === 'auto' && moreBelow.value)))
const fsHeaderScrolled = computed(() => props.dividers === 'auto' && scrolledFromTop.value)

useScrollLock(() => props.modelValue)
// Escape closes the dialog on top only, when several are stacked
useEscapeStack(() => props.modelValue, onEscape)
const layer = useModalLayer(() => props.modelValue)

const titleId = `m3-dialog-${useId()}`

// Focus moves into the dialog when it opens (an `autofocus` element, else the first control that isn't the close
// button, else the close button, else the surface), Tab stays inside, and closing returns focus to the opener
const surfaceEl = ref<HTMLElement>()
useFocusTrap(() => surfaceEl.value, () => props.modelValue, {
  initialFocus: () => {
    const root = surfaceEl.value
    if (!root) return null
    return root.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? focusableIn(root).find((el) => !el.closest('[data-dialog-close]'))
  },
})

watch(
  () => props.modelValue,
  async (open) => {
    // Server rendering (a dialog open on load runs this immediately): nothing to measure or observe
    if (typeof window === 'undefined') return
    if (open) {
      await nextTick()
      updateDividerVisibility()
      // Observing contentEl alone only catches viewport-driven resizes (e.g. window resize
      // changing the maxHeight cap) — its own box stays put when the *slotted* content
      // changes height, since overflow doesn't affect the scroll container's own size. The
      // inner wrapper around the slot grows/shrinks with the actual content, so that's what
      // needs observing to catch dynamic content (reactive text, async-loaded content, etc).
      resizeObserver = new ResizeObserver(updateDividerVisibility)
      if (contentEl.value) resizeObserver.observe(contentEl.value)
      if (contentInnerEl.value) resizeObserver.observe(contentInnerEl.value)
    } else {
      resizeObserver?.disconnect()
      resizeObserver = undefined
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  resizeObserver?.disconnect()
})

// Dev mode: a dialog with no name is announced as just "dialog"; checked when it opens
if (DEV) {
  const attrs = useAttrs()
  watch(() => props.modelValue, (open) => { if (open) checkAccessibleName('MDialog', hasTitle.value, attrs, 'title') }, { immediate: true })
}

// The backdrop closes on a click that started on it, not on a drag that ended there (a slider dragged out)
const backdrop = backdropClick(onScrim)
</script>

<template>
  <MPortal>
    <!-- Basic dialog -->
    <!-- appear: a dialog mounted already open (v-if + modelValue in the same tick) animates in too -->
    <Transition v-if="!fullscreen" name="m3-dialog" appear>
      <div
        v-if="modelValue"
        class="fixed inset-0 flex items-center justify-center bg-scrim/32"
        :style="{ zIndex: layer }" @wheel="containWheel"
        :class="safeArea ? 'pt-[calc(1rem+var(--m3-safe-top))] pb-[calc(1rem+var(--m3-safe-bottom))] ps-[calc(1rem+var(--m3-safe-start))] pe-[calc(1rem+var(--m3-safe-end))]' : 'p-4'"
        v-on="backdrop"
      >
        <div
          ref="surfaceEl"
          v-bind="$attrs"
          class="dialog-box m3-dialog-surface flex min-w-[280px] w-full flex-col"
          :class="sizeClasses"
          :style="surfaceStyle"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="!bare && ($slots.title || title) ? titleId : undefined"
          :aria-label="bare ? title : undefined"
        >
          <!-- Bare: the content is the whole dialog (scrolling if taller than maxHeight), clipped to the box's
               corners (rounded-[inherit]) so content reaching its edges, like a full-bleed image, keeps them -->
          <div v-if="bare" class="min-h-0 overflow-y-auto rounded-[inherit]">
            <slot />
          </div>
          <template v-else>
            <!--
              AlertDialogDefaults.dialogPadding is 24dp on all four sides of the whole content
              column, with per-element bottom paddings (IconPadding/TitlePadding/textPadding)
              providing the gaps BETWEEN elements — not a single wrapping padding, since this
              template uses separate divs per section instead of one padded Column. Each
              section's own top/bottom classes are chosen so the combined gaps still land on
              the right dp value: title-to-body is 16dp (8px here + 8px there), body-to-actions
              is 24dp (8px here + 16px there), and the outermost edges (top of title, bottom of
              whichever section is last) are the full 24dp on their own.
            -->
            <div v-if="hasHeader" class="relative px-6 pt-6 pb-2">
              <!--
                Wrapped in a plain div rather than passing `absolute end-4 top-4` straight to
                MIconButton: its root already carries its own `relative` (for the ripple span),
                and Tailwind resolves conflicting position utilities by source order in the
                compiled CSS, not by order in the class attribute — so an external `absolute`
                can silently lose to that internal `relative` instead of overriding it.
              -->
              <!-- end-3/top-3: the button's own 4px minimum-interactive margin puts its 40px container 16px in -->
              <div v-if="closable && !persistent" class="absolute end-3 top-3">
                <MIconButton icon="close" :label="closeLabel ?? locale.close" data-dialog-close @click="close" />
              </div>
              <!--
                Icon slot: M3 AlertDialog's optional `icon` param (IconColor=Secondary,
                IconSize=24dp expected from the slot content, IconPadding bottom=16dp below it),
                which per spec also centers the title ("Align the title to the center when an
                icon is present") — reserving `pe-10` on the title only when the close button is
                also showing, so a centered title doesn't collide with it.
              -->
              <div v-if="$slots.icon" class="mb-4 flex justify-center text-secondary [--m3-content-color:currentColor]" :style="iconStyle">
                <slot name="icon" />
              </div>
              <h2
                v-if="hasTitle"
                :id="titleId"
                class="text-headline-small text-on-surface [--m3-content-color:currentColor]"
                :style="titleStyle"
                :class="[
                  $slots.icon ? 'text-center' : 'text-start',
                  closable && !persistent ? ($slots.icon ? 'px-10' : 'pe-10') : '',
                ]"
              >
                <slot name="title">{{ title }}</slot>
              </h2>
              <!-- Top divider: under the headline once the content has scrolled away from the top -->
              <div
                v-if="hasTitle"
                v-show="showTopDivider"
                data-dialog-divider="top"
                class="absolute inset-x-0 bottom-0 border-t border-outline-variant"
              />
            </div>
            <div
              ref="contentEl"
              data-dialog-content
              class="overflow-y-auto px-6 text-body-medium text-on-surface-variant [--m3-content-color:currentColor]"
              :class="[hasHeader ? 'pt-2' : 'pt-6', $slots.actions ? 'pb-2' : 'pb-6']"
              :style="textStyle"
              @scroll="updateDividerVisibility"
            >
              <div ref="contentInnerEl">
                <slot />
              </div>
            </div>
            <!-- flex-wrap approximates AlertDialogFlowRow: buttons wrap to a new line instead of overflowing when labels are too long to fit on one.
                 AlertDialog provides buttonContentColor (ActionLabelTextColor, Primary) to the buttons -->
            <div v-if="$slots.actions" class="relative flex flex-wrap justify-end gap-2 px-6 pt-4 pb-6 [--m3-content-color:var(--color-primary)]">
              <!-- Bottom divider: above the actions while the content has more to scroll to -->
              <div
                v-show="showBottomDivider"
                data-dialog-divider="bottom"
                class="absolute inset-x-0 top-0 border-t border-outline-variant"
              />
              <slot name="actions" />
            </div>
          </template>
        </div>
      </div>
    </Transition>

    <!-- Fullscreen dialog -->
    <Transition v-else name="m3-dialog-fs" appear>
      <div
        v-if="modelValue"
        ref="surfaceEl"
        v-bind="$attrs"
        class="dialog-fs m3-dialog-fs-surface fixed inset-0 flex flex-col"
        :style="{ zIndex: layer, ...containerStyle }" @wheel="containWheel"
        :class="safeArea && !bare ? 'pt-(--m3-safe-top) pb-(--m3-safe-bottom) ps-(--m3-safe-start) pe-(--m3-safe-end)' : ''"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="!bare && ($slots.title || title) ? titleId : undefined"
        :aria-label="bare ? title : undefined"
      >
        <!-- Bare: the content is the whole screen, top bar included, in whatever colors it draws -->
        <div v-if="bare" class="min-h-0 flex-1 overflow-y-auto">
          <slot />
        </div>
        <!--
          FullScreenDialog tokens: 56dp header, title-large headline (regular weight) in on-surface, on-surface close
          icon, surface-container once the content scrolls under it; the "with divider" variant draws a 1dp
          surface-variant line instead.
        -->
        <div
          v-else
          data-dialog-header
          class="flex h-14 shrink-0 items-center gap-2 ps-1 pe-2 transition-[background-color] duration-200"
          :class="[fsHeaderScrolled && 'bg-surface-container', dividers === 'always' && 'border-b border-surface-variant']"
        >
          <MIconButton
            v-if="!persistent"
            icon="close"
            :label="closeLabel ?? locale.close"
            :content-color="titleContentColor ?? 'on-surface'"
            class="me-0"
            data-dialog-close
            @click="close"
          />
          <h2 :id="titleId" class="flex-1 text-title-large text-on-surface [--m3-content-color:currentColor]" :style="titleStyle">
            <slot name="title">{{ title }}</slot>
          </h2>
          <div v-if="$slots.actions" class="flex items-center gap-2">
            <slot name="actions" />
          </div>
        </div>
        <div
          v-if="!bare"
          ref="contentEl"
          data-dialog-content
          class="flex-1 overflow-y-auto px-6 py-4 text-body-medium text-on-surface-variant [--m3-content-color:currentColor]"
          :style="textStyle"
          @scroll="updateDividerVisibility"
        >
          <div ref="contentInnerEl">
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </MPortal>
</template>

<style scoped>
.m3-dialog-enter-active,
.m3-dialog-leave-active {
  transition: opacity 0.15s ease;
}
.m3-dialog-enter-from,
.m3-dialog-leave-to {
  opacity: 0;
}
.m3-dialog-enter-active .dialog-box,
.m3-dialog-leave-active .dialog-box {
  transition: transform 0.15s ease;
}
.m3-dialog-enter-from .dialog-box,
.m3-dialog-leave-to .dialog-box {
  transform: scale(0.95);
}

.m3-dialog-fs-enter-active,
.m3-dialog-fs-leave-active {
  transition: transform 0.25s cubic-bezier(0.2, 0, 0, 1), opacity 0.15s ease;
}
.m3-dialog-fs-enter-from {
  transform: translateY(100%);
  opacity: 0;
}
.m3-dialog-fs-leave-to {
  transform: translateY(100%);
  opacity: 0;
}
</style>

<style>
/* Marks the component stylesheet (`@m3ui-vue/m3ui-vue/styles`) as loaded, for the dev-mode check in createM3UI. All
   component CSS ships as one file, so this could sit in any component */
:root {
  --m3-styles: 1;
}

/* The surfaces' look, in the base layer so the consumer's classes on MDialog win (see MShape) */
@layer base {
  .m3-dialog-surface {
    background-color: var(--color-surface-container-high);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-elevation-3);
  }
  .m3-dialog-fs-surface {
    background-color: var(--color-surface);
  }
}
</style>
