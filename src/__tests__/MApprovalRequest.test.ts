import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MApprovalRequest from '../components/MApprovalRequest.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

const buttons = (w: ReturnType<typeof mount>) => Object.fromEntries(w.findAll('button').map((b) => [b.text(), b]))

describe('MApprovalRequest', () => {
  it('asks with the tool, risk and arguments, and approves', async () => {
    const w = mount(MApprovalRequest, { props: { tool: 'delete_branch', risk: 'high', args: { branch: 'old-ui' } } })
    expect(w.text()).toContain('Allow delete_branch?')
    expect(w.text()).toContain('High risk')
    expect(w.attributes('data-risk')).toBe('high')
    expect(w.text()).toContain('branch')
    await buttons(w)['Approve']!.trigger('click')
    expect(w.emitted('update:status')![0]).toEqual(['approved'])
    expect(w.emitted('approve')![0]).toEqual([{ branch: 'old-ui' }])
  })

  it('denies and always-allows', async () => {
    const w = mount(MApprovalRequest, { props: { tool: 'read_file', args: 'README.md' } })
    await buttons(w)['Deny']!.trigger('click')
    expect(w.emitted('deny')).toHaveLength(1)
    await buttons(w)['Always allow']!.trigger('click')
    expect(w.emitted('always')![0]).toEqual(['README.md'])
    expect(w.emitted('update:status')!.map((e) => e[0])).toEqual(['denied', 'always'])
  })

  it('shows the outcome once decided', async () => {
    const w = mount(MApprovalRequest, { props: { tool: 'x', status: 'denied' } })
    expect(w.text()).toContain('Denied')
    expect(w.attributes('data-status')).toBe('denied')
  })

  it('edits the arguments as JSON, blocks invalid JSON, approves with the edit', async () => {
    const w = mount(MApprovalRequest, { props: { tool: 'send_email', args: { to: 'ana@m3ui.dev' }, editable: true } })
    await w.findAll('button').find((b) => b.text().includes('Edit arguments'))!.trigger('click')
    const ta = w.find('textarea')
    expect(JSON.parse((ta.element as HTMLTextAreaElement).value)).toEqual({ to: 'ana@m3ui.dev' })
    await ta.setValue('{ "to": ')
    expect(w.text()).toContain('Not valid JSON')
    expect(buttons(w)['Approve']!.attributes('disabled')).toBeDefined()
    await ta.setValue('{ "to": "leo@m3ui.dev" }')
    await buttons(w)['Approve']!.trigger('click')
    expect(w.emitted('approve')![0]).toEqual([{ to: 'leo@m3ui.dev' }])
  })
})
