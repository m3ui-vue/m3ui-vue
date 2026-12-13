<script setup lang="ts">
/**
 * An AI agent asking permission before it runs a tool: the tool's name, why, the arguments it would pass (a JSON tree,
 * editable as JSON with `editable`), how risky it is (low / medium / high, colored secondary / tertiary / error), and
 * Approve, Deny and Always allow. Once decided, the buttons fold away and the header shows the outcome with an M3
 * fade-through. Not an M3 component (built from M3 pieces). `status` is a v-model, so the decision can also come
 * from elsewhere (a policy, another device).
 *
 * @slot default Extra content above the arguments (a diff, a preview of what it will change)
 * @slot args Replaces the arguments view; `args`
 * @slot actions Extra buttons in the actions row, before Deny
 * @event approve Approved, with the arguments to run with (edited ones when they were edited)
 * @event deny Denied
 * @event always "Always allow" was chosen, with the arguments
 */
import { computed, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MButton from './MButton.vue'
import MCollapse from './MCollapse.vue'
import MJsonViewer from './MJsonViewer.vue'
import MTransition from './MTransition.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useAutoGrow } from '../composables/useAutoGrow'

const props = withDefaults(
  defineProps<{
    /** The tool's name (`delete_branch`) */
    tool: string
    /** The question (default: "Allow {tool}?") */
    title?: string
    /** Why the agent wants to run it, or what it will do */
    description?: string
    /** The arguments it would run with */
    args?: unknown
    /** How risky it is: colors the icon, the chip and (high) the outline */
    risk?: 'low' | 'medium' | 'high'
    /** A Material Symbol instead of the risk's shield */
    icon?: string
    /** Lets the user edit the arguments (as JSON) before approving */
    editable?: boolean
    /** Shows "Always allow" */
    allowAlways?: boolean
    /** Levels of the arguments tree expanded at first */
    expandDepth?: number
    /** Disables the buttons (e.g. while the decision is being sent) */
    disabled?: boolean
  }>(),
  { risk: 'medium', editable: false, allowAlways: true, expandDepth: 2, disabled: false },
)

/** Pending, or what was decided (v-model:status) */
const status = defineModel<'pending' | 'approved' | 'denied' | 'always'>('status', { default: 'pending' })
const emit = defineEmits<{ approve: [args: unknown]; deny: []; always: [args: unknown] }>()

const t = useLocale()
const titleId = useId()

const RISK = {
  low: { icon: 'verified_user', box: 'bg-secondary-container text-on-secondary-container', chip: 'text-secondary', key: 'aiRiskLow' },
  medium: { icon: 'shield', box: 'bg-tertiary-container text-on-tertiary-container', chip: 'text-tertiary', key: 'aiRiskMedium' },
  high: { icon: 'gpp_maybe', box: 'bg-error-container text-on-error-container', chip: 'text-error', key: 'aiRiskHigh' },
} as const
const look = computed(() => RISK[props.risk])
const pending = computed(() => status.value === 'pending')

const OUTCOME = {
  approved: { icon: 'check_circle', key: 'aiApproved', cls: 'bg-primary-container text-on-primary-container' },
  always: { icon: 'verified', key: 'aiAlwaysAllowed', cls: 'bg-primary-container text-on-primary-container' },
  denied: { icon: 'block', key: 'aiDenied', cls: 'bg-surface-container-highest text-on-surface-variant' },
} as const

// ── Editing the arguments ────────────────────────────────────────────────────
const editing = ref(false)
const draft = ref('')
const edited = ref<{ value: unknown } | null>(null)
const textarea = ref<HTMLTextAreaElement>()
useAutoGrow(textarea, { minRows: 4, maxRows: 16 })

const shownArgs = computed(() => (edited.value ? edited.value.value : props.args))
const parsed = computed<{ ok: true; value: unknown } | { ok: false }>(() => {
  if (!editing.value) return { ok: true, value: shownArgs.value }
  try {
    return { ok: true, value: JSON.parse(draft.value) }
  } catch {
    return { ok: false }
  }
})

function toggleEdit() {
  if (editing.value) {
    if (parsed.value.ok) edited.value = { value: parsed.value.value }
    editing.value = false
    return
  }
  draft.value = JSON.stringify(shownArgs.value ?? {}, null, 2)
  editing.value = true
}
watch(() => props.args, () => {
  edited.value = null
  editing.value = false
})

function finalArgs(): unknown {
  return parsed.value.ok ? parsed.value.value : shownArgs.value
}
function approve() {
  const a = finalArgs()
  editing.value = false
  status.value = 'approved'
  emit('approve', a)
}
function always() {
  const a = finalArgs()
  editing.value = false
  status.value = 'always'
  emit('always', a)
}
function deny() {
  editing.value = false
  status.value = 'denied'
  emit('deny')
}

const isTree = (v: unknown) => v !== null && typeof v === 'object'
</script>

<template>
  <section
    class="m3-approval-request overflow-hidden rounded-xl border bg-surface-container-low transition-colors duration-300"
    :class="pending && risk === 'high' ? 'border-error' : 'border-outline-variant'"
    role="group"
    :aria-labelledby="titleId"
    :data-status="status"
    :data-risk="risk"
  >
    <header class="flex items-start gap-3 p-4">
      <span class="flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-300" :class="pending ? look.box : 'bg-surface-container-highest text-on-surface-variant'">
        <MIcon :name="icon ?? look.icon" :size="22" filled />
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <h4 :id="titleId" class="text-title-medium text-on-surface">{{ title ?? formatMessage(t.aiApprovalTitle, { name: tool }, t.lang) }}</h4>
        <p class="flex flex-wrap items-center gap-x-2 text-label-medium">
          <code class="font-mono text-on-surface-variant" dir="ltr">{{ tool }}</code>
          <span class="flex items-center gap-0.5" :class="look.chip">
            <MIcon name="circle" :size="8" filled />{{ t[look.key] }}
          </span>
        </p>
      </div>
      <div class="shrink-0" aria-live="polite">
        <MTransition type="fade-through">
          <span
            v-if="!pending"
            :key="status"
            class="inline-flex h-8 items-center gap-1 rounded-full pe-3 ps-2 text-label-large"
            :class="OUTCOME[status as 'approved' | 'always' | 'denied'].cls"
          >
            <MIcon :name="OUTCOME[status as 'approved' | 'always' | 'denied'].icon" :size="18" filled />
            {{ t[OUTCOME[status as 'approved' | 'always' | 'denied'].key] }}
          </span>
        </MTransition>
      </div>
    </header>

    <div class="flex flex-col gap-3 px-4 pb-4">
      <p v-if="description" class="text-body-medium text-on-surface-variant">{{ description }}</p>
      <slot />
      <div v-if="args !== undefined || $slots.args">
        <div class="mb-1 flex items-center gap-2">
          <h5 class="flex-1 text-label-medium text-on-surface-variant">{{ t.aiArguments }}</h5>
          <MButton
            v-if="editable && pending"
            variant="text"
            size="xs"
            :icon="editing ? 'check' : 'edit'"
            :disabled="disabled || (editing && !parsed.ok)"
            @click="toggleEdit"
          >{{ editing ? t.confirm : t.aiEditArgs }}</MButton>
        </div>
        <slot name="args" :args="shownArgs">
          <template v-if="editing">
            <textarea
              ref="textarea"
              v-model="draft"
              dir="ltr"
              spellcheck="false"
              class="block w-full resize-none rounded-lg border bg-surface-container-highest px-3 py-2 font-mono text-body-small text-on-surface outline-none focus:border-2"
              :class="parsed.ok ? 'border-outline-variant focus:border-primary' : 'border-error'"
              :aria-label="t.aiEditArgs"
              :aria-invalid="!parsed.ok || undefined"
              rows="4"
            />
            <p v-if="!parsed.ok" class="mt-1 text-body-small text-error" role="alert">{{ t.aiInvalidJson }}</p>
          </template>
          <div v-else-if="isTree(shownArgs)" class="overflow-x-auto rounded-lg bg-surface-container px-2 py-1.5">
            <MJsonViewer :data="shownArgs" :root-name="tool" :expand-depth="expandDepth" />
          </div>
          <pre v-else class="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-surface-container px-3 py-2 font-mono text-body-small text-on-surface" dir="ltr">{{ String(shownArgs) }}</pre>
        </slot>
      </div>
    </div>

    <MCollapse :open="pending">
      <div class="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant px-4 py-3">
        <MButton v-if="allowAlways" variant="text" :disabled="disabled || !parsed.ok" class="me-auto" @click="always">{{ t.aiAlwaysAllow }}</MButton>
        <slot name="actions" />
        <MButton variant="outlined" :disabled="disabled" @click="deny">{{ t.aiDeny }}</MButton>
        <MButton :color="risk === 'high' ? 'error' : undefined" :disabled="disabled || !parsed.ok" @click="approve">{{ t.aiApprove }}</MButton>
      </div>
    </MCollapse>
  </section>
</template>
