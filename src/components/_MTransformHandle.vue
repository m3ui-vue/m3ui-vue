<script setup lang="ts">
/**
 * Internal: one grab handle of MTransformBox and MImageAnnotator, centered on the point its parent places it at
 * (`left` / `top`). It only draws itself and its hit area; listeners, role and names come from outside.
 */
withDefaults(defineProps<{
  /** `corner` a dot, `across` / `down` the pill of a horizontal / vertical side, `add` a small dot that adds a vertex, `turn` the rotation knob */
  kind?: 'corner' | 'across' | 'down' | 'add' | 'turn'
  cursor?: string
  /** Being dragged */
  active?: boolean
  /** How much the parent is scaled, undone here so the handle keeps its size on screen */
  scale?: number
  /** Px on screen the hit area can take without covering its neighbors */
  room?: number
  color?: string
}>(), { kind: 'corner', cursor: undefined, active: false, scale: 1, room: 48, color: undefined })
</script>

<template>
  <div
    class="m3-transform-handle group"
    :data-kind="kind"
    :data-active="active ? '' : undefined"
    :style="{
      cursor,
      '--m3-th-room': `${room}px`,
      '--m3-th-color': color,
      transform: scale === 1 ? 'translate(-50%, -50%)' : `translate(-50%, -50%) scale(${1 / scale})`,
    }"
    @contextmenu.prevent
  >
    <span class="m3-transform-handle-state group-focus-visible:opacity-10" aria-hidden="true" />
    <span
      class="m3-transform-handle-mark group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary group-focus-visible:outline-solid"
      data-m3-inset-ring="group"
      aria-hidden="true"
    />
  </div>
</template>

<style>
@layer base {
  .m3-transform-handle {
    --m3-th-size: clamp(16px, var(--m3-th-room), 24px);
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--m3-th-size);
    height: var(--m3-th-size);
    pointer-events: auto;
    touch-action: none;
    user-select: none;
    outline: none;
  }
  @media (pointer: coarse) {
    .m3-transform-handle {
      --m3-th-size: clamp(20px, var(--m3-th-room), 48px);
    }
  }
  .m3-transform-handle-mark {
    box-sizing: border-box;
    flex: none;
    width: 12px;
    height: 12px;
    border: 2px solid var(--m3-th-color, var(--color-primary));
    border-radius: 9999px;
    background: var(--color-surface);
    transition: background-color 150ms;
  }
  .m3-transform-handle[data-kind='across'] > .m3-transform-handle-mark {
    width: 20px;
    height: 8px;
  }
  .m3-transform-handle[data-kind='down'] > .m3-transform-handle-mark {
    width: 8px;
    height: 20px;
  }
  .m3-transform-handle[data-kind='add'] > .m3-transform-handle-mark {
    width: 8px;
    height: 8px;
    border-width: 1px;
    opacity: 0.8;
  }
  .m3-transform-handle[data-active] > .m3-transform-handle-mark {
    background: var(--m3-th-color, var(--color-primary));
  }
  /* A halo stronger than the usual 8 / 10% state layers: it sits on any content, not on a surface */
  .m3-transform-handle-state {
    position: absolute;
    width: 24px;
    height: 24px;
    border-radius: 9999px;
    background: var(--m3-th-color, var(--color-primary));
    opacity: 0;
    transition: opacity 150ms;
  }
  @media (hover: hover) {
    .m3-transform-handle:hover > .m3-transform-handle-state {
      opacity: 0.16;
    }
  }
  .m3-transform-handle[data-active] > .m3-transform-handle-state {
    opacity: 0.2;
  }
}
</style>
