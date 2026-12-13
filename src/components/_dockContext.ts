// Internal: what MDockLayout gives each _MDockNode of its tree (provide/inject)
import type { Component, InjectionKey } from 'vue'
import type { EditorTab } from './MEditorTabs.vue'
import type { MenuItemData } from '../composables/_menuItemData'
import type { M3Locale } from '../composables/useLocale'

export interface DockContext {
  locale: M3Locale
  tabOf: (panelId: string) => EditorTab
  renderPanel: (panelId: string) => Component
  activate: (groupId: string, panelId: string) => void
  reorderGroup: (groupId: string, tabs: EditorTab[]) => void
  close: (panelId: string) => void
  setRatio: (path: number[], ratio: number) => void
  startDrag: (groupId: string, drag: { tab: EditorTab; x: number; y: number }) => void
  tabActions: (groupId: string, panelId: string) => MenuItemData[]
  toggleMaximize: (groupId: string) => void
  maximized: () => string | null
  reorderable: () => boolean
  minRatio: () => number
}

export const DOCK_CONTEXT: InjectionKey<DockContext> = Symbol('m3-dock')
