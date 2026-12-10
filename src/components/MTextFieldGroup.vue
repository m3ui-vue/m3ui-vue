<script setup lang="ts">
/**
 * Stacks text fields into one connected block, as Compose's ExpressiveConnectedTextFieldsSample draws them (not an M3
 * component of its own: there each field's shape is set by hand). Fields sit 2dp apart; the block's outer corners are
 * 12dp (`roundedShape`) and the corners where two fields meet 4dp. A field showing a message below it (an error, a
 * hint) breaks the block there: its bottom and the next field's top go back to 12dp, as the sample's error state does.
 * Meant for `tonal` fields, like the sample.
 *
 * @slot default The fields (MTextField)
 */
import { provide } from 'vue'

provide('m-text-field-group', true)
</script>

<template>
  <div class="flex flex-col gap-0.5" role="group">
    <slot />
  </div>
</template>
