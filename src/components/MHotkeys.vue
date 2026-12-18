<script setup lang="ts">
/**
 * Registers global keyboard shortcuts for as long as it's mounted, with an optional on-screen overlay listing
 * them grouped by category. A binding is a combination (`mod+k`, `shift+/`) or a sequence of them separated by spaces
 * (`g n`: g, then n within a second, as on GitHub or Gmail).
 */
import { useHotkeys, type HotkeyOptions } from '../composables/useHotkeys'
import { keyLabel as formatKey, parseSteps } from '../composables/_hotkeys'

export interface HotkeyBinding {
  /** A combination (`mod+k`) or a sequence separated by spaces (`g n`, `mod+k mod+s`) */
  keys: string
  label: string
  handler: () => void
  group?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    /** Array of key combos to register globally; see `HotkeyBinding` */
    bindings: HotkeyBinding[]
    /**
     * Render a visible list of the registered shortcuts (otherwise the component is invisible and only listens)
     */
    showOverlay?: boolean
  }>(),
  { showOverlay: false },
)

// The same engine as useHotkeys (sequences, fields, the newest registration first), so these also show up in
// useHotkeyRegistry(). `global`: MHotkeys always listened on the whole document, modal surfaces or not
useHotkeys(() => Object.fromEntries(props.bindings.map((b): [string, HotkeyOptions] => [b.keys, {
  run: () => b.handler(),
  description: b.label,
  group: b.group,
  disabled: b.disabled,
}])), { global: true })

const grouped = () => {
  const map = new Map<string, HotkeyBinding[]>()
  for (const b of props.bindings) {
    const g = b.group ?? ''
    if (!map.has(g)) map.set(g, [])
    map.get(g)!.push(b)
  }
  return map
}
</script>

<template>
  <div v-if="showOverlay" class="flex flex-col gap-4">
    <template v-for="[group, bindings] in grouped()" :key="group">
      <div>
        <p v-if="group" class="mb-2 text-label-small font-medium tracking-wide text-on-surface-variant uppercase">
          {{ group }}
        </p>
        <div class="flex flex-col gap-1">
          <div
            v-for="b in bindings"
            :key="b.keys"
            class="flex items-center justify-between rounded-lg px-3 py-2 transition-colors hover:bg-on-surface/8"
            :class="b.disabled && 'opacity-38'"
          >
            <span class="text-body-medium text-on-surface">{{ b.label }}</span>
            <div class="flex items-center gap-2">
              <span v-for="(step, si) in parseSteps(b.keys)" :key="si" class="flex items-center gap-0.5">
                <kbd
                  v-for="(k, ki) in step.split('+')"
                  :key="ki"
                  class="inline-flex min-w-[24px] items-center justify-center rounded bg-surface-container px-1.5 py-0.5 text-center text-label-small font-medium text-on-surface-variant"
                >
                  {{ formatKey(k.trim()) }}
                </kbd>
              </span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
