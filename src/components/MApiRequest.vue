<script setup lang="ts">
/**
 * The request half of an API client, like Postman or Insomnia (pairs with MApiResponse): a colored method menu,
 * the URL, and tabs for query params (kept in sync with the URL both ways, unchecked rows kept aside) and path
 * variables (`/users/:id` or `{id}`), authorization (bearer, basic, API key in a header or the query), headers and
 * the body (JSON with validation and formatting, text, URL-encoded or form fields). `{{name}}` placeholders are
 * filled from `variables` when sent. Send (or Ctrl/⌘ + Enter) emits the resolved request (method, final URL,
 * headers, body: ready for `fetch`); it doesn't fetch anything itself unless you give it a `send` function, then it
 * shows the progress and emits the result. The body editor is a plain textarea: put MJsonEditor (from the
 * `/code-editor` entry) in the `#body` slot for a code editor. Not an M3 component.
 *
 * @slot body Replaces the JSON / text body editor: `{ text, mode, update(text) }`
 * @slot actions Extra buttons next to Send
 * @event update:modelValue The request changed
 * @event send Send was pressed: `(resolved, request)`
 * @event response The `send` function resolved: `(result)`
 * @event error The `send` function rejected: `(error)`
 * @event update:tab The open tab changed
 */
import { computed, ref, watch } from 'vue'
import MTabs from './MTabs.vue'
import MMenu from './MMenu.vue'
import MMenuItem from './MMenuItem.vue'
import MButton from './MButton.vue'
import MIcon from './MIcon.vue'
import MCopyButton from './MCopyButton.vue'
import MSegmentedButton from './MSegmentedButton.vue'
import MTextField from './MTextField.vue'
import MKeyValueTable from './_MKeyValueTable.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import {
  resolveApiRequest, substituteVariables, syncParams, syncPathParams, toCurl, withQuery,
  type ApiAuth, type ApiBody, type ApiBodyMode, type ApiKeyValue, type ApiRequest, type ResolvedApiRequest,
} from '../composables/apiRequest'

export type ApiRequestTab = 'params' | 'auth' | 'headers' | 'body'

const props = withDefaults(
  defineProps<{
    /** The request (v-model) */
    modelValue: ApiRequest
    /** Values for `{{name}}` placeholders in the URL, params, headers, auth and body */
    variables?: Record<string, string>
    /** Sends the resolved request (e.g. with `fetch`); while its promise runs Send shows progress */
    send?: (request: ResolvedApiRequest, source: ApiRequest) => Promise<unknown>
    /** Show Send's progress (when you send it yourself from the `send` event) */
    loading?: boolean
    /** The methods in the menu */
    methods?: string[]
    /** The open tab (v-model:tab) */
    tab?: ApiRequestTab
    /** Show the copy-as-cURL button */
    curl?: boolean
    /** Header names offered while typing one */
    headerSuggestions?: string[]
  }>(),
  {
    loading: false,
    methods: () => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
    tab: 'params',
    curl: true,
    headerSuggestions: () => [
      'Accept', 'Accept-Encoding', 'Accept-Language', 'Authorization', 'Cache-Control', 'Content-Type', 'Cookie',
      'If-Match', 'If-None-Match', 'Origin', 'User-Agent', 'X-API-Key', 'X-Request-ID',
    ],
  },
)

const emit = defineEmits<{
  'update:modelValue': [request: ApiRequest]
  send: [request: ResolvedApiRequest, source: ApiRequest]
  response: [result: unknown]
  error: [error: unknown]
  'update:tab': [tab: ApiRequestTab]
}>()

const t = useLocale()

const req = computed(() => props.modelValue)
const method = computed(() => (req.value.method || 'GET').toUpperCase())
const params = computed<ApiKeyValue[]>(() => req.value.params ?? syncParams(req.value.url))
const pathParams = computed(() => syncPathParams(req.value.url, req.value.pathParams))
const headers = computed(() => req.value.headers ?? [])
const body = computed<ApiBody>(() => req.value.body ?? { mode: 'none' })
const auth = computed<ApiAuth>(() => req.value.auth ?? { type: 'none' })

function update(patch: Partial<ApiRequest>) {
  emit('update:modelValue', { ...req.value, ...patch })
}
function setUrl(url: string) {
  update({ url, params: syncParams(url, params.value), pathParams: syncPathParams(url, req.value.pathParams) })
}
function setParams(rows: ApiKeyValue[]) {
  update({ params: rows, url: withQuery(req.value.url, rows) })
}
function setBody(patch: Partial<ApiBody>) {
  update({ body: { ...body.value, ...patch } })
}
function setAuth(patch: Partial<ApiAuth>) {
  update({ auth: { ...auth.value, ...patch } })
}

const METHOD_CLASS: Record<string, string> = {
  GET: 'text-success',
  POST: 'text-warning',
  PUT: 'text-info',
  PATCH: 'text-tertiary',
  DELETE: 'text-error',
  HEAD: 'text-secondary',
  OPTIONS: 'text-secondary',
}
const methodClass = (m: string) => METHOD_CLASS[m.toUpperCase()] ?? 'text-on-surface-variant'

const tabLocal = ref<ApiRequestTab>(props.tab)
watch(() => props.tab, (v) => { tabLocal.value = v })
function setTab(v: string | number) {
  tabLocal.value = v as ApiRequestTab
  emit('update:tab', tabLocal.value)
}
const enabledCount = (rows: ApiKeyValue[]) => rows.filter((r) => r.enabled !== false && r.key.trim()).length
const tabs = computed(() => [
  { value: 'params', label: t.apiParams, badge: enabledCount(params.value) || undefined },
  { value: 'auth', label: t.apiAuth, badgeDot: auth.value.type !== 'none' },
  { value: 'headers', label: t.apiHeaders, badge: enabledCount(headers.value) || undefined },
  { value: 'body', label: t.apiBody, badgeDot: body.value.mode !== 'none' },
])

const resolved = computed(() => resolveApiRequest({ ...req.value, params: params.value, pathParams: pathParams.value }, props.variables))
const curlText = computed(() => toCurl(resolved.value))

// JSON body: checked after filling the variables (an unknown one counts as a number, so `{"n": {{n}}}` passes)
const jsonError = computed(() => {
  if (body.value.mode !== 'json' || !body.value.text?.trim()) return ''
  const filled = substituteVariables(body.value.text, props.variables).replace(/\{\{[^}]*\}\}/g, '0')
  try { JSON.parse(filled); return '' } catch (e) { return (e as Error).message }
})
function beautify() {
  try { setBody({ text: JSON.stringify(JSON.parse(body.value.text ?? ''), null, 2) }) } catch { /* invalid: leave it */ }
}

const bodyModes = computed(() => [
  { value: 'none', label: t.apiBodyNone },
  { value: 'json', label: 'JSON' },
  { value: 'text', label: t.apiBodyText },
  { value: 'urlencoded', label: t.apiBodyUrlencoded },
  { value: 'form-data', label: t.apiBodyForm },
])
const authTypes = computed(() => [
  { value: 'none', label: t.apiAuthNone },
  { value: 'bearer', label: t.apiAuthBearer },
  { value: 'basic', label: t.apiAuthBasic },
  { value: 'api-key', label: t.apiAuthApiKey },
])
const bodyless = computed(() => method.value === 'GET' || method.value === 'HEAD')

// Sending
const running = ref(false)
const busy = computed(() => props.loading || running.value)
async function doSend() {
  if (busy.value || !req.value.url.trim()) return
  const r = resolved.value
  emit('send', r, req.value)
  if (!props.send) return
  running.value = true
  try {
    emit('response', await props.send(r, req.value))
  } catch (e) {
    emit('error', e)
  } finally {
    running.value = false
  }
}
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    doSend()
  }
}

defineExpose({ /** Sends the request, as the button does */ send: doSend, /** The request as it would be sent */ resolved })
</script>

<template>
  <div class="m3-api-request flex min-w-0 flex-col gap-3" role="group" :aria-label="t.apiRequestLabel" @keydown="onKeydown">
    <div class="flex flex-wrap items-stretch gap-2">
      <div class="flex min-w-64 flex-1 items-stretch overflow-hidden rounded-md border border-outline focus-within:border-primary focus-within:shadow-[inset_0_0_0_1px_var(--color-primary)]">
        <MMenu>
          <template #trigger>
            <button
              type="button"
              class="flex h-full min-h-12 items-center gap-0.5 border-e border-outline-variant bg-surface-container-low ps-3 pe-1.5 font-mono text-label-large font-bold outline-none hover:bg-surface-container focus-visible:bg-surface-container-high"
              :class="methodClass(method)"
              :aria-label="`${t.apiMethod}: ${method}`"
              data-method
            >
              {{ method }}
              <MIcon name="arrow_drop_down" :size="20" class="text-on-surface-variant" />
            </button>
          </template>
          <MMenuItem v-for="m in methods" :key="m" @click="update({ method: m })">
            <span class="font-mono font-bold" :class="methodClass(m)">{{ m }}</span>
          </MMenuItem>
        </MMenu>
        <input
          :value="req.url"
          type="text"
          inputmode="url"
          spellcheck="false"
          autocomplete="off"
          class="min-w-0 flex-1 bg-transparent px-3 font-mono text-body-medium text-on-surface caret-primary outline-none placeholder:text-on-surface-variant/70"
          :placeholder="t.apiUrlPlaceholder"
          :aria-label="t.apiUrl"
          dir="ltr"
          data-url
          @input="setUrl(($event.target as HTMLInputElement).value)"
          @keydown.enter.exact.prevent="doSend"
        >
      </div>
      <div class="flex items-center gap-1">
        <slot name="actions" />
        <MCopyButton v-if="curl" :value="curlText" icon="terminal" :label="t.apiCopyCurl" />
        <MButton icon="send" size="md" :loading="busy" :disabled="!req.url.trim()" data-send @click="doSend">{{ t.apiSend }}</MButton>
      </div>
    </div>

    <div class="border-b border-outline-variant">
      <MTabs :model-value="tabLocal" :tabs="tabs" variant="secondary" scrollable :divider="false" class="-mb-px" @update:model-value="setTab" />
    </div>

    <div class="min-w-0">
      <!-- Params -->
      <div v-if="tabLocal === 'params'" class="flex flex-col gap-4">
        <section class="flex flex-col gap-2">
          <h4 class="text-label-large text-on-surface-variant">{{ t.apiQueryParams }}</h4>
          <MKeyValueTable :model-value="params" :label="t.apiQueryParams" @update:model-value="setParams" />
        </section>
        <section v-if="pathParams.length" class="flex flex-col gap-2">
          <h4 class="text-label-large text-on-surface-variant">{{ t.apiPathVariables }}</h4>
          <MKeyValueTable :model-value="pathParams" locked-keys :label="t.apiPathVariables" @update:model-value="(rows) => update({ pathParams: rows })" />
        </section>
      </div>

      <!-- Auth -->
      <div v-else-if="tabLocal === 'auth'" class="flex flex-col gap-4">
        <MSegmentedButton :model-value="auth.type" :options="authTypes" density="compact" class="self-start" @update:model-value="(v: unknown) => setAuth({ type: v as ApiAuth['type'] })" />
        <p v-if="auth.type === 'none'" class="text-body-medium text-on-surface-variant">{{ t.apiAuthNoneHint }}</p>
        <MTextField v-else-if="auth.type === 'bearer'" :model-value="auth.token ?? ''" :label="t.apiToken" variant="outlined" density="compact" class="max-w-xl" @update:model-value="(v: string | number) => setAuth({ token: String(v) })" />
        <div v-else-if="auth.type === 'basic'" class="flex max-w-xl flex-wrap gap-3">
          <MTextField :model-value="auth.username ?? ''" :label="t.apiUsername" variant="outlined" density="compact" autocomplete="off" class="min-w-48 flex-1" @update:model-value="(v: string | number) => setAuth({ username: String(v) })" />
          <MTextField :model-value="auth.password ?? ''" :label="t.apiPassword" type="password" variant="outlined" density="compact" autocomplete="off" class="min-w-48 flex-1" @update:model-value="(v: string | number) => setAuth({ password: String(v) })" />
        </div>
        <div v-else class="flex max-w-xl flex-col gap-3">
          <div class="flex flex-wrap gap-3">
            <MTextField :model-value="auth.key ?? ''" :label="t.apiKey" variant="outlined" density="compact" class="min-w-48 flex-1" @update:model-value="(v: string | number) => setAuth({ key: String(v) })" />
            <MTextField :model-value="auth.value ?? ''" :label="t.apiValue" variant="outlined" density="compact" class="min-w-48 flex-1" @update:model-value="(v: string | number) => setAuth({ value: String(v) })" />
          </div>
          <div class="flex items-center gap-3">
            <span class="text-label-large text-on-surface-variant">{{ t.apiAddTo }}</span>
            <MSegmentedButton
              :model-value="auth.in ?? 'header'"
              :options="[{ value: 'header', label: t.apiHeaders }, { value: 'query', label: t.apiParams }]"
              density="compact"
              @update:model-value="(v: unknown) => setAuth({ in: v as 'header' | 'query' })"
            />
          </div>
        </div>
      </div>

      <!-- Headers -->
      <MKeyValueTable
        v-else-if="tabLocal === 'headers'"
        :model-value="headers"
        :key-suggestions="headerSuggestions"
        :label="t.apiHeaders"
        @update:model-value="(rows) => update({ headers: rows })"
      />

      <!-- Body -->
      <div v-else class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <MSegmentedButton :model-value="body.mode" :options="bodyModes" density="compact" @update:model-value="(v: unknown) => setBody({ mode: v as ApiBodyMode })" />
          <MButton v-if="body.mode === 'json'" variant="text" size="sm" icon="format_align_left" :disabled="!!jsonError || !body.text" class="ms-auto" @click="beautify">{{ t.apiBeautify }}</MButton>
        </div>
        <p v-if="bodyless && body.mode !== 'none'" class="flex items-center gap-1 text-body-small text-on-surface-variant">
          <MIcon name="info" :size="16" />{{ t.apiBodyIgnored }}
        </p>
        <p v-if="body.mode === 'none'" class="text-body-medium text-on-surface-variant">{{ t.apiBodyNoneHint }}</p>
        <template v-else-if="body.mode === 'json' || body.mode === 'text'">
          <slot name="body" :text="body.text ?? ''" :mode="body.mode" :update="(text: string) => setBody({ text })">
            <textarea
              :value="body.text ?? ''"
              rows="10"
              spellcheck="false"
              dir="ltr"
              class="w-full resize-y rounded-md border bg-surface-container-lowest p-3 font-mono text-body-small text-on-surface outline-none"
              :class="jsonError ? 'border-error focus:border-error focus:shadow-[inset_0_0_0_1px_var(--color-error)]' : 'border-outline-variant focus:border-primary focus:shadow-[inset_0_0_0_1px_var(--color-primary)]'"
              :aria-label="t.apiBody"
              :aria-invalid="!!jsonError || undefined"
              :placeholder="body.mode === 'json' ? '{ &quot;name&quot;: &quot;Ada&quot; }' : ''"
              @input="setBody({ text: ($event.target as HTMLTextAreaElement).value })"
            />
          </slot>
          <p v-if="jsonError" class="flex items-center gap-1 text-body-small text-error" role="alert">
            <MIcon name="error" :size="16" />{{ formatMessage(t.apiInvalidJson, { message: jsonError }) }}
          </p>
        </template>
        <MKeyValueTable v-else :model-value="body.fields ?? []" :label="t.apiBody" @update:model-value="(rows) => setBody({ fields: rows })" />
      </div>
    </div>
  </div>
</template>
