// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createSSRApp, h, resolveDirective, withDirectives, type Component, type Directive } from 'vue'
import { renderToString } from 'vue/server-renderer'

// What Nuxt's server sees: no window, no document, no localStorage. The import itself has to work, since
// one bundle carries every module (and its module-level code) whatever the app imports.
vi.stubGlobal('localStorage', undefined)

let lib: typeof import('../index')

beforeAll(async () => {
  expect(typeof window).toBe('undefined')
  expect(typeof document).toBe('undefined')
  lib = await import('../index')
  // Importing the whole library cold (every component through the transform) can pass the default 10s on a busy
  // machine
}, 60_000)

const items = [{ src: 'a.jpg', alt: 'a' }, { src: 'b.jpg', alt: 'b' }]

// Props for components that need some to render at all; everything else gets the generic set below.
const props: Record<string, Record<string, unknown>> = {
  MSuggestionChips: { suggestions: ['Plan a trip'] },
  MToolCallCard: { name: 'search_web' },
  MModelSelector: { models: [{ value: 'a', label: 'Nova', provider: 'Northwind', capabilities: ['vision'], context: 200000 }], modelValue: 'a' },
  MTokenMeter: { limit: 1000, used: 900 },
  MSourceCitation: { source: { title: 'Color roles', url: 'https://m3.material.io' }, index: 1 },
  MSourceList: { sources: [{ title: 'Color roles', url: 'https://m3.material.io' }] },
  MCitedText: { text: 'Roles [1].', sources: [{ title: 'Color roles', url: 'https://m3.material.io' }] },
  MApprovalRequest: { tool: 'read_file', args: { path: 'README.md' } },
  MResponseCompare: { responses: [{ id: 'a', content: 'One' }, { id: 'b', content: 'Two' }], diff: true },
  MConversationTree: { nodes: [{ id: 'a', parentId: null, role: 'user' }, { id: 'b', parentId: 'a' }] },
  MBranchNavigator: { nodes: [{ id: 'a', parentId: null }, { id: 'b', parentId: null }], nodeId: 'a', active: 'a' },
  MTaskExecution: { steps: [{ id: 'a', title: 'Step', status: 'running', startedAt: 0 }] },
  MGitGraph: { commits: [{ hash: 'b', parents: ['a'], message: 'Fix', refs: ['main'] }, { hash: 'a', message: 'Init' }], modelValue: 'a' },
  MHexEditor: { modelValue: new Uint8Array([72, 105, 0, 255]), inspector: true },
  MEditorTabs: { tabs: [{ id: 'a', label: 'a.ts', dirty: true }, { id: 'b', label: 'b.md', pinned: true }], modelValue: 'a' },
  MDockLayout: {
    modelValue: { type: 'split', direction: 'horizontal', children: [{ type: 'group', id: 'g1', panels: ['a'] }, { type: 'group', id: 'g2', panels: ['b'] }] },
    panels: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }],
  },
  MFileExplorer: { files: [{ id: 'f', name: 'src', type: 'folder', children: [{ id: 'x', name: 'x.ts', type: 'file', size: 10 }] }], path: 'f' },
  MDataTable: { columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }] },
  MTable: { columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }] },
  MVirtualTable: { columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }] },
  MTreeTable: { columns: [{ key: 'a', label: 'A' }], rows: [] },
  MTree: { nodes: [{ id: 1, label: 'a' }] },
  MTrackingTimeline: { steps: [{ label: 'Placed' }, { label: 'Delivered' }], current: 0, eta: 0 },
  MSpreadsheet: { modelValue: [[1, '=A1*2']], rows: 5, cols: 3 },
  MFormRenderer: { schema: { fields: [{ type: 'text', name: 'a', label: 'A', required: true }, { type: 'heading', label: 'H' }] }, modelValue: {} },
  MFormBuilder: { modelValue: { fields: [{ type: 'text', name: 'a', label: 'A' }] } },
  MKbd: { keys: 'Ctrl+K' },
  MOrderTicket: { number: 1, createdAt: 0, items: [{ id: 1, name: 'Pizza' }] },
  MSeatMap: { layout: ['ss_ss', 'ss_ss'], modelValue: ['A1'] },
  MCreditCardInput: { modelValue: { number: '4242', expiry: '', cvc: '' } },
  MReceipt: { items: [{ name: 'Coffee', price: 2 }] },
  MProductConfigurator: { groups: [{ key: 's', label: 'Size', options: [{ value: 'm', label: 'M' }] }] },
  MCandlestickChart: { data: [{ time: 0, open: 1, high: 2, low: 0.5, close: 1.5 }] },
  MOrderBook: { bids: [[1, 1]], asks: [[2, 1]] },
  MMortgageCalculator: { modelValue: { price: 100, down: 10, rate: 5, years: 10 } },
  MVitalsChart: { series: [{ key: 'hr', label: 'HR', data: [{ time: 0, value: 70 }] }] },
  MCalendarHeatmap: { data: { '2026-11-20': 3 }, end: '2026-11-21' },
  MMeterGroup: { items: [{ label: 'A', value: 1 }], max: 4 },
  MTreemap: { data: [{ label: 'A', children: [{ label: 'B', value: 2, metric: 1 }] }, { label: 'C', value: 1 }], colorBy: 'metric' },
  MSunburst: { data: [{ label: 'A', children: [{ label: 'B', value: 2 }] }, { label: 'C', value: 1 }] },
  MHeatmap: { data: [[1, 2], [3, null]], xs: ['a', 'b'], ys: ['c', 'd'], totals: true, values: true, modelValue: { x: 'a', y: 'c' } },
  MBudgetBar: { budget: 100, segments: [{ label: 'A', value: 80 }, { label: 'B', value: 40 }] },
  MTransactionList: { transactions: [{ id: 1, date: '2026-11-20', amount: -5, title: 'Coffee' }, { id: 2, date: '2026-11-19T10:00:00', amount: 50, title: 'Refund' }] },
  MCardWallet: { cards: [{ id: 1, number: '4242424242424242', expiry: '04/29' }, { id: 2, brand: 'amex', last4: '0005' }] },
  MSlotPicker: { availability: { '2030-03-04': [{ from: '09:00', to: '10:00' }] }, modelValue: { date: '2030-03-04', time: '09:00' }, timezone: 'UTC' },
  MTypewriter: { text: ['a', 'b'] },
  MPhoneInput: { label: 'Phone', modelValue: '+541123456789' },
  MQuiz: { questions: [{ id: 1, prompt: 'Q', options: ['a', 'b'], answer: 0 }] },
  MCertificate: { recipient: 'Ana' },
  MPasswordMeter: { value: 'abc' },
  MRelativeTime: { value: new Date(0) },
  MResult: { status: 'success', title: 't' },
  MShape: { shape: 'Circle' },
  MSparkline: { data: [3, 1, 4, 1, 5] },
  MSankey: { links: [{ source: 'a', target: 'b', value: 2 }, { source: 'b', target: 'a', value: 1 }] },
  MFunnel: { stages: [{ label: 'A', value: 5, previous: 4 }, { label: 'B', segments: [{ label: 's', value: 2 }] }] },
  MActivityRings: { rings: [{ label: 'A', value: 120, icon: 'bolt' }], legend: 'end', showValue: true },
  MTour: { steps: [{ target: '#x', title: 't' }] },
  MDiffViewer: { original: 'a\nb\nc', modified: 'a\nB\nc\nd' },
  MDashboardGrid: { modelValue: [{ id: 'a', x: 0, y: 0, w: 6, h: 2 }] },
  MInventoryGrid: { modelValue: [{ id: 'a', slot: 0, name: 'A', quantity: 3 }, { id: 'b', slot: 5, w: 2, h: 2 }] },
  MCooldown: { label: 'Fireball', icon: 'bolt', maxCharges: 2, charges: 1, hotkey: 'Q' },
  MShortcutEditor: { commands: [{ id: 'k', label: 'Palette', defaultKeys: 'mod+k' }, { id: 'g', label: 'Inbox', defaultKeys: 'g i', group: 'Go' }] },
  MPipelineViewer: { stages: [{ id: 'b', name: 'Build', jobs: [{ id: 'c', name: 'compile', status: 'running', startedAt: 0, steps: [{ name: 's' }] }] }, { id: 't', name: 'Test', jobs: [{ id: 'u', name: 'unit', status: 'failed', needs: ['c'] }] }], expanded: ['c'] },
  MTestRunner: { tests: [{ id: 'f', name: 'a.test.ts', kind: 'file', children: [{ id: 't', name: 'works', status: 'failed', error: { message: 'x', expected: 'a', actual: 'b' } }] }], selected: 't' },
  MNetworkWaterfall: { entries: [{ id: 1, url: 'https://a.test/', start: 0, timings: { dns: 5, wait: 20, receive: 4 } }], markers: [{ time: 10, label: 'Load' }] },
  MApiRequest: { modelValue: { method: 'POST', url: 'https://a.test/u/:id?q=1', body: { mode: 'json', text: '{}' } } },
  MApiResponse: { status: 200, body: '{"a":1}', headers: { 'content-type': 'application/json', 'set-cookie': 'a=1' } },
  MSkillTree: { nodes: [{ id: 'a', label: 'A', x: 0, y: 0 }, { id: 'b', label: 'B', x: 1, y: 1, requires: ['a'], maxRank: 2 }], modelValue: { a: 1 }, points: 2 },
  MLeaderboard: { entries: [{ id: 1, name: 'Ana', score: 10 }, { id: 2, name: 'Bo', score: 10 }, { id: 3, name: 'Cy', score: 3 }], currentId: 3, podium: true, periods: [{ value: 'w', label: 'Week' }], period: 'w' },
  MQuestTracker: { quests: [{ id: 'q', title: 'Q', objectives: [{ id: 'o', label: 'O', current: 1, target: 3 }, { id: 'p', label: 'P', done: true }], rewards: [{ label: '10 XP' }] }] },
  MDialogueBox: { lines: [{ speaker: 'Mara', text: 'Hi', choices: [{ label: 'Yes', value: 'y' }] }, { text: 'Narration' }] },
  MChessboard: { modelValue: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', lastMove: ['e2', 'e4'] },
  MAchievementCard: { title: 'Wolfbane', progress: 3, target: 10, rarity: 'epic', points: 25 },
  MCharacterStats: { stats: [{ id: 'a', label: 'A', value: 3, bonus: 1 }, { id: 'b', label: 'B', value: 5 }, { id: 'c', label: 'C', value: 7 }], display: 'both', name: 'Wren', level: 3, xp: 20, equipment: [{ slot: 'Weapon', name: 'Bow', rarity: 'rare' }] },
  MEquipmentPanel: { slots: [{ id: 'head', label: 'Head', side: 'start' }, { id: 'main', label: 'Main', side: 'bottom' }], modelValue: { head: { id: 'h', name: 'Helm', rarity: 'rare' } } },
  MQueryField: { fields: [{ key: 'status', options: ['open'] }], modelValue: 'status:open nope:x a', chips: true },
  MTextAnnotator: { text: 'Ana lives here', labels: [{ id: 'per', label: 'Person' }], modelValue: [{ id: 'a', start: 0, end: 3, label: 'per' }], selected: 'a', variant: 'tag' },
  MTransformBox: { modelValue: { x: 10, y: 10, width: 100, height: 80, rotation: 30 }, active: true, bounds: 'parent' },
  MImageAnnotator: { src: 'a.jpg', imageWidth: 800, imageHeight: 600, list: true, rotatable: true, selected: 'b', labels: [{ id: 'l', name: 'L' }], modelValue: [{ id: 'b', type: 'box', label: 'l', x: 0.1, y: 0.1, width: 0.5, height: 0.5, rotation: 20 }, { id: 'p', type: 'polygon', points: [[0, 0], [1, 0], [1, 1]] }, { id: 'q', type: 'point', x: 0.5, y: 0.5 }] },
  MKnob: { modelValue: 30, ticks: [{ value: 0, label: 'Off' }, 50, 100], label: 'Volume' },
  MEqualizer: { modelValue: [{ frequency: 100, gain: 3 }, { frequency: 1000, gain: -2 }], preamp: 0, spectrum: [0.2, 0.8] },
  MFilterBuilder: { fields: [{ key: 'name', label: 'Name' }, { key: 'n', label: 'N', type: 'number' }], modelValue: { id: 'g', combinator: 'and', rules: [{ id: 'r', field: 'n', operator: 'between', value: [1, 2] }] } },
  MCurveEditor: { mode: 'points', modelValue: [{ x: 0, y: 0 }, { x: 1, y: 1 }], showCss: true, preview: true },
  MGradientEditor: { modelValue: { type: 'conic', stops: [{ color: '#ff0000', position: 0 }, { color: '#0000ff', position: 100 }] } },
  MWaveform: { peaks: [0.1, 0.8, 0.4], duration: 3, zoom: 2, trimmable: true, regions: [{ id: 'a', start: 1, end: 2, label: 'A' }], markers: [{ time: 1, label: 'M' }] },
  MKeyframeTimeline: { tracks: [{ id: 'g', label: 'G', children: [{ id: 't', label: 'T', keyframes: [{ id: 'a', time: 0, value: 0, easing: 'ease' }, { id: 'b', time: 1, value: 1 }] }] }, { id: 'c', label: 'C', clips: [{ id: 'd', start: 0, duration: 2, label: 'D' }] }], fps: 24, loop: true, playing: true },
}

// Overlays rendered open, where the open/scroll-lock code runs
const open = ['MDialog', 'MConfirmDialog', 'MBottomSheet', 'MSideSheet', 'MNavigationDrawer', 'MDatePickerModal',
  'MTimePickerModal', 'MColorPickerModal', 'MDateRangePickerModal', 'MLightbox', 'MCommandPalette',
  'MSpotlightSearch', 'MOverlay', 'MLoadingOverlay', 'MWindow', 'MMenu', 'MSnackbar', 'MNavigationRail']

async function render(component: Component, componentProps: Record<string, unknown>, options?: object) {
  const app = createSSRApp({ render: () => h(component, componentProps, { default: () => 'x' }) })
  if (options) app.use(lib.createM3UI(options))
  return renderToString(app)
}

describe('SSR', () => {
  it('renders every component without a DOM', async () => {
    const failed: string[] = []
    const names = Object.keys(lib).filter((k) => /^M[A-Z]/.test(k))
    expect(names.length).toBeGreaterThan(100)
    for (const name of names) {
      try {
        await render((lib as Record<string, Component>)[name]!, props[name] ?? { modelValue: '', label: 'x', items: [], options: [] })
      } catch (e) {
        failed.push(`${name}: ${(e as Error).message}`)
      }
    }
    expect(failed).toEqual([])
    // The whole library in one test: past the default 5s on a busy machine
  }, 30_000)

  it.each(open)('renders %s open', async (name) => {
    const html = await render((lib as Record<string, Component>)[name]!, { modelValue: true, open: true, items, title: 't', message: 'm' })
    expect(typeof html).toBe('string')
  })

  // mode="auto" asks the window, which the server doesn't have: it renders the compact (dialog) choice, or the one its
  // initialState viewport gives
  it.each(['MSelect', 'MMultiSelect', 'MAutocomplete', 'MMultiAutocomplete', 'MCascader', 'MTreeSelect', 'MDatePicker',
    'MDateRangePicker', 'MTimePicker', 'MColorPicker'])('renders %s with mode="auto"', async (name) => {
    const base = { label: 'x', mode: 'auto', options: [], items: [] }
    const value = name === 'MDateRangePicker' ? { start: null, end: null } : name.startsWith('MMulti') ? [] : null
    for (const options of [undefined, { initialState: { viewport: { width: 1280, height: 800 } } }]) {
      const html = await render((lib as Record<string, Component>)[name]!, { ...base, modelValue: value }, options)
      expect(html).toContain('x')
    }
  })

  // Mounted open, the date dialogs load their value in setup, so the server renders the chosen month and date
  // (onBeforeMount doesn't run on the server: it rendered today's month and the client its value, a hydration mismatch)
  it.each([
    ['MDatePickerModal', { modelValue: '2026-10-19' }, 'October 2026'],
    ['MDateRangePickerModal', { modelValue: { start: '2026-10-19', end: '2026-10-22' } }, 'October 2026'],
  ])('renders %s mounted open with its value', async (name, value, month) => {
    const app = createSSRApp({ render: () => h((lib as Record<string, Component>)[name]!, { ...value, show: true, locale: 'en-US' }) })
    const ctx: { teleports?: Record<string, string> } = {}
    const html = (await renderToString(app, ctx)) + Object.values(ctx.teleports ?? {}).join('')
    expect(html).toContain(month)
    expect(html).toContain('Oct 19')
  })

  // Components living in their own entry (heavy optional peers)
  it.each([
    ['chart', 'MChart', { type: 'bar', data: { labels: ['a'], datasets: [{ data: [1] }] } }],
    ['code-editor', 'MCodeEditor', { modelValue: 'x' }],
    ['code-editor', 'MJsonEditor', { modelValue: '{}' }],
    ['markdown', 'MMarkdown', { source: '# hi' }],
    ['rich-text-editor', 'MRichTextEditor', { modelValue: '<p>x</p>' }],
    ['terminal', 'MTerminal', {}],
    ['qrcode', 'MQRCode', { value: 'x' }],
    ['barcode', 'MBarcode', { value: '123456' }],
    // The empty container: MapLibre only loads in the browser
    ['map', 'MMap', { mapStyle: 'https://tiles.test/style.json' }],
  ] as const)('renders %s/%s', async (entry, name, componentProps) => {
    const mod = await import(`../${entry}.ts`)
    await expect(render(mod[name], componentProps)).resolves.toBeTypeOf('string')
  })

  it.each([
    {},
    { palette: 'red' },
    { palette: 'red', persistPalette: false },
    { seed: '#6750a4' },
    { contrast: 'high' },
    { themeColor: 'surface' },
    { locale: { close: 'Cerrar' } },
    { customPalettes: [{ id: 'mine', label: 'Mine', seed: '#ff0000' }] },
  ])('installs createM3UI(%o)', async (options) => {
    await expect(render(lib.MButton, {}, options)).resolves.toContain('button')
  })

  it('places a drawer by createM3UI({ dir }): the server has no page to read the direction from', async () => {
    const props = { modelValue: true, modal: false, sections: [{ items: [{ value: 'a', label: 'A', icon: 'home' }] }] }
    expect(await render(lib.MNavigationDrawer, props, {})).toContain('data-side="left"')
    expect(await render(lib.MNavigationDrawer, props, { dir: 'rtl' })).toContain('data-side="right"')
  })

  it('applies the app locale', async () => {
    expect(await render(lib.MPagination, { modelValue: 1, total: 50 }, { locale: lib.defaultLocale })).toBeTruthy()
  })

  describe('initialState', () => {
    // What a component renders from the composables, server-side
    async function state(options: object) {
      const app = createSSRApp({
        setup() {
          const { theme } = lib.useTheme()
          const { palette, contrast, activeContrast } = lib.useColorPalette()
          return () => h('p', `${theme.value} ${palette.value} ${contrast.value} ${activeContrast.value}`)
        },
      })
      app.use(lib.createM3UI(options))
      return (await renderToString(app)).replace(/<\/?p>/g, '')
    }

    it('reports the user\'s choice on the server', async () => {
      expect(await state({ initialState: { theme: 'dark', palette: 'blue', contrast: 'high' } })).toBe('dark blue high high')
    })

    it('falls back to the plugin\'s defaults, like a first visit', async () => {
      expect(await state({ palette: 'red', contrast: 'medium', initialState: {} })).toBe('system red medium medium')
      expect(await state({ seed: '#6750a4', initialState: {} })).toBe('system seed standard standard')
    })

    it('resolves system contrast to standard (the server can\'t know the OS preference)', async () => {
      expect(await state({ initialState: { contrast: 'system' } })).toBe('system purple system standard')
    })

    it('lets persistPalette: false win over the stored choice', async () => {
      expect(await state({ palette: 'red', contrast: 'high', persistPalette: false, initialState: { palette: 'blue', contrast: 'medium' } }))
        .toBe('system red high high')
    })

    it('ignores invalid values (cookies are user input)', async () => {
      expect(await state({ initialState: { theme: 'pink', contrast: 'max' } as object })).toBe('system purple standard standard')
    })

    it('renders the adaptive layouts for the given viewport', async () => {
      const suite = (options: object) => render(lib.MNavigationSuite, { modelValue: 'a', items: [{ value: 'a', label: 'A', icon: 'home' }] }, options)
      // A desktop window: a rail beside the content (a row), and nothing else
      const desktop = await suite({ initialState: { viewport: { width: 1280, height: 800 } } })
      expect(desktop).toMatch(/^<div class="[^"]*flex-row/)
      expect(desktop).not.toContain('m3-suite-bar')
      // None known (or an invalid one): every navigation 'auto' could pick, for CSS to choose before hydration
      for (const options of [{ initialState: {} }, { initialState: { viewport: { width: -1, height: 800 } } }]) {
        const html = await suite(options)
        expect(html).toMatch(/^<div class="[^"]*m3-suite-guess/)
        expect(html).toContain('m3-suite-rail')
        expect(html).toContain('m3-suite-bar-medium')
      }
    })

    it('renders every navigation when the viewport is only a guess (first visit in Safari, Firefox)', async () => {
      const items = [{ value: 'a', label: 'A', icon: 'home' }]
      const guessed = lib.viewportFromHeaders({ 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15' })
      expect(guessed).toMatchObject({ width: 1280, guessed: true })
      const html = await render(lib.MNavigationSuite, { modelValue: 'a', items }, { initialState: { viewport: guessed } })
      expect(html).toMatch(/^<div class="[^"]*m3-suite-guess/)
      for (const cls of ['m3-suite-rail', 'm3-suite-bar"', 'm3-suite-bar-medium']) expect(html).toContain(cls)
      // A forced layout doesn't depend on the size: just that one
      const forced = await render(lib.MNavigationSuite, { modelValue: 'a', items, layout: 'rail' }, { initialState: { viewport: guessed } })
      expect(forced).not.toContain('m3-suite-guess')
      // The cookie (a real size) isn't a guess
      expect(lib.viewportFromHeaders({ cookie: 'm3-viewport=500x900' })).toEqual({ width: 500, height: 900 })
    })

    it('reports the viewport through useWindowSizeClass()', async () => {
      const app = createSSRApp({
        setup() {
          const { widthClass, heightClass } = lib.useWindowSizeClass()
          return () => h('p', `${widthClass.value} ${heightClass.value}`)
        },
      })
      app.use(lib.createM3UI({ initialState: { viewport: { width: 1280, height: 800 } } }))
      expect(await renderToString(app)).toBe('<p>large medium</p>')
    })

    it('reports a phone viewport through useDevice()', async () => {
      const render = async (width?: number) => {
        const app = createSSRApp({ setup: () => { const { isMobile } = lib.useDevice(); return () => h('p', String(isMobile.value)) } })
        app.use(lib.createM3UI(width ? { initialState: { viewport: { width, height: 800 } } } : {}))
        return renderToString(app)
      }
      expect(await render(390)).toBe('<p>true</p>')
      expect(await render(1280)).toBe('<p>false</p>')
      expect(await render()).toBe('<p>false</p>')
    })

    it('without it, keeps reporting the module defaults', async () => {
      expect(await state({ palette: 'red' })).toBe('system purple standard standard')
    })
  })

  it.each(['useTheme','useColorPalette', 'useDevice', 'useLocale', 'useWindowSizeClass', 'useToast', 'useNotification'] as const)(
    '%s() works in setup', async (name) => {
      const app = createSSRApp({
        setup() {
          ;(lib[name] as () => unknown)()
          return () => h('div')
        },
      })
      await expect(renderToString(app)).resolves.toBe('<div></div>')
    },
  )

  it('renders every directive, with the markers the CSS needs already in the HTML', async () => {
    const d = (name: string) => resolveDirective(name) as Directive
    const app = createSSRApp({
      render: () => h('div', [
        withDirectives(h('p', { id: 'skeleton' }, 'Ada'), [[d('skeleton'), true]]),
        withDirectives(h('p', { id: 'ring' }), [[d('focus-ring'), { within: true }]]),
        withDirectives(h('p', { id: 'layer' }), [[d('state-layer'), { dragged: true }]]),
        withDirectives(h('p'), [[d('ripple')], [d('reveal')], [d('tooltip'), 'Hi'], [d('scroll-elevation')], [d('long-press'), () => {}], [d('swipe'), () => {}], [d('click-outside'), () => {}], [d('sparkle')]]),
      ]),
    })
    app.use(lib.createM3UI())
    const html = await renderToString(app)
    expect(html).toContain('<p id="skeleton" data-m3-skeleton="pulse" aria-busy="true">Ada</p>')
    expect(html).toContain('data-m3-focus-ring="within"')
    expect(html).toContain('data-m3-state-layer="dragged"')
  })
})

describe('MLink on the server', () => {
  it('tells absolute links to the site itself from external ones with initialState.host', async () => {
    const render = (host?: string) => renderToString(createSSRApp({
      render: () => [
        h(lib.MLink, { href: 'https://example.com/docs' }, () => 'own'),
        h(lib.MLink, { href: 'https://other.org/' }, () => 'other'),
      ],
    }).use(lib.createM3UI({ initialState: { host } })))
    const withHost = await render('example.com')
    expect(withHost.match(/target="_blank"/g)?.length).toBe(1)
    expect(withHost).toMatch(/href="https:\/\/other\.org\/"[^>]*target="_blank"|target="_blank"[^>]*href="https:\/\/other\.org\/"/)
    expect((await render()).match(/target="_blank"/g)?.length).toBe(2)
  })
})

