/**
 * The request model behind MApiRequest and MApiResponse, as plain functions (testable, usable on their own):
 * query string ⇄ params table, path variables (`:id` or `{id}`), `{{variables}}`, auth, the request it all resolves
 * to (ready for `fetch`), a cURL command for it, and Set-Cookie parsing.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

/** A row of a params / headers / form table */
export interface ApiKeyValue {
  key: string
  value: string
  /** Unchecked rows are kept but not sent (default true) */
  enabled?: boolean
  description?: string
}

export type ApiBodyMode = 'none' | 'json' | 'text' | 'urlencoded' | 'form-data'

export interface ApiBody {
  mode: ApiBodyMode
  /** The JSON or text body */
  text?: string
  /** The form fields (`urlencoded`, `form-data`) */
  fields?: ApiKeyValue[]
}

export interface ApiAuth {
  type: 'none' | 'bearer' | 'basic' | 'api-key'
  token?: string
  username?: string
  password?: string
  /** API key: the header or query parameter name */
  key?: string
  value?: string
  /** API key: sent as a header (default) or in the query string */
  in?: 'header' | 'query'
}

export interface ApiRequest {
  method: HttpMethod | (string & {})
  /** The URL as typed, query string included */
  url: string
  /** Query parameters, also the ones unchecked (the checked ones mirror the URL's query string) */
  params?: ApiKeyValue[]
  /** Values of the URL's path variables (`:id`, `{id}`) */
  pathParams?: ApiKeyValue[]
  headers?: ApiKeyValue[]
  body?: ApiBody
  auth?: ApiAuth
}

/** What a request resolves to: hand it to `fetch(r.url, r)` */
export interface ResolvedApiRequest {
  method: string
  url: string
  headers: Record<string, string>
  body?: string | FormData
  /** The form fields of a `form-data` body, as pairs (FormData isn't inspectable everywhere) */
  formFields?: [string, string][]
}

export interface ApiCookie {
  name: string
  value: string
  domain?: string
  path?: string
  expires?: string
  maxAge?: number
  httpOnly?: boolean
  secure?: boolean
  sameSite?: string
}

const on = (r: ApiKeyValue) => r.enabled !== false && r.key.trim() !== ''

/** `https://a.test/x?q=1&b#top` → base `https://a.test/x`, params `[q=1, b=]`, hash `#top` (values as typed) */
export function parseQuery(url: string): { base: string; params: ApiKeyValue[]; hash: string } {
  const hashAt = url.indexOf('#')
  const hash = hashAt >= 0 ? url.slice(hashAt) : ''
  const rest = hashAt >= 0 ? url.slice(0, hashAt) : url
  const q = rest.indexOf('?')
  if (q < 0) return { base: rest, params: [], hash }
  const params = rest
    .slice(q + 1)
    .split('&')
    .filter((p) => p !== '')
    .map((p) => {
      const eq = p.indexOf('=')
      return eq < 0 ? { key: p, value: '', enabled: true } : { key: p.slice(0, eq), value: p.slice(eq + 1), enabled: true }
    })
  return { base: rest.slice(0, q), params, hash }
}

/** The URL with its query string rebuilt from the checked rows (values kept as typed) */
export function withQuery(url: string, params: ApiKeyValue[]): string {
  const { base, hash } = parseQuery(url)
  const q = params.filter(on).map((p) => (p.value === '' ? p.key : `${p.key}=${p.value}`))
  return base + (q.length ? `?${q.join('&')}` : '') + hash
}

/** The params table after the URL was edited: its query as checked rows, then the unchecked rows kept */
export function syncParams(url: string, previous: ApiKeyValue[] = []): ApiKeyValue[] {
  const parsed = parseQuery(url).params
  // Keep descriptions of rows that are still there
  for (const p of parsed) {
    const old = previous.find((o) => on(o) && o.key === p.key)
    if (old?.description) p.description = old.description
  }
  return [...parsed, ...previous.filter((p) => p.enabled === false)]
}

/** Names of the path variables in a URL: `/users/:id` and `/users/{id}` both give `id` (not `{{var}}`) */
export function pathParamNames(url: string): string[] {
  const path = parseQuery(url).base.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '')
  const out: string[] = []
  for (const m of path.matchAll(/(?:^|\/):([A-Za-z_][\w-]*)|(?<!\{)\{([A-Za-z_][\w-]*)\}(?!\})/g)) {
    const n = m[1] ?? m[2]!
    if (!out.includes(n)) out.push(n)
  }
  return out
}

/** The path variables table for a URL: one row per variable, keeping values already typed */
export function syncPathParams(url: string, previous: ApiKeyValue[] = []): ApiKeyValue[] {
  return pathParamNames(url).map((key) => ({ key, value: previous.find((p) => p.key === key)?.value ?? '', enabled: true }))
}

/** Replaces `{{name}}` with `vars.name` (unknown names are left as they are) */
export function substituteVariables(text: string, vars: Record<string, string> = {}): string {
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (all, name: string) => (name in vars ? vars[name]! : all))
}

function safeDecode(s: string) {
  try { return decodeURIComponent(s.replace(/\+/g, ' ')) } catch { return s }
}
const enc = (s: string) => encodeURIComponent(safeDecode(s))

function base64(s: string): string {
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(s)))
  return (globalThis as any).Buffer.from(s, 'utf8').toString('base64')
}

/** The request as it goes on the wire: variables filled in, path and query encoded, auth and Content-Type added */
export function resolveApiRequest(req: ApiRequest, variables: Record<string, string> = {}): ResolvedApiRequest {
  const v = (s: string) => substituteVariables(s, variables)
  const url = v(req.url.trim())
  const { base, params: urlParams, hash } = parseQuery(url)
  let path = base
  for (const p of req.pathParams ?? []) {
    if (!p.key) continue
    const value = encodeURIComponent(v(p.value))
    path = path.replace(new RegExp(`(^|/):${p.key}(?=/|$)`, 'g'), `$1${value}`).replace(new RegExp(`\\{${p.key}\\}`, 'g'), value)
  }
  const params = (req.params ? req.params.filter(on) : urlParams).map((p) => [v(p.key), v(p.value)] as [string, string])
  const headers: Record<string, string> = {}
  for (const h of req.headers ?? []) if (on(h)) headers[v(h.key).trim()] = v(h.value)
  const has = (name: string) => Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase())

  const auth = req.auth
  if (auth?.type === 'bearer' && auth.token && !has('authorization')) headers.Authorization = `Bearer ${v(auth.token)}`
  if (auth?.type === 'basic' && (auth.username || auth.password) && !has('authorization')) {
    headers.Authorization = `Basic ${base64(`${v(auth.username ?? '')}:${v(auth.password ?? '')}`)}`
  }
  if (auth?.type === 'api-key' && auth.key) {
    if (auth.in === 'query') params.push([v(auth.key), v(auth.value ?? '')])
    else if (!has(auth.key)) headers[v(auth.key)] = v(auth.value ?? '')
  }

  const out: ResolvedApiRequest = { method: (req.method || 'GET').toUpperCase(), url: '', headers }
  const body = req.body
  const bodyless = out.method === 'GET' || out.method === 'HEAD'
  if (body && body.mode !== 'none' && !bodyless) {
    if (body.mode === 'json' || body.mode === 'text') {
      out.body = v(body.text ?? '')
      if (!has('content-type')) headers['Content-Type'] = body.mode === 'json' ? 'application/json' : 'text/plain'
    } else if (body.mode === 'urlencoded') {
      out.body = (body.fields ?? []).filter(on).map((f) => `${enc(v(f.key))}=${enc(v(f.value))}`).join('&')
      if (!has('content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded'
    } else if (body.mode === 'form-data') {
      out.formFields = (body.fields ?? []).filter(on).map((f) => [v(f.key), v(f.value)])
      if (typeof FormData !== 'undefined') {
        const fd = new FormData()
        for (const [k, val] of out.formFields) fd.append(k, val)
        out.body = fd
      }
    }
  }
  const query = params.map(([k, val]) => `${enc(k)}=${enc(val)}`).join('&')
  out.url = path + (query ? `?${query}` : '') + hash
  return out
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

/** The resolved request as a cURL command */
export function toCurl(r: ResolvedApiRequest): string {
  const parts = [`curl${r.method === 'GET' ? '' : ` -X ${r.method}`} ${shq(r.url)}`]
  for (const [k, val] of Object.entries(r.headers)) parts.push(`-H ${shq(`${k}: ${val}`)}`)
  if (r.formFields) for (const [k, val] of r.formFields) parts.push(`-F ${shq(`${k}=${val}`)}`)
  else if (typeof r.body === 'string' && r.body !== '') parts.push(`--data-raw ${shq(r.body)}`)
  return parts.join(' \\\n  ')
}

/** One Set-Cookie header value → its parts */
export function parseSetCookie(line: string): ApiCookie {
  const [pair = '', ...attrs] = line.split(';').map((s) => s.trim())
  const eq = pair.indexOf('=')
  const cookie: ApiCookie = { name: eq < 0 ? pair : pair.slice(0, eq), value: eq < 0 ? '' : pair.slice(eq + 1) }
  for (const a of attrs) {
    const i = a.indexOf('=')
    const k = (i < 0 ? a : a.slice(0, i)).toLowerCase()
    const val = i < 0 ? '' : a.slice(i + 1)
    if (k === 'domain') cookie.domain = val
    else if (k === 'path') cookie.path = val
    else if (k === 'expires') cookie.expires = val
    else if (k === 'max-age') cookie.maxAge = Number(val)
    else if (k === 'httponly') cookie.httpOnly = true
    else if (k === 'secure') cookie.secure = true
    else if (k === 'samesite') cookie.sameSite = val
  }
  return cookie
}

/** Headers in either shape → pairs (a Record value with line breaks becomes several headers, as Set-Cookie) */
export function headerPairs(headers: Record<string, string> | [string, string][] | Headers | undefined): [string, string][] {
  if (!headers) return []
  if (Array.isArray(headers)) return headers
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    const out: [string, string][] = []
    headers.forEach((value, key) => out.push([key, value]))
    return out
  }
  return Object.entries(headers as Record<string, string>).flatMap(([k, val]) => String(val).split('\n').map((x) => [k, x] as [string, string]))
}
