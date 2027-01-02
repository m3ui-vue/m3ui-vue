import { computed, onBeforeUpdate, shallowRef, type ComputedRef } from 'vue'

/**
 * `computed()` for a value read from the component's slots (internal). Calling a slot only tracks the refs its
 * content reads; what comes from the arguments of a parent's slot (`<RouterView v-slot="{ route }">`, a table row)
 * isn't a ref, so a plain computed keeps the old content. Vue does re-render this component when such a slot changes:
 * that's when this one is computed again.
 */
export function slotComputed<T>(getter: () => T): ComputedRef<T> {
  const renders = shallowRef(0)
  onBeforeUpdate(() => { renders.value++ })
  return computed(() => {
    void renders.value
    return getter()
  })
}
