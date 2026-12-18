// @m3ui-vue/m3ui-vue/testing — helpers for testing apps built on the library (needs @vue/test-utils, an optional
// peer dependency). Kept out of the main entry so the app bundle never pulls in test-utils.
export { mountM3, resetM3, finishAnimations, nextFrame, runFrames, mockRect, mockStack, mockViewport, drag, tap, longPress, swipe, press } from './composables/testing'
export type { M3MountOptions, MockBox, PointerKind, Point, GestureOptions, DragOptions, DragResult, SwipeDirection } from './composables/testing'
