<script setup lang="ts">
// Internal: the library's own chess piece drawings (simple geometric shapes, 45×45), filled per side.
import type { ChessColor, ChessPieceType } from '../composables/chess'

defineProps<{ type: ChessPieceType; color: ChessColor }>()
</script>

<template>
  <svg
    viewBox="0 0 45 45"
    class="block size-full"
    :class="color === 'w' ? 'm3-chess-piece-w' : 'm3-chess-piece-b'"
    aria-hidden="true"
    data-chess-piece-svg
  >
    <g stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" class="m3-chess-piece-body">
      <rect x="10" y="35" width="25" height="5" rx="2" />
      <template v-if="type === 'p'">
        <path d="M15.5 35 C15.5 28.5 18.5 24.5 22.5 22.5 C26.5 24.5 29.5 28.5 29.5 35 Z" />
        <circle cx="22.5" cy="15" r="6" />
      </template>
      <template v-else-if="type === 'r'">
        <path d="M14.5 35 L15.5 17 H29.5 L30.5 35 Z" />
        <path d="M12 8.5 H17 V11.5 H20 V8.5 H25 V11.5 H28 V8.5 H33 V17 H12 Z" />
      </template>
      <template v-else-if="type === 'b'">
        <path d="M16 35 L18 26 H27 L29 35 Z" />
        <path d="M22.5 8.5 C29 13.5 31.5 20 28 26 H17 C13.5 20 16 13.5 22.5 8.5 Z" />
        <circle cx="22.5" cy="6.5" r="2.4" />
        <path d="M21.5 14.5 L26.5 19.5" class="m3-chess-piece-detail" fill="none" />
      </template>
      <template v-else-if="type === 'n'">
        <path d="M14 35 L16.5 27 C12 24.5 11.5 18.5 15.5 14.5 L20.5 7.5 L23 11 C29 11 33.5 16.5 32.5 24.5 L31 35 Z" />
        <circle cx="19.5" cy="16.5" r="1.4" class="m3-chess-piece-eye" />
        <path d="M14 21.5 L18 20.5" class="m3-chess-piece-detail" fill="none" />
      </template>
      <template v-else-if="type === 'q'">
        <path d="M11.5 34 L9 15 L16.5 24.5 L22.5 10.5 L28.5 24.5 L36 15 L33.5 34 Z" />
        <circle cx="9" cy="13" r="2.4" />
        <circle cx="22.5" cy="8.5" r="2.4" />
        <circle cx="36" cy="13" r="2.4" />
        <path d="M13 29.5 H32" class="m3-chess-piece-detail" fill="none" />
      </template>
      <template v-else>
        <path d="M12 34 C9.5 25 14 18.5 22.5 18.5 C31 18.5 35.5 25 33 34 Z" />
        <path d="M21 4.5 H24 V8 H27.5 V11 H24 V18.5 H21 V11 H17.5 V8 H21 Z" />
        <path d="M14 29.5 H31" class="m3-chess-piece-detail" fill="none" />
      </template>
    </g>
  </svg>
</template>

<style>
@layer base {
  .m3-chess-piece-w .m3-chess-piece-body { fill: #faf8f5; stroke: #29262d; }
  .m3-chess-piece-w .m3-chess-piece-detail { stroke: #29262d; }
  .m3-chess-piece-w .m3-chess-piece-eye { fill: #29262d; stroke: none; }
  .m3-chess-piece-b .m3-chess-piece-body { fill: #2b2830; stroke: #111013; }
  .m3-chess-piece-b .m3-chess-piece-detail { stroke: #d9d5de; }
  .m3-chess-piece-b .m3-chess-piece-eye { fill: #d9d5de; stroke: none; }
  [data-chess-piece-svg] { filter: drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.35)); }
}
</style>
