import { afterEach, describe, expect, it, vi } from 'vitest'
import { __resetAnnouncer, announce } from '../composables/useAnnounce'

const region = (p = 'polite') => document.querySelector<HTMLElement>(`[data-m3-announcer="${p}"]`)

afterEach(() => {
  __resetAnnouncer()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('announce', () => {
  it('creates the region before the text arrives, then fills it', () => {
    vi.useFakeTimers()
    announce('Saved')
    const el = region()!
    expect(el.getAttribute('aria-live')).toBe('polite')
    expect(el.getAttribute('role')).toBe('status')
    expect(el.textContent).toBe('')
    vi.advanceTimersByTime(120)
    expect(el.textContent).toBe('Saved')
  })

  it('assertive goes to its own region, an alert', () => {
    vi.useFakeTimers()
    announce('Offline', { politeness: 'assertive' })
    vi.advanceTimersByTime(120)
    expect(region('assertive')!.getAttribute('role')).toBe('alert')
    expect(region('assertive')!.textContent).toBe('Offline')
    expect(region('polite')).toBeNull()
  })

  it('messages close together: only the last one is read', () => {
    vi.useFakeTimers()
    announce('10')
    vi.advanceTimersByTime(40)
    announce('11')
    vi.advanceTimersByTime(40)
    announce('12')
    expect(region()!.textContent).toBe('')
    vi.advanceTimersByTime(120)
    expect(region()!.textContent).toBe('12')
  })

  it('the same message twice is still a change', () => {
    vi.useFakeTimers()
    announce('Copied')
    vi.advanceTimersByTime(120)
    const first = region()!.textContent
    announce('Copied')
    vi.advanceTimersByTime(120)
    expect(region()!.textContent).not.toBe(first)
    expect(region()!.textContent!.trim()).toBe('Copied')
  })

  it('clearAfter empties it', () => {
    vi.useFakeTimers()
    announce('3 results', { clearAfter: 1000 })
    vi.advanceTimersByTime(120)
    expect(region()!.textContent).toBe('3 results')
    vi.advanceTimersByTime(1000)
    expect(region()!.textContent).toBe('')
  })

  it('goes into the topmost open modal, and back to the body after it closes', () => {
    vi.useFakeTimers()
    const a = document.createElement('div')
    a.setAttribute('aria-modal', 'true')
    const b = a.cloneNode() as HTMLElement
    document.body.append(a, b)
    announce('In the dialog')
    expect(region()!.parentElement).toBe(b)
    b.remove()
    a.remove()
    announce('Back on the page')
    expect(region()!.parentElement).toBe(document.body)
    vi.advanceTimersByTime(120)
    expect(region()!.textContent).toBe('Back on the page')
  })

  it('skips a modal kept in the page while hidden', () => {
    const open = document.createElement('div')
    open.setAttribute('aria-modal', 'true')
    const closed = open.cloneNode() as HTMLElement
    closed.style.display = 'none'
    document.body.append(open, closed)
    announce('Heard')
    expect(region()!.parentElement).toBe(open)
  })

  it('an empty message does nothing', () => {
    announce('')
    expect(region()).toBeNull()
  })
})
