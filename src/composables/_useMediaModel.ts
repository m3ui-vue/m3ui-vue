import { computed, watch } from 'vue'
import type { MediaPlayer } from './useMediaPlayer'

/** The v-model props MAudioPlayer and MVideoPlayer share */
export interface MediaModelProps {
  player?: MediaPlayer
  hasPrevious?: boolean
  hasNext?: boolean
  playing?: boolean
  currentTime?: number
  rate?: number
  volume?: number
  muted?: boolean
}

// The component's own emit (its events include these: previous, next, ended, error and the update:* of the v-models)
type MediaModelEmit = (event: any, ...args: any[]) => void

/**
 * Internal (not exported from index.ts): what MAudioPlayer and MVideoPlayer do the same way with their MediaPlayer
 * (their own, or the one passed as `player`): previous/next (the external player's, else the events), and the
 * v-models (`playing`, `currentTime`, `rate`, `volume`, `muted`) kept in step both ways, plus `ended` and `error`.
 */
export function useMediaModel(player: MediaPlayer, props: MediaModelProps, emit: MediaModelEmit) {
  const external = !!props.player
  const hasPrevious = computed(() => (external ? player.hasPrevious.value : props.hasPrevious))
  const hasNext = computed(() => (external ? player.hasNext.value : props.hasNext))
  function previous() {
    if (external) player.previous()
    else emit('previous')
  }
  function next() {
    if (external) player.next()
    else emit('next')
  }

  // ── v-model ─────────────────────────────────────────────────────────────────────────────────────────────
  watch(() => props.playing, (v) => { if (v !== undefined) player.playing.value = v })
  watch(() => props.currentTime, (v) => { if (v !== undefined && Math.abs(v - player.currentTime.value) > 0.5) player.seek(v) }, { immediate: true })
  watch(() => props.rate, (v) => { if (v !== undefined) player.rate.value = v }, { immediate: true })
  watch(() => props.volume, (v) => { if (v !== undefined) player.volume.value = v }, { immediate: true })
  watch(() => props.muted, (v) => { if (v !== undefined) player.muted.value = v }, { immediate: true })
  watch(player.playing, (v) => emit('update:playing', v))
  watch(player.currentTime, (v) => emit('update:currentTime', v))
  watch(player.rate, (v) => emit('update:rate', v))
  watch(player.volume, (v) => emit('update:volume', v))
  watch(player.muted, (v) => emit('update:muted', v))
  watch(player.ended, (v) => { if (v) emit('ended') })
  watch(player.error, (e) => { if (e) emit('error', e) })

  return { external, hasPrevious, hasNext, previous, next }
}
