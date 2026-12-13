import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MFileExplorer from '../components/MFileExplorer.vue'
import type { FileEntry } from '../components/MFileExplorer.vue'
import { fileTypeIcon, formatBytes } from '../composables/fileIcons'

const files: FileEntry[] = [
  {
    id: 'src', name: 'src', type: 'folder', modified: new Date(2026, 5, 1), children: [
      { id: 'components', name: 'components', type: 'folder', children: [{ id: 'btn', name: 'Button.vue', type: 'file', size: 2048 }] },
      { id: 'main', name: 'main.ts', type: 'file', size: 512 },
    ],
  },
  { id: 'docs', name: 'docs', type: 'folder', children: [] },
  { id: 'readme', name: 'README.md', type: 'file', size: 4200, modified: new Date(2026, 4, 2) },
  { id: 'logo', name: 'logo.png', type: 'file', size: 120000 },
  { id: 'pkg', name: 'package.json', type: 'file', size: 900 },
]

afterEach(() => { document.body.innerHTML = '' })

function setup(props: Record<string, unknown> = {}) {
  const w: any = mount(MFileExplorer, {
    props: {
      files,
      'onUpdate:selected': (v: unknown) => w.setProps({ selected: v }),
      'onUpdate:path': (v: unknown) => w.setProps({ path: v }),
      ...props,
    },
    attachTo: document.body,
  })
  return w
}
const names = (w: any) => w.findAll('[data-fe-name]').map((n: any) => n.text())
const item = (w: any, id: string) => w.find(`[data-fe-item="${id}"]`)
const list = (w: any) => w.find('[role="listbox"]')

describe('fileIcons', () => {
  it('picks icons by extension and formats sizes', () => {
    expect(fileTypeIcon('photo.JPG').icon).toBe('image')
    expect(fileTypeIcon('App.vue').icon).toBe('code')
    expect(fileTypeIcon('Dockerfile').icon).toBe('deployed_code')
    expect(fileTypeIcon('notes').icon).toBe('draft')
    expect(fileTypeIcon('src', 'folder').icon).toBe('folder')
    expect(formatBytes(512)).toBe('512 byte')
    expect(formatBytes(4200)).toBe('4.2 kB')
    expect(formatBytes(120000)).toBe('120 kB')
  })
})

describe('MFileExplorer', () => {
  it('lists folders first, then files by name', () => {
    const w = setup()
    expect(names(w)).toEqual(['docs', 'src', 'logo.png', 'package.json', 'README.md'])
    expect(item(w, 'readme').find('[data-fe-size]').text()).toBe('4.2 kB')
    expect(item(w, 'src').find('[data-fe-size]').text()).toBe('2 items')
  })

  it('sorts by a column, toggling the direction', async () => {
    const w = setup()
    await w.find('[data-fe-sort="size"]').trigger('click')
    expect(names(w)).toEqual(['docs', 'src', 'package.json', 'README.md', 'logo.png'])
    await w.find('[data-fe-sort="size"]').trigger('click')
    // Ties (the folders, without a size) stay by name
    expect(names(w)).toEqual(['docs', 'src', 'logo.png', 'README.md', 'package.json'])
    expect(w.emitted('update:sort')!.at(-1)).toEqual([{ key: 'size', desc: true }])
  })

  it('selects with click, Ctrl-click and Shift-click', async () => {
    const w = setup()
    await item(w, 'docs').trigger('click')
    expect(w.props('selected')).toEqual(['docs'])
    await item(w, 'logo').trigger('click', { ctrlKey: true })
    expect(w.props('selected')).toEqual(['docs', 'logo'])
    await item(w, 'readme').trigger('click', { shiftKey: true })
    expect(w.props('selected')).toEqual(['logo', 'pkg', 'readme'])
    expect(w.find('[data-fe-status]').text()).toContain('3 selected')
  })

  it('navigates into folders, by breadcrumbs and up', async () => {
    const w = setup()
    await item(w, 'src').trigger('dblclick')
    expect(w.props('path')).toBe('src')
    expect(names(w)).toEqual(['components', 'main.ts'])
    await item(w, 'components').trigger('dblclick')
    expect(w.findAll('[data-fe-crumb]').map((c: any) => c.text())).toEqual(['Files', 'src'])
    await w.findAll('[data-fe-crumb]')[0]!.trigger('click')
    expect(w.props('path')).toBeNull()
    await w.setProps({ path: 'components' })
    await w.find('[data-fe-up]').trigger('click')
    expect(w.props('path')).toBe('src')
  })

  it('opens files and drives everything from the keyboard', async () => {
    const w = setup()
    await list(w).trigger('keydown', { key: 'ArrowDown' })
    expect(w.props('selected')).toEqual(['docs'])
    await list(w).trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    expect(w.props('selected')).toEqual(['docs', 'src'])
    await list(w).trigger('keydown', { key: 'r' })
    expect(w.props('selected')).toEqual(['readme'])
    await list(w).trigger('keydown', { key: 'Enter' })
    expect((w.emitted('open')![0]![0] as FileEntry).id).toBe('readme')
    await list(w).trigger('keydown', { key: 'a', ctrlKey: true })
    expect(w.props('selected')).toHaveLength(5)
    await list(w).trigger('keydown', { key: 'Delete' })
    expect((w.emitted('delete')![0]![0] as FileEntry[]).length).toBe(5)
    await list(w).trigger('keydown', { key: 'Home' })
    await list(w).trigger('keydown', { key: 'ArrowDown' })
    await list(w).trigger('keydown', { key: 'Enter' })
    expect(w.props('path')).toBe('src')
    await list(w).trigger('keydown', { key: 'Backspace' })
    expect(w.props('path')).toBeNull()
  })

  it('renames in place with F2', async () => {
    const w = setup()
    await item(w, 'readme').trigger('click')
    await list(w).trigger('keydown', { key: 'F2' })
    await nextTick()
    const input = w.find('[data-fe-rename]')
    expect((input.element as HTMLInputElement).value).toBe('README.md')
    await input.setValue('GUIDE.md')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('rename')![0]![0]).toMatchObject({ name: 'GUIDE.md' })
    expect(w.find('[data-fe-rename]').exists()).toBe(false)
  })

  it('cancels a rename with Escape', async () => {
    const w = setup()
    w.vm.rename('logo')
    await nextTick()
    await w.find('[data-fe-rename]').trigger('keydown', { key: 'Escape' })
    expect(w.emitted('rename')).toBeUndefined()
  })

  it('emits createFolder and switches view', async () => {
    const w = setup({ path: 'src' })
    await w.find('[data-fe-new-folder]').trigger('click')
    expect(w.emitted('createFolder')![0]).toEqual(['src'])
    await w.find('[data-fe-view]').trigger('click')
    expect(w.emitted('update:view')![0]).toEqual(['grid'])
  })

  it('moves dragged entries onto a folder', async () => {
    const w = setup()
    await item(w, 'readme').trigger('click')
    await item(w, 'logo').trigger('click', { ctrlKey: true })
    const target = item(w, 'docs').element
    const prev = document.elementFromPoint
    document.elementFromPoint = () => target
    try {
      item(w, 'readme').element.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, pointerType: 'mouse', bubbles: true }))
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 30, clientY: 40, pointerType: 'mouse' }))
      await nextTick()
      expect(w.find('[data-fe-ghost]').text()).toContain('2 items')
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 30, clientY: 40, pointerType: 'mouse' }))
    } finally {
      document.elementFromPoint = prev
    }
    const move = w.emitted('move')![0]![0] as { entries: FileEntry[]; target: string }
    expect(move.entries.map((e) => e.id).sort()).toEqual(['logo', 'readme'])
    expect(move.target).toBe('docs')
  })

  it('will not drop a folder into itself', async () => {
    const w = setup()
    const target = item(w, 'src').element
    const prev = document.elementFromPoint
    document.elementFromPoint = () => target
    try {
      item(w, 'src').element.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, pointerType: 'mouse', bubbles: true }))
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 30, clientY: 40, pointerType: 'mouse' }))
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 30, clientY: 40, pointerType: 'mouse' }))
    } finally {
      document.elementFromPoint = prev
    }
    expect(w.emitted('move')).toBeUndefined()
  })

  it('shows the empty folder state', () => {
    const w = setup({ path: 'docs' })
    expect(w.text()).toContain('This folder is empty')
  })
})
