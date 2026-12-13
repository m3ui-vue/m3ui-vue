<script setup lang="ts">
/**
 * The response half of an API client (pairs with MApiRequest): a status chip colored by its class (2xx success,
 * 3xx and 1xx info, 4xx warning, 5xx and network errors error), the time and size, and tabs for the body, the
 * headers and the cookies (parsed from Set-Cookie when not given). The body shows pretty (JSON as an MJsonViewer
 * tree), raw, or as a preview for HTML (a sandboxed frame, no scripts) and images; copy and download buttons sit in
 * the header. Not an M3 component.
 *
 * @slot empty Shown before there's a response
 * @slot actions Extra buttons in the header, before copy / download
 * @event update:tab The tab changed
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MTabs from './MTabs.vue'
import MChip from './MChip.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MCopyButton from './MCopyButton.vue'
import MSegmentedButton from './MSegmentedButton.vue'
import MJsonViewer from './MJsonViewer.vue'
import MLoadingIndicator from './MLoadingIndicator.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import { formatBytes, formatDuration } from '../composables/_runStatus'
import { headerPairs, parseSetCookie, type ApiCookie } from '../composables/apiRequest'

export type ApiResponseTab = 'body' | 'headers' | 'cookies'

const props = withDefaults(
  defineProps<{
    /** HTTP status (0 for a network error) */
    status?: number | null
    statusText?: string
    /** How long it took (ms) */
    time?: number | null
    /** Response size in bytes (default: the body's) */
    size?: number | null
    /** Response headers: a Record (a value with line breaks is several headers), pairs, or a `Headers` */
    headers?: Record<string, string> | [string, string][] | Headers
    /** The body: text, a parsed value (shown as JSON), or a Blob (images preview, the rest downloads) */
    body?: unknown
    /** Its MIME type (default: the Content-Type header) */
    contentType?: string
    /** Cookies (default: parsed from the Set-Cookie headers) */
    cookies?: ApiCookie[]
    /** Waiting for the response */
    loading?: boolean
    /** A network error to show instead of a body */
    error?: string
    /** Name of the downloaded file (default: from the content type) */
    filename?: string
    /** The open tab (v-model:tab) */
    tab?: ApiResponseTab
    /** Height of the body area (CSS) */
    height?: string
  }>(),
  { status: null, time: null, size: null, loading: false, tab: 'body', height: '320px' },
)

const emit = defineEmits<{ 'update:tab': [tab: ApiResponseTab] }>()

const t = useLocale()
const tabLocal = ref<ApiResponseTab>(props.tab)
watch(() => props.tab, (v) => { tabLocal.value = v })
function setTab(v: string | number) {
  tabLocal.value = v as ApiResponseTab
  emit('update:tab', tabLocal.value)
}

const pairs = computed(() => headerPairs(props.headers))
const mime = computed(() => {
  if (props.contentType) return props.contentType.toLowerCase()
  const ct = pairs.value.find(([k]) => k.toLowerCase() === 'content-type')?.[1]
  if (ct) return ct.toLowerCase()
  if (props.body instanceof Blob) return props.body.type
  if (props.body != null && typeof props.body === 'object') return 'application/json'
  return ''
})
const isBlob = computed(() => typeof Blob !== 'undefined' && props.body instanceof Blob)
const isImage = computed(() => mime.value.startsWith('image/'))
const isHtml = computed(() => mime.value.includes('html'))

const raw = computed(() => {
  const b = props.body
  if (b == null) return ''
  if (typeof b === 'string') return b
  if (isBlob.value) return ''
  try { return JSON.stringify(b, null, 2) } catch { return String(b) }
})

// A JSON value to show as a tree: a parsed body, or text that parses as JSON
const json = computed<{ ok: boolean; value?: unknown }>(() => {
  const b = props.body
  if (b != null && typeof b === 'object' && !isBlob.value) return { ok: true, value: b }
  if (typeof b !== 'string') return { ok: false }
  const s = b.trim()
  if (!(mime.value.includes('json') || /^[[{]/.test(s))) return { ok: false }
  try { return { ok: true, value: JSON.parse(s) } } catch { return { ok: false } }
})

const bytes = computed(() => {
  if (props.size != null) return props.size
  if (isBlob.value) return (props.body as Blob).size
  return raw.value ? new TextEncoder().encode(raw.value).length : null
})

// Image preview source: a Blob's object URL, or a data:/http(s) URL given as the body
const objectUrl = ref<string | null>(null)
watch(() => props.body, (b) => {
  if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
  objectUrl.value = typeof Blob !== 'undefined' && b instanceof Blob && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(b) : null
}, { immediate: true })
onBeforeUnmount(() => { if (objectUrl.value) URL.revokeObjectURL(objectUrl.value) })
const imageSrc = computed(() => objectUrl.value ?? (typeof props.body === 'string' && /^(data:image\/|https?:)/.test(props.body.trim()) ? props.body.trim() : null))

type BodyView = 'pretty' | 'raw' | 'preview'
const canPreview = computed(() => (isImage.value && !!imageSrc.value) || (isHtml.value && !!raw.value))
const view = ref<BodyView>('pretty')
watch([canPreview, () => props.body], () => {
  view.value = isImage.value && canPreview.value ? 'preview' : 'pretty'
}, { immediate: true })
const viewOptions = computed(() => [
  { value: 'pretty', label: t.apiPretty },
  { value: 'raw', label: t.apiRaw },
  ...(canPreview.value ? [{ value: 'preview', label: t.apiPreview }] : []),
])

const cookieList = computed<ApiCookie[]>(() => props.cookies ?? pairs.value.filter(([k]) => k.toLowerCase() === 'set-cookie').map(([, v]) => parseSetCookie(v)))

const statusTone = computed(() => {
  const s = props.status
  if (props.error || s === 0) return 'error'
  if (s == null) return 'neutral'
  if (s >= 500) return 'error'
  if (s >= 400) return 'warning'
  if (s >= 200 && s < 300) return 'success'
  return 'info'
})
const REASONS: Record<number, string> = {
  100: 'Continue', 101: 'Switching Protocols', 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content',
  206: 'Partial Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 307: 'Temporary Redirect',
  308: 'Permanent Redirect', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  405: 'Method Not Allowed', 409: 'Conflict', 410: 'Gone', 413: 'Payload Too Large', 415: 'Unsupported Media Type',
  422: 'Unprocessable Content', 429: 'Too Many Requests', 500: 'Internal Server Error', 501: 'Not Implemented',
  502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
}
const statusLabel = computed(() => {
  if (props.error || props.status === 0) return t.apiNetworkError
  if (props.status == null) return ''
  return `${props.status} ${props.statusText || REASONS[props.status] || ''}`.trim()
})

const hasResponse = computed(() => props.status != null || props.body != null || !!props.error)

const tabs = computed(() => [
  { value: 'body', label: t.apiBody },
  { value: 'headers', label: t.apiHeaders, badge: pairs.value.length || undefined },
  { value: 'cookies', label: t.apiCookies, badge: cookieList.value.length || undefined },
])

function extension(): string {
  const m = mime.value
  if (m.includes('json')) return 'json'
  if (m.includes('html')) return 'html'
  if (m.includes('xml')) return 'xml'
  if (m.includes('csv')) return 'csv'
  const img = /^image\/([a-z0-9+.-]+)/.exec(m)?.[1]
  if (img) return img.replace('svg+xml', 'svg').replace('jpeg', 'jpg')
  return 'txt'
}
function download() {
  const blob = isBlob.value ? (props.body as Blob) : new Blob([raw.value], { type: mime.value || 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = props.filename ?? `response.${extension()}`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <div class="m3-api-response flex min-w-0 flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface text-on-surface">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-outline-variant bg-surface-container-low px-3 py-2">
      <span class="text-title-small font-medium">{{ t.apiResponse }}</span>
      <template v-if="hasResponse && !loading">
        <MChip :tone="statusTone" data-status-chip>{{ statusLabel }}</MChip>
        <span v-if="time != null" class="flex items-center gap-1 text-label-large tabular-nums text-on-surface-variant">
          <MIcon name="schedule" :size="16" />{{ formatDuration(time) }}
        </span>
        <span v-if="bytes != null" class="flex items-center gap-1 text-label-large tabular-nums text-on-surface-variant">
          <MIcon name="database" :size="16" />{{ formatBytes(bytes) }}
        </span>
      </template>
      <div class="ms-auto flex items-center">
        <slot name="actions" />
        <template v-if="hasResponse && !loading && !error">
          <MCopyButton :value="raw" :label="t.apiCopyBody" :disabled="!raw" />
          <MIconButton icon="download" :label="t.apiDownload" @click="download" />
        </template>
      </div>
    </div>

    <div v-if="loading" class="flex flex-col items-center justify-center gap-2 text-body-medium text-on-surface-variant" :style="{ height }" role="status">
      <MLoadingIndicator :size="48" />
      {{ t.apiSending }}
    </div>
    <div v-else-if="!hasResponse" class="flex flex-col items-center justify-center gap-2 p-6 text-center text-body-medium text-on-surface-variant" :style="{ height }">
      <slot name="empty">
        <MIcon name="send" :size="32" class="text-outline" />
        {{ t.apiEmpty }}
      </slot>
    </div>
    <div v-else-if="error" class="flex flex-col items-center justify-center gap-2 p-6 text-center" :style="{ height }" role="alert">
      <MIcon name="cloud_off" :size="32" class="text-error" />
      <span class="text-title-small text-on-surface">{{ t.apiNetworkError }}</span>
      <span class="max-w-md text-body-medium text-on-surface-variant">{{ error }}</span>
    </div>
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pe-2">
        <MTabs :model-value="tabLocal" :tabs="tabs" variant="secondary" scrollable :divider="false" class="min-w-0" @update:model-value="setTab" />
        <MSegmentedButton
          v-if="tabLocal === 'body' && !isBlob"
          :model-value="view"
          :options="viewOptions"
          density="compact"
          class="py-1"
          @update:model-value="(v: unknown) => view = v as BodyView"
        />
      </div>
      <div class="min-h-0 overflow-auto" :style="{ height }">
        <template v-if="tabLocal === 'body'">
          <div v-if="view === 'preview' && isImage && imageSrc" class="flex h-full items-center justify-center bg-surface-container-lowest p-4">
            <img :src="imageSrc" :alt="t.apiPreview" class="max-h-full max-w-full object-contain">
          </div>
          <iframe
            v-else-if="view === 'preview' && isHtml"
            :srcdoc="raw"
            sandbox=""
            :title="t.apiPreview"
            class="h-full w-full border-0 bg-white"
          />
          <div v-else-if="isBlob" class="flex h-full flex-col items-center justify-center gap-2 text-body-medium text-on-surface-variant">
            <MIcon name="draft" :size="32" />
            {{ formatMessage(t.apiBinary, { size: formatBytes(bytes) }) }}
          </div>
          <div v-else-if="view === 'pretty' && json.ok" class="p-3">
            <MJsonViewer :data="json.value" :expand-depth="2" />
          </div>
          <pre
            v-else
            class="min-h-full whitespace-pre-wrap break-all p-3 font-mono text-body-small"
            dir="ltr"
          >{{ raw || t.apiEmptyBody }}</pre>
        </template>
        <table v-else-if="tabLocal === 'headers'" class="w-full text-body-small">
          <tbody>
            <tr v-for="([k, v], i) in pairs" :key="i" class="border-b border-outline-variant last:border-0">
              <td class="w-1/3 px-3 py-1.5 align-top font-medium text-on-surface">{{ k }}</td>
              <td class="break-all px-3 py-1.5 font-mono text-on-surface-variant" dir="ltr">{{ v }}</td>
            </tr>
            <tr v-if="!pairs.length"><td class="px-3 py-6 text-center text-on-surface-variant">{{ t.apiNoHeaders }}</td></tr>
          </tbody>
        </table>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-body-small">
            <thead class="bg-surface-container text-label-medium text-on-surface-variant">
              <tr>
                <th class="px-3 py-1.5 text-start font-medium">{{ t.apiCookieName }}</th>
                <th class="px-3 py-1.5 text-start font-medium">{{ t.apiCookieValue }}</th>
                <th class="px-3 py-1.5 text-start font-medium">Domain</th>
                <th class="px-3 py-1.5 text-start font-medium">Path</th>
                <th class="px-3 py-1.5 text-start font-medium">{{ t.apiCookieExpires }}</th>
                <th class="px-3 py-1.5 text-start font-medium">HttpOnly</th>
                <th class="px-3 py-1.5 text-start font-medium">Secure</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(c, i) in cookieList" :key="i" class="border-b border-outline-variant last:border-0">
                <td class="px-3 py-1.5 font-medium">{{ c.name }}</td>
                <td class="max-w-48 truncate px-3 py-1.5 font-mono text-on-surface-variant" :title="c.value">{{ c.value }}</td>
                <td class="px-3 py-1.5 text-on-surface-variant">{{ c.domain }}</td>
                <td class="px-3 py-1.5 text-on-surface-variant">{{ c.path }}</td>
                <td class="px-3 py-1.5 text-on-surface-variant">{{ c.expires ?? (c.maxAge != null ? `${c.maxAge}s` : t.apiSession) }}</td>
                <td class="px-3 py-1.5"><MIcon v-if="c.httpOnly" name="check" :size="16" class="text-primary" :label="'HttpOnly'" /></td>
                <td class="px-3 py-1.5"><MIcon v-if="c.secure" name="check" :size="16" class="text-primary" :label="'Secure'" /></td>
              </tr>
              <tr v-if="!cookieList.length"><td colspan="7" class="px-3 py-6 text-center text-on-surface-variant">{{ t.apiNoCookies }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
