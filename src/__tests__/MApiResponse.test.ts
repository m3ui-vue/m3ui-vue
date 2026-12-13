import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MApiResponse from '../components/MApiResponse.vue'
import {
  parseQuery, withQuery, syncParams, pathParamNames, syncPathParams, substituteVariables, resolveApiRequest, toCurl,
  parseSetCookie, headerPairs,
} from '../composables/apiRequest'

describe('apiRequest helpers', () => {
  it('parses and rebuilds the query string', () => {
    expect(parseQuery('https://a.test/x?q=hello world&flag#top')).toEqual({
      base: 'https://a.test/x',
      params: [{ key: 'q', value: 'hello world', enabled: true }, { key: 'flag', value: '', enabled: true }],
      hash: '#top',
    })
    expect(withQuery('https://a.test/x?old=1#top', [{ key: 'a', value: '1' }, { key: 'b', value: '2', enabled: false }, { key: 'c', value: '' }]))
      .toBe('https://a.test/x?a=1&c#top')
    // Unchecked rows survive a URL edit
    expect(syncParams('https://a.test?x=1', [{ key: 'y', value: '2', enabled: false }])).toEqual([
      { key: 'x', value: '1', enabled: true },
      { key: 'y', value: '2', enabled: false },
    ])
  })

  it('finds path variables in both styles, not in the host or {{variables}}', () => {
    expect(pathParamNames('https://api.test:8080/users/:userId/posts/{postId}?x={{v}}')).toEqual(['userId', 'postId'])
    expect(pathParamNames('{{baseUrl}}/orders/:id')).toEqual(['id'])
    expect(syncPathParams('/a/:id/:other', [{ key: 'id', value: '7' }])).toEqual([
      { key: 'id', value: '7', enabled: true },
      { key: 'other', value: '', enabled: true },
    ])
    expect(substituteVariables('{{ base }}/x/{{missing}}', { base: 'https://h.test' })).toBe('https://h.test/x/{{missing}}')
  })

  it('resolves a request: variables, path, encoded query, auth and content type', () => {
    const r = resolveApiRequest({
      method: 'post',
      url: '{{base}}/users/:id?q=a b',
      params: [{ key: 'q', value: 'a b' }, { key: 'skip', value: '1', enabled: false }],
      pathParams: [{ key: 'id', value: '4 2' }],
      headers: [{ key: 'X-Trace', value: '{{trace}}' }, { key: 'X-Off', value: '1', enabled: false }],
      body: { mode: 'json', text: '{"name":"Ada"}' },
      auth: { type: 'bearer', token: 'tok' },
    }, { base: 'https://api.test', trace: 'abc' })
    expect(r.method).toBe('POST')
    expect(r.url).toBe('https://api.test/users/4%202?q=a%20b')
    expect(r.headers).toEqual({ 'X-Trace': 'abc', Authorization: 'Bearer tok', 'Content-Type': 'application/json' })
    expect(r.body).toBe('{"name":"Ada"}')
  })

  it('basic auth, api key in the query, urlencoded bodies; GET sends no body', () => {
    const basic = resolveApiRequest({ method: 'GET', url: 'https://a.test', auth: { type: 'basic', username: 'u', password: 'p' }, body: { mode: 'text', text: 'x' } })
    expect(basic.headers.Authorization).toBe('Basic dTpw')
    expect(basic.body).toBeUndefined()
    const key = resolveApiRequest({ method: 'PUT', url: 'https://a.test/x', auth: { type: 'api-key', key: 'api_key', value: 's3', in: 'query' }, body: { mode: 'urlencoded', fields: [{ key: 'a b', value: 'c&d' }] } })
    expect(key.url).toBe('https://a.test/x?api_key=s3')
    expect(key.body).toBe('a%20b=c%26d')
    expect(key.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
  })

  it('writes a cURL command', () => {
    expect(toCurl({ method: 'POST', url: "https://a.test/it's", headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' }))
      .toBe("curl -X POST 'https://a.test/it'\\''s' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{\"a\":1}'")
  })

  it('parses Set-Cookie and header shapes', () => {
    expect(parseSetCookie('sid=abc; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax')).toEqual({
      name: 'sid', value: 'abc', path: '/', maxAge: 3600, httpOnly: true, secure: true, sameSite: 'Lax',
    })
    expect(headerPairs({ 'set-cookie': 'a=1\nb=2', 'x-a': 'y' })).toEqual([['set-cookie', 'a=1'], ['set-cookie', 'b=2'], ['x-a', 'y']])
  })
})

describe('MApiResponse', () => {
  it('shows an empty state before a response', () => {
    const w = mount(MApiResponse)
    expect(w.text()).toContain('Send a request to see the response here')
  })

  it('colors the status chip by class and shows time and size', () => {
    const ok = mount(MApiResponse, { props: { status: 201, time: 142, body: '{"id":1}', headers: { 'content-type': 'application/json' } } })
    expect(ok.find('[data-status-chip]').text()).toContain('201 Created')
    expect(ok.text()).toContain('142ms')
    expect(ok.text()).toContain('8 B')
    const tone = (status: number) => mount(MApiResponse, { props: { status, body: 'x' } }).find('[data-status-chip]').classes().join(' ')
    expect(tone(404)).toContain('warning')
    expect(tone(503)).toContain('error')
    expect(tone(200)).toContain('success')
  })

  it('pretty-prints JSON as a tree and switches to raw', async () => {
    const w = mount(MApiResponse, { props: { status: 200, body: '{"user":{"name":"Ada"}}', headers: { 'Content-Type': 'application/json' } } })
    expect(w.findComponent({ name: 'MJsonViewer' }).exists()).toBe(true)
    await w.findAll('button').find((b) => b.text().includes('Raw'))!.trigger('click')
    expect(w.find('pre').text()).toBe('{"user":{"name":"Ada"}}')
  })

  it('previews HTML in a sandboxed frame', async () => {
    const w = mount(MApiResponse, { props: { status: 200, body: '<h1>Hi</h1>', headers: { 'content-type': 'text/html' } } })
    await w.findAll('button').find((b) => b.text().includes('Preview'))!.trigger('click')
    const frame = w.find('iframe')
    expect(frame.attributes('sandbox')).toBe('')
    expect(frame.attributes('srcdoc')).toBe('<h1>Hi</h1>')
  })

  it('lists headers and cookies parsed from Set-Cookie', async () => {
    const w = mount(MApiResponse, {
      props: { status: 200, body: '', headers: [['content-type', 'text/plain'], ['set-cookie', 'sid=1; HttpOnly'], ['set-cookie', 'theme=dark; Path=/']] },
    })
    const tabs = w.findAll('[role="tab"]')
    await tabs[1]!.trigger('click')
    expect(w.emitted('update:tab')![0]).toEqual(['headers'])
    expect(w.findAll('tbody tr').length).toBe(3)
    await tabs[2]!.trigger('click')
    await nextTick()
    const rows = w.findAll('tbody tr')
    expect(rows.length).toBe(2)
    expect(rows[1]!.text()).toContain('theme')
  })

  it('shows a network error', () => {
    const w = mount(MApiResponse, { props: { status: 0, error: 'Failed to fetch' } })
    expect(w.find('[role="alert"]').text()).toContain('Failed to fetch')
  })
})
