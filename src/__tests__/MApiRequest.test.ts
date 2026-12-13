import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, ref, h, defineComponent } from 'vue'
import MApiRequest from '../components/MApiRequest.vue'
import type { ApiRequest, ResolvedApiRequest } from '../composables/apiRequest'

afterEach(() => { document.body.innerHTML = '' })

// A v-model host, so every emitted change feeds back in as it would in an app
function host(initial: ApiRequest, extra: Record<string, unknown> = {}) {
  const model = ref<ApiRequest>(initial)
  const Host = defineComponent({
    setup: () => () => h(MApiRequest, { modelValue: model.value, 'onUpdate:modelValue': (v: ApiRequest) => { model.value = v }, ...extra }),
  })
  const w = mount(Host, { attachTo: document.body })
  return { w, model, req: () => w.findComponent(MApiRequest) }
}

describe('MApiRequest', () => {
  it('derives query params from the URL and rewrites the URL when a param changes', async () => {
    const { w, model } = host({ method: 'GET', url: 'https://api.test/users?page=2&limit=20' })
    const keys = w.findAll('[data-kv-row] input:not([type="checkbox"])').map((i) => (i.element as HTMLInputElement).value)
    expect(keys.slice(0, 4)).toEqual(['page', '2', 'limit', '20'])
    // Edit the value of `page`
    await w.findAll('[data-kv-row="0"] input:not([type="checkbox"])')[1]!.setValue('3')
    expect(model.value.url).toBe('https://api.test/users?page=3&limit=20')
    // Uncheck `limit`: it leaves the URL but stays in the table
    await w.find('[data-kv-row="1"] input[type="checkbox"]').setValue(false)
    expect(model.value.url).toBe('https://api.test/users?page=3')
    expect(model.value.params!.map((p) => p.key)).toEqual(['page', 'limit'])
    // Typing in the empty last row adds a param
    const ghost = w.find('[data-kv-row="new"] input:not([type="checkbox"])')
    await ghost.setValue('sort')
    expect(model.value.url).toBe('https://api.test/users?page=3&sort')
    // The input typed in stays the same element (keeps focus) as its row becomes real
    expect(w.find('[data-kv-row="2"] input:not([type="checkbox"])').element).toBe(ghost.element)
    expect(w.find('[data-kv-row="new"]').exists()).toBe(true)
  })

  it('edits the URL into params and path variables', async () => {
    const { w, model } = host({ method: 'GET', url: '' })
    await w.find('[data-url]').setValue('https://api.test/orders/:orderId?expand=items')
    expect(model.value.params).toEqual([{ key: 'expand', value: 'items', enabled: true }])
    expect(model.value.pathParams).toEqual([{ key: 'orderId', value: '', enabled: true }])
    expect(w.text()).toContain('Path variables')
    expect(w.text()).toContain(':orderId')
  })

  it('picks a method from the colored menu', async () => {
    const { w, model } = host({ method: 'GET', url: 'https://api.test' })
    expect(w.find('[data-method]').classes()).toContain('text-success')
    await w.find('[data-method]').trigger('click')
    await nextTick()
    const del = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.includes('DELETE')) as HTMLElement
    del.click()
    await nextTick()
    expect(model.value.method).toBe('DELETE')
    expect(w.find('[data-method]').classes()).toContain('text-error')
  })

  it('emits the resolved request on Send and Ctrl+Enter', async () => {
    const { req } = host({
      method: 'POST',
      url: '{{base}}/users/:id',
      pathParams: [{ key: 'id', value: '42' }],
      headers: [{ key: 'X-Team', value: 'core' }],
      auth: { type: 'bearer', token: '{{token}}' },
      body: { mode: 'json', text: '{"name":"Ada"}' },
    }, { variables: { base: 'https://api.test', token: 'secret' } })
    await req().find('[data-send]').trigger('click')
    const r = req().emitted('send')![0]![0] as ResolvedApiRequest
    expect(r).toMatchObject({
      method: 'POST',
      url: 'https://api.test/users/42',
      headers: { 'X-Team': 'core', Authorization: 'Bearer secret', 'Content-Type': 'application/json' },
      body: '{"name":"Ada"}',
    })
    await req().trigger('keydown', { key: 'Enter', ctrlKey: true })
    expect(req().emitted('send')).toHaveLength(2)
  })

  it('runs the send function, showing progress, and emits its result', async () => {
    let resolve!: (v: unknown) => void
    const send = () => new Promise((r) => { resolve = r })
    const { req } = host({ method: 'GET', url: 'https://api.test' }, { send })
    await req().find('[data-send]').trigger('click')
    expect(req().find('[data-send]').attributes('aria-busy') ?? req().find('[data-send]').attributes('disabled')).toBeDefined()
    resolve({ status: 200 })
    await new Promise((r) => setTimeout(r))
    expect(req().emitted('response')![0]).toEqual([{ status: 200 }])
  })

  it('validates and formats a JSON body', async () => {
    const { w, model } = host({ method: 'POST', url: 'https://api.test', body: { mode: 'json', text: '{"a": 1' } }, { tab: 'body' })
    expect(w.find('[role="alert"]').text()).toContain('Invalid JSON')
    await w.find('textarea').setValue('{"a":1,"n":{{n}}}')
    expect(w.find('[role="alert"]').exists()).toBe(false)
    await w.find('textarea').setValue('{"a":1}')
    await w.findAll('button').find((b) => b.text().includes('Format'))!.trigger('click')
    expect(model.value.body!.text).toBe('{\n  "a": 1\n}')
  })

  it('sets up auth from the Authorization tab', async () => {
    const { w, model, req } = host({ method: 'GET', url: 'https://api.test' }, { tab: 'auth' })
    await w.findAll('button').find((b) => b.text().includes('API key'))!.trigger('click')
    expect(model.value.auth!.type).toBe('api-key')
    const inputs = w.findAll('input:not([type="checkbox"]):not([data-url])')
    await inputs[0]!.setValue('X-API-Key')
    await inputs[1]!.setValue('abc')
    expect((req().vm as any).resolved.headers['X-API-Key']).toBe('abc')
  })
})
