import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MNetworkWaterfall from '../components/MNetworkWaterfall.vue'
import type { NetworkEntry } from '../components/MNetworkWaterfall.vue'
import { fromHar, resourceTypeOf } from '../composables/networkHar'

const entries: NetworkEntry[] = [
  { id: 1, url: 'https://shop.test/', method: 'GET', status: 200, type: 'document', size: 14_200, start: 0, timings: { blocked: 2, dns: 18, connect: 40, ssl: 22, send: 1, wait: 120, receive: 19 } },
  { id: 2, url: 'https://shop.test/app.js', status: 200, type: 'script', size: 182_000, start: 210, duration: 160 },
  { id: 3, url: 'https://api.shop.test/cart?id=7', status: 404, type: 'fetch', size: 320, start: 420, duration: 80 },
  { id: 4, url: 'https://shop.test/hero.webp', status: 200, type: 'image', size: 96_000, start: 300, duration: 240 },
]

afterEach(() => { document.body.innerHTML = '' })
const names = (w: ReturnType<typeof mount>) => w.findAll('[role="row"][data-entry]').map((r) => r.attributes('data-entry'))

describe('networkHar', () => {
  it('maps MIME types and converts HAR entries', () => {
    expect(resourceTypeOf('application/json')).toBe('fetch')
    expect(resourceTypeOf('image/png')).toBe('image')
    expect(resourceTypeOf('text/html; charset=utf-8')).toBe('document')
    const out = fromHar({
      log: {
        entries: [
          { startedDateTime: '2026-01-01T00:00:00.000Z', time: 50, request: { method: 'GET', url: 'https://a.test/' }, response: { status: 200, content: { mimeType: 'text/html', size: 900 }, _transferSize: 400 }, timings: { dns: 5, connect: -1, wait: 30, receive: 15 } },
          { startedDateTime: '2026-01-01T00:00:00.120Z', time: 20, request: { method: 'POST', url: 'https://a.test/api' }, response: { status: 201 }, _resourceType: 'xhr' },
        ],
      },
    })
    expect(out[0]).toMatchObject({ start: 0, type: 'document', size: 400, timings: { dns: 5, wait: 30, receive: 15 } })
    expect(out[0]!.timings!.connect).toBeUndefined()
    expect(out[1]).toMatchObject({ start: 120, type: 'xhr', method: 'POST' })
  })
})

describe('MNetworkWaterfall', () => {
  it('lists requests by start, with name, status, size and time', () => {
    const w = mount(MNetworkWaterfall, { props: { entries } })
    expect(names(w)).toEqual(['1', '2', '4', '3'])
    const row = w.find('[data-entry="3"]')
    expect(row.text()).toContain('cart?id=7')
    expect(row.text()).toContain('404')
    expect(row.text()).toContain('320 B')
    expect(row.text()).toContain('80ms')
    expect(w.find('[data-entry="1"]').text()).toContain('200ms')
    expect(w.text()).toContain('4 requests')
  })

  it('splits a bar into its phases, connect without the TLS part', () => {
    const w = mount(MNetworkWaterfall, { props: { entries } })
    const segs = w.find('[data-entry="1"] [role="cell"]:last-child').findAll('span > span')
    const grows = segs.map((s) => (s.element as HTMLElement).style.flexGrow)
    expect(grows).toEqual(['2', '18', '18', '22', '1', '120', '19'])
  })

  it('sorts by a column and toggles the direction', async () => {
    const w = mount(MNetworkWaterfall, { props: { entries } })
    const sizeHeader = w.findAll('[role="columnheader"] button').find((b) => b.text().includes('Size'))!
    await sizeHeader.trigger('click')
    expect(names(w)).toEqual(['3', '1', '4', '2'])
    expect(w.emitted('update:sort')![0]).toEqual([{ key: 'size', dir: 'asc' }])
    await sizeHeader.trigger('click')
    expect(names(w)).toEqual(['2', '4', '1', '3'])
    expect(sizeHeader.element.parentElement!.getAttribute('aria-sort')).toBe('descending')
  })

  it('filters by type and URL', async () => {
    const w = mount(MNetworkWaterfall, { props: { entries } })
    await w.findAll('button').find((b) => b.text().includes('Fetch/XHR'))!.trigger('click')
    expect(names(w)).toEqual(['3'])
    expect(w.text()).toContain('1 / 4 requests')
    await w.findAll('button').find((b) => b.text().includes('All'))!.trigger('click')
    await w.find('input').setValue('hero')
    expect(names(w)).toEqual(['4'])
  })

  it('renders only the rows in view', async () => {
    const many: NetworkEntry[] = Array.from({ length: 2000 }, (_, i) => ({ id: i, url: `https://cdn.test/a${i}.js`, start: i, duration: 10, status: 200 }))
    const w = mount(MNetworkWaterfall, { props: { entries: many, rowHeight: 32 } })
    await nextTick()
    const rendered = names(w).length
    expect(rendered).toBeGreaterThan(10)
    expect(rendered).toBeLessThan(60)
  })

  it('selects a row, moves with the keys and shows the timing card on focus', async () => {
    const w = mount(MNetworkWaterfall, { props: { entries }, attachTo: document.body })
    await w.find('[data-entry="2"]').trigger('click')
    expect(w.emitted('update:selected')![0]).toEqual([2])
    const first = w.find('[data-entry="1"]')
    ;(first.element as HTMLElement).focus()
    await first.trigger('focus')
    await nextTick()
    const card = document.querySelector('[role="tooltip"]')!
    expect(card.textContent).toContain('DNS lookup')
    expect(card.textContent).toContain('Waiting for server response')
    await first.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.activeElement).toBe(w.find('[data-entry="2"]').element)
  })

  it('draws markers across the waterfall and lists them in the footer', () => {
    const w = mount(MNetworkWaterfall, { props: { entries, markers: [{ time: 380, label: 'DOMContentLoaded' }, { time: 640, label: 'Load' }] } })
    expect(w.text()).toContain('DOMContentLoaded: 380ms')
    const lines = w.find('[data-entry="1"] [role="cell"]:last-child').findAll('span.w-px')
    expect(lines.length).toBe(2)
    expect((lines[1]!.element as HTMLElement).style.background).toContain('--color-error')
  })
})
