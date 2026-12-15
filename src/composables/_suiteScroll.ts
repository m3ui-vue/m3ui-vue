import type { InjectionKey, Ref } from 'vue'

/*
 * Internal (not exported from index.ts): MNavigationSuite's scrolling content, provided to what's inside it. An
 * MTopAppBar with a scroll behavior and no `scrollTarget` follows it (the window never scrolls inside a suite), also
 * from the suite's `#top-bar` or teleported there (a Teleport keeps its provides).
 */
export const SUITE_SCROLL_KEY: InjectionKey<Ref<HTMLElement | null>> = Symbol('m3-suite-scroll')
