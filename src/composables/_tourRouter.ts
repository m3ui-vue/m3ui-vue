import { getCurrentInstance } from 'vue'

/*
 * Internal (not exported from index.ts): what a tour needs of the app's router, without depending on vue-router. The
 * router is the one the app installed (`$router`); without it, plain URLs are compared with the window's.
 */

export type TourRoute = string | Record<string, unknown>

interface ResolvedRoute { path: string; fullPath: string; query?: Record<string, unknown>; hash?: string }
interface RouterLike {
  currentRoute: { value: ResolvedRoute }
  push(to: unknown): Promise<unknown>
  resolve(to: unknown): ResolvedRoute
  isReady?(): Promise<void>
}

export interface TourRouter {
  /** The first navigation is over: until then `path()` is '/' whatever the address says */
  ready(): Promise<unknown>
  /** The page's path: changes when the user goes to another page */
  path(): string
  /** The whole address, to come back to */
  fullPath(): string
  /** Already there. Query parameters the route doesn't mention don't count */
  at(route: TourRoute): boolean
  /** Goes there and waits for the page; false when there's no router to do it */
  push(route: TourRoute): Promise<boolean>
}

export function useTourRouter(): TourRouter {
  const router = getCurrentInstance()?.appContext.config.globalProperties.$router as RouterLike | undefined
  const current = (): ResolvedRoute => {
    if (router) return router.currentRoute.value
    if (typeof location === 'undefined') return { path: '', fullPath: '' }
    return parse(location.href)
  }
  const parse = (url: string): ResolvedRoute => {
    const u = new URL(url, location.href)
    return { path: u.pathname, fullPath: u.pathname + u.search + u.hash, query: Object.fromEntries(u.searchParams), hash: u.hash }
  }
  return {
    ready: async () => { try { await router?.isReady?.() } catch { /* the app handles its failed navigation */ } },
    path: () => current().path,
    fullPath: () => current().fullPath,
    at(route) {
      if (!router && typeof route !== 'string') return false
      let to: ResolvedRoute
      try { to = router ? router.resolve(route) : parse(route as string) } catch { return false }
      const now = current()
      return (
        to.path === now.path &&
        Object.entries(to.query ?? {}).every(([k, v]) => String(now.query?.[k]) === String(v)) &&
        (!to.hash || to.hash === now.hash)
      )
    },
    async push(route) {
      if (!router) return false
      await router.push(route)
      return true
    },
  }
}
