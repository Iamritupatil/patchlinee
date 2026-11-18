import { beforeAll, describe, expect, it } from 'vitest'
import { app } from '../src/app.js'
import { approveRequest, savePlanRequest } from '../src/planRequests.js'
import { all, migrate, run } from '../src/store.js'

const post = (body: unknown) =>
  app.request('/api/plan-request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

describe('plan requests', () => {
  beforeAll(migrate)

  it('stores a valid request (not emailed when email is not configured)', async () => {
    const res = await post({ plan: 'indie', email: 'dev@example.com', app: 'myapp', note: 'two repos' })
    expect(res.status).toBe(201)
    const rows = await all<{ plan: string; email: string; emailed: number }>('SELECT plan, email, emailed FROM plan_requests')
    expect(rows).toEqual([{ plan: 'indie', email: 'dev@example.com', emailed: 0 }])
  })

  it('rejects a bad email or plan', async () => {
    expect((await post({ plan: 'indie', email: 'nope' })).status).toBe(400)
    expect((await post({ plan: 'gold', email: 'dev@example.com' })).status).toBe(400)
  })

  it('accepts but drops honeypot submissions', async () => {
    const res = await post({ plan: 'team', email: 'bot@example.com', website: 'http://spam.example' })
    expect(res.status).toBe(201)
    const rows = await all('SELECT id FROM plan_requests WHERE email = ?', ['bot@example.com'])
    expect(rows).toHaveLength(0)
  })

  it('keeps the admin list and approval behind the admin token', async () => {
    expect((await app.request('/admin/plan-requests')).status).toBe(401)
    expect((await app.request('/admin/plan-requests/x/approve', { method: 'POST' })).status).toBe(401)
  })

  it('accepts a pay-as-you-go request', async () => {
    expect((await post({ plan: 'payg', email: 'payg@example.com' })).status).toBe(201)
  })
})

describe('invite-only signup', () => {
  beforeAll(migrate)

  const signup = (body: unknown) =>
    app.request('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const approve = async () => {
    const id = await savePlanRequest({ plan: 'indie', email: 'invitee@example.com' })
    const { link } = (await approveRequest(id))!
    return { id, code: new URL(link).searchParams.get('invite')! }
  }

  it('refuses signup without a valid invite', async () => {
    expect((await signup({})).status).toBe(403)
    expect((await signup({ invite: 'pl_inv_madeup' })).status).toBe(403)
  })

  it('lets an invite create exactly one app and links it to the request', async () => {
    const { id, code } = await approve()
    expect((await signup({ invite: code })).status).toBe(201)
    expect((await signup({ invite: code })).status).toBe(403)
    const [row] = await all<{ tenant_id: string | null }>('SELECT tenant_id FROM plan_requests WHERE id = ?', [id])
    expect(row?.tenant_id).toBeTruthy()
  })

  it('refuses an expired invite, and re-approving replaces the old one', async () => {
    const first = await approve()
    await run('UPDATE plan_requests SET invite_expires = ? WHERE id = ?', [Date.now() - 1, first.id])
    expect((await signup({ invite: first.code })).status).toBe(403)

    const { link } = (await approveRequest(first.id))!
    const second = new URL(link).searchParams.get('invite')!
    expect(second).not.toBe(first.code)
    expect((await signup({ invite: first.code })).status).toBe(403)
    expect((await signup({ invite: second })).status).toBe(201)
  })
})
