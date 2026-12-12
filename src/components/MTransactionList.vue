<script lang="ts">
/** One movement of money in an `MTransactionList` */
export interface Transaction {
  id: string | number
  /** `YYYY-MM-DD` (that day, local) or anything `new Date()` reads (an ISO date-time, a timestamp), or a Date */
  date: string | number | Date
  /** Signed: positive is money in (income), negative money out (expense) */
  amount: number
  /** The merchant or counterpart */
  title: string
  /** Second line; defaults to the category's label */
  subtitle?: string
  /** Key into `categories`, which gives the icon, color and label */
  category?: string
  /** Material Symbol; overrides the category's */
  icon?: string
  /** M3 role (`tertiary`, `error`…, shown as its container) or CSS color for the icon's circle; overrides the category's */
  color?: string
  /** Not settled yet: dimmed, with a "Pending" label */
  pending?: boolean
  /** ISO 4217 code when it isn't the list's `currency` (not counted in day totals) */
  currency?: string
}

/** How a category looks: `MTransactionList`'s `categories` maps a transaction's `category` to one */
export interface TransactionCategory {
  label: string
  icon?: string
  /** M3 role (shown as its container) or CSS color */
  color?: string
}

/** A day (or month) of an `MTransactionList`, handed to the `#header` slot */
export interface TransactionGroup {
  /** `YYYY-MM-DD`, or `YYYY-MM` when grouped by month */
  key: string
  label: string
  /** Sum of the group's amounts in the list's currency */
  total: number
  transactions: Transaction[]
}
</script>

<script setup lang="ts">
/**
 * A bank or wallet app's movements, grouped by day under sticky day headers ("Today", "Yesterday", then the date)
 * that carry the day's total. Each row shows the category's icon on a tonal circle, the counterpart, the category
 * and the signed amount formatted with Intl for the list's currency, income in the success color. Rows can reveal
 * swipe actions (MSwipeActions) and be clickable; with `virtual` only the rows on screen are rendered, for long
 * histories (give the list a height: it scrolls itself).
 *
 * Not an M3 component: built from MListItem rows, M3 color roles and type scale.
 *
 * @slot header Replaces a group header's content. Slot props: `{ group, formattedTotal }`
 * @slot leading Replaces a row's leading icon. Slot props: `{ transaction, category }`
 * @slot trailing Replaces a row's amount. Slot props: `{ transaction, formatted }`
 * @slot item Replaces a whole row (the swipe actions stay). Slot props: `{ transaction, category, formatted }`
 * @slot empty Shown when there are no transactions
 * @event select A row was clicked (with `clickable`)
 * @event action A swipe action was used: `(action, transaction, side)`
 * @event end-reached With `virtual`, the last rows came into view (once per length of `transactions`)
 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, useId, watch } from 'vue'
import MListItem from './MListItem.vue'
import MIcon from './MIcon.vue'
import MSwipeActions, { type SwipeAction, type SwipeActionsSide } from './MSwipeActions.vue'
import { useLocale } from '../composables/useLocale'
import { containerColorStyle, isColorRole } from '../composables/_colorRole'
import { useVirtualRange } from '../composables/_useVirtualRange'

const props = withDefaults(defineProps<{
  transactions: Transaction[]
  /** ISO 4217 code amounts and totals are formatted in */
  currency?: string
  /** Look of each `category` key */
  categories?: Record<string, TransactionCategory>
  /** Groups by `day` (default) or `month` */
  groupBy?: 'day' | 'month'
  /** Order by date: newest first (`desc`), oldest first, or as given (`none`, groups in order of first appearance) */
  sort?: 'desc' | 'asc' | 'none'
  /** Which amounts get a color: income only (success), `both` (expenses in error) or `none` */
  amountColors?: 'income' | 'both' | 'none'
  /** Shows each group's total in its header */
  showTotals?: boolean
  /** Headers stick to the top of the scrolling area */
  sticky?: boolean
  /** Rows are buttons that emit `select` */
  clickable?: boolean
  /** Actions revealed by swiping a row, the same for all or per transaction */
  swipeActions?: SwipeAction[] | ((transaction: Transaction) => SwipeAction[])
  /** Swiping past the threshold commits a side's first action (MSwipeActions' `fullSwipe`) */
  fullSwipe?: boolean | SwipeActionsSide
  /** Renders only the rows in view; the list scrolls itself, so give it a height */
  virtual?: boolean
  /** Estimated row height before it's measured (virtual) */
  itemHeight?: number
  /** BCP 47 language for dates and amounts; defaults to the app's locale */
  locale?: string
}>(), {
  currency: 'USD',
  groupBy: 'day',
  sort: 'desc',
  amountColors: 'income',
  showTotals: true,
  sticky: true,
  clickable: false,
  fullSwipe: false,
  virtual: false,
  itemHeight: 72,
})

const emit = defineEmits<{
  select: [transaction: Transaction]
  action: [action: SwipeAction, transaction: Transaction, side: SwipeActionsSide]
  'end-reached': []
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const uid = useId()

const pad = (n: number) => String(n).padStart(2, '0')
function toDate(d: Transaction['date']): Date {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return new Date(`${d}T00:00:00`)
  return d instanceof Date ? d : new Date(d)
}
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

const money = computed(() => {
  const make = (currency: string, sign: boolean) => {
    try { return new Intl.NumberFormat(lang.value, { style: 'currency', currency, signDisplay: sign ? 'exceptZero' : 'auto' }) } catch { return new Intl.NumberFormat(lang.value, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: sign ? 'exceptZero' : 'auto' }) }
  }
  const cache = new Map<string, Intl.NumberFormat>()
  return (amount: number, currency = props.currency) => {
    let f = cache.get(currency)
    if (!f) cache.set(currency, (f = make(currency, true)))
    return f.format(amount)
  }
})

const groups = computed<TransactionGroup[]>(() => {
  const list = props.transactions.map((tx, i) => ({ tx, i, at: toDate(tx.date) }))
  if (props.sort !== 'none') {
    const dir = props.sort === 'asc' ? 1 : -1
    list.sort((a, b) => (a.at.getTime() - b.at.getTime()) * dir || a.i - b.i)
  }
  const map = new Map<string, TransactionGroup>()
  for (const { tx, at } of list) {
    const key = Number.isNaN(at.getTime()) ? '' : props.groupBy === 'month' ? dayKey(at).slice(0, 7) : dayKey(at)
    let g = map.get(key)
    if (!g) map.set(key, (g = { key, label: groupLabel(key), total: 0, transactions: [] }))
    g.transactions.push(tx)
    if (!tx.currency || tx.currency === props.currency) g.total += tx.amount
  }
  return [...map.values()]
})

function groupLabel(key: string): string {
  if (!key) return ''
  const capital = (s: string) => s.charAt(0).toLocaleUpperCase(lang.value) + s.slice(1)
  if (props.groupBy === 'month') {
    return capital(new Intl.DateTimeFormat(lang.value, { month: 'long', year: 'numeric' }).format(new Date(`${key}-01T00:00:00`)))
  }
  const d = new Date(`${key}T00:00:00`)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000)
  if (diff === 0 || diff === -1) {
    try { return capital(new Intl.RelativeTimeFormat(lang.value, { numeric: 'auto' }).format(diff, 'day')) } catch { /* old engine */ }
  }
  const sameYear = d.getFullYear() === now.getFullYear()
  return capital(new Intl.DateTimeFormat(lang.value, sameYear ? { weekday: 'long', month: 'long', day: 'numeric' } : { dateStyle: 'full' }).format(d))
}

// One flat list of headers and rows: native sticky headers in a single container cover each other as they reach
// the top, and the virtual mode windows the same list
type Row = { kind: 'header'; key: string; group: TransactionGroup } | { kind: 'tx'; key: string; tx: Transaction; group: TransactionGroup }
const rows = computed<Row[]>(() => {
  const out: Row[] = []
  for (const group of groups.value) {
    out.push({ kind: 'header', key: `h:${group.key}`, group })
    for (const tx of group.transactions) out.push({ kind: 'tx', key: `t:${tx.id}`, tx, group })
  }
  return out
})

const categoryOf = (tx: Transaction) => (tx.category ? props.categories?.[tx.category] : undefined)
const KEY_ROLE = /^(primary|secondary|tertiary|error|success|info|warning)$/
function leadingStyle(tx: Transaction) {
  const c = tx.color ?? categoryOf(tx)?.color ?? (tx.amount > 0 ? 'success' : 'secondary')
  // A key role shows as its tonal container; any other role or CSS color as it is
  if (KEY_ROLE.test(c)) return containerColorStyle(`${c}-container`)
  return isColorRole(c) ? containerColorStyle(c) : { backgroundColor: c, color: '#fff' }
}
const iconOf = (tx: Transaction) => tx.icon ?? categoryOf(tx)?.icon ?? (tx.amount > 0 ? 'south_west' : 'north_east')
const subtitleOf = (tx: Transaction) => tx.subtitle ?? categoryOf(tx)?.label
function amountClass(tx: Transaction) {
  if (tx.amount > 0 && props.amountColors !== 'none') return 'text-success'
  if (tx.amount < 0 && props.amountColors === 'both') return 'text-error'
  return 'text-on-surface'
}
const actionsOf = (tx: Transaction) => (typeof props.swipeActions === 'function' ? props.swipeActions(tx) : props.swipeActions) ?? []

// --- Virtual window ------------------------------------------------------------------------------------------------

const scroller = ref<HTMLElement | null>(null)
const topSpacer = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewport = ref(0)
const range = useVirtualRange({
  count: () => rows.value.length,
  keyOf: (i) => rows.value[i]!.key,
  estimate: () => props.itemHeight,
  gap: () => 0,
  overscan: () => 6,
  offset: () => scrollTop.value - (topSpacer.value?.offsetTop ?? 0),
  viewport: () => viewport.value,
})
const window_ = computed(() => (props.virtual ? range.range.value : { start: 0, end: rows.value.length }))
const slice = computed(() => rows.value.slice(window_.value.start, window_.value.end))
const padTop = computed(() => (props.virtual ? range.offsets.value[window_.value.start] ?? 0 : 0))
const padBottom = computed(() =>
  props.virtual ? (range.offsets.value[rows.value.length] ?? 0) - (range.offsets.value[window_.value.end] ?? 0) : 0,
)
// The header of the group the view starts in, when its own header row is out of the window: drawn sticky on top
const pinned = computed(() => {
  if (!props.virtual || !props.sticky) return null
  const first = rows.value[Math.min(range.indexAt(Math.max(0, scrollTop.value - (topSpacer.value?.offsetTop ?? 0))), rows.value.length - 1)]
  if (!first) return null
  const headerIndex = rows.value.findIndex((r) => r.kind === 'header' && r.group === first.group)
  return headerIndex >= window_.value.start ? null : first.group
})

function measure() {
  if (!props.virtual || !topSpacer.value) return
  let changed = false
  let el = topSpacer.value.nextElementSibling as HTMLElement | null
  for (let i = window_.value.start; i < window_.value.end && el; i++) {
    while (el && !el.hasAttribute('data-tl-row')) el = el.nextElementSibling as HTMLElement | null
    if (!el) break
    if (range.setSize(rows.value[i]!.key, el.offsetHeight)) changed = true
    el = el.nextElementSibling as HTMLElement | null
  }
  if (changed) range.invalidate()
}
let reached = -1
function checkEnd() {
  const n = rows.value.length
  if (props.virtual && n && window_.value.end >= n - 5 && reached !== props.transactions.length) {
    reached = props.transactions.length
    emit('end-reached')
  }
}
function onScroll() {
  if (!props.virtual) return
  scrollTop.value = scroller.value?.scrollTop ?? 0
  checkEnd()
}
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!props.virtual) return
  viewport.value = scroller.value?.clientHeight ?? 0
  if (typeof ResizeObserver !== 'undefined' && scroller.value) {
    observer = new ResizeObserver(() => {
      viewport.value = scroller.value?.clientHeight ?? 0
      range.reset()
    })
    observer.observe(scroller.value)
  }
  nextTick(() => { measure(); checkEnd() })
})
onUpdated(measure)
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.transactions.length, () => nextTick(checkEnd))

/** Scrolls so a transaction (by id) is in view (virtual or not) */
function scrollToTransaction(id: Transaction['id'], behavior: ScrollBehavior = 'auto') {
  const i = rows.value.findIndex((r) => r.kind === 'tx' && r.tx.id === id)
  if (i < 0) return
  if (props.virtual && scroller.value) {
    const to = range.scrollTarget(i, 'auto', scroller.value.scrollTop, scroller.value.clientHeight, topSpacer.value?.offsetTop ?? 0)
    if (to !== null) scroller.value.scrollTo({ top: to - (to > scroller.value.scrollTop ? 0 : 40), behavior })
  } else {
    scroller.value?.querySelector(`[data-tx-id="${CSS.escape(String(id))}"]`)?.scrollIntoView({ block: 'nearest', behavior })
  }
}
defineExpose({ scrollToTransaction })

const headerClass = 'm3-tl-header flex h-10 items-center justify-between gap-4 px-4 text-title-small'
</script>

<template>
  <div
    ref="scroller"
    class="m3-transaction-list"
    :class="virtual && 'm3-transaction-list--virtual'"
    role="list"
    @scroll.passive="onScroll"
  >
    <template v-if="!transactions.length">
      <div role="none" class="flex flex-col items-center gap-2 px-4 py-10 text-center text-body-large text-on-surface-variant">
        <slot name="empty">
          <MIcon name="receipt_long" :size="32" />
          {{ t.transactionsEmpty }}
        </slot>
      </div>
    </template>

    <div
      v-if="pinned"
      role="none"
      aria-hidden="true"
      :class="[headerClass, 'm3-tl-header--pinned sticky top-0 z-[2] -mb-10']"
    >
      <slot name="header" :group="pinned" :formatted-total="money(pinned.total)">
        <span class="truncate font-medium text-on-surface">{{ pinned.label }}</span>
        <span v-if="showTotals" class="shrink-0 tabular-nums text-on-surface-variant">{{ money(pinned.total) }}</span>
      </slot>
    </div>

    <div v-if="virtual" ref="topSpacer" role="none" aria-hidden="true" :style="{ height: `${padTop}px` }" />

    <template v-for="row in slice" :key="row.key">
      <div
        v-if="row.kind === 'header'"
        data-tl-row
        role="listitem"
        :class="[headerClass, sticky && 'sticky top-0 z-[1]']"
      >
        <slot name="header" :group="row.group" :formatted-total="money(row.group.total)">
          <h3 class="truncate font-medium text-on-surface">{{ row.group.label }}</h3>
          <span v-if="showTotals" class="shrink-0 tabular-nums text-on-surface-variant">
            <span class="sr-only">{{ t.transactionDayTotal }}: </span>{{ money(row.group.total) }}
          </span>
        </slot>
      </div>

      <div v-else data-tl-row role="none" :data-tx-id="row.tx.id">
        <component
          :is="swipeActions ? MSwipeActions : 'div'"
          v-bind="swipeActions ? { actions: actionsOf(row.tx), fullSwipe, group: `m3-tl-${uid}` } : {}"
          @action="(a: SwipeAction, side: SwipeActionsSide) => emit('action', a, row.tx, side)"
        >
          <slot name="item" :transaction="row.tx" :category="categoryOf(row.tx)" :formatted="money(row.tx.amount, row.tx.currency)">
            <MListItem
              :title="row.tx.title"
              :subtitle="subtitleOf(row.tx)"
              :clickable="clickable"
              class="m3-tl-row"
              :class="row.tx.pending && 'm3-tl-row--pending'"
              v-on="clickable ? { click: () => emit('select', row.tx) } : {}"
            >
              <template #leading>
                <slot name="leading" :transaction="row.tx" :category="categoryOf(row.tx)">
                  <span class="flex size-10 shrink-0 items-center justify-center rounded-full" :style="leadingStyle(row.tx)">
                    <MIcon :name="iconOf(row.tx)" :size="24" />
                  </span>
                </slot>
              </template>
              <template #trailing>
                <slot name="trailing" :transaction="row.tx" :formatted="money(row.tx.amount, row.tx.currency)">
                  <span class="flex flex-col items-end">
                    <span class="text-title-small font-medium tabular-nums whitespace-nowrap" :class="[amountClass(row.tx), row.tx.pending && 'opacity-70']">
                      {{ money(row.tx.amount, row.tx.currency) }}
                    </span>
                    <span v-if="row.tx.pending" class="inline-flex items-center gap-0.5 text-label-small text-on-surface-variant">
                      <MIcon name="schedule" :size="14" />{{ t.transactionPending }}
                    </span>
                  </span>
                </slot>
              </template>
            </MListItem>
          </slot>
        </component>
      </div>
    </template>

    <div v-if="virtual" role="none" aria-hidden="true" :style="{ height: `${padBottom}px` }" />
  </div>
</template>

<style>
@layer base {
  .m3-transaction-list {
    display: block;
  }
  .m3-transaction-list--virtual {
    position: relative;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  /* Opaque so rows pass under it; set --m3-transaction-list-header-bg when the list sits on another surface */
  .m3-tl-header {
    background-color: var(--m3-transaction-list-header-bg, var(--color-surface));
  }
}
</style>
