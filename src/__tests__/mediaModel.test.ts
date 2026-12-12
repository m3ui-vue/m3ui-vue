import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MAudioPlayer from '../components/MAudioPlayer.vue'
import MVideoPlayer from '../components/MVideoPlayer.vue'
import { useMediaPlayer } from '../composables/useMediaPlayer'

// The v-models and previous/next MAudioPlayer and MVideoPlayer share (_useMediaModel)
describe.each([
  ['MAudioPlayer', MAudioPlayer, {}],
  ['MVideoPlayer', MVideoPlayer, { src: '' }],
] as const)('%s', (_, Comp, base) => {
  it('pushes rate, volume and muted into an external player and reports its changes back', async () => {
    let prev = 0
    const player = useMediaPlayer({ duration: 90, onPrevious: () => prev++, hasPrevious: () => true })
    const w = mount(Comp as any, { props: { ...base, player, rate: 1.5, volume: 0.4 } })
    await nextTick()
    expect(player.rate.value).toBe(1.5)
    expect(player.volume.value).toBe(0.4)
    await w.setProps({ muted: true })
    expect(player.muted.value).toBe(true)
    player.rate.value = 2
    await nextTick()
    expect(w.emitted('update:rate')?.at(-1)).toEqual([2])
    // previous goes to the external player, not to the event
    const btn = w.find('[aria-label="Previous"]')
    expect(btn.exists()).toBe(true)
    await btn.trigger('click')
    expect(prev).toBe(1)
    expect(w.emitted('previous')).toBeUndefined()
  })
})
