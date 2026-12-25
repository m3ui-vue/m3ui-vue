import type { Directive } from 'vue'

function apply(el: HTMLElement, name: string | null | undefined) {
  if (name) el.dataset.tour = name
  else delete el.dataset.tour
}

/**
 * Names an element for tours, so steps point at it by name (`target: '@new-order'`) instead of with a CSS selector
 * that a redesign breaks: `<MButton v-tour-step="'new-order'">`. The same as writing `data-tour="new-order"`.
 * Several elements can share a name (the same action in a rail and in a bottom bar): the tour takes the one on screen.
 * Vue only runs directives on components with a single root node: on one with more (MFab, MMenu, MRating, MSearchBar…)
 * write `data-tour="name"`, which every component takes.
 * Registered globally as `v-tour-step` by `createM3UI()`; import `vTourStep` to use it without the plugin.
 */
export const vTourStep: Directive<HTMLElement, string | null | undefined> = {
  getSSRProps: (binding) => (binding.value ? { 'data-tour': binding.value } : {}),
  mounted: (el, binding) => apply(el, binding.value),
  updated: (el, binding) => { if (binding.value !== binding.oldValue) apply(el, binding.value) },
  beforeUnmount: (el) => apply(el, null),
}
