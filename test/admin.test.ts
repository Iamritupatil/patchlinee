import { beforeAll, describe, expect, it } from 'vitest'

// Admin token built at runtime (no secret-looking literals), set before config.ts is parsed.
const TOKEN = ['admin', 'test', 'token', 'long', 'enough'].join('-')
process.env.ADMIN_TOKEN = TOKEN

const { app } = await import('../src/app.js')
const { migrate } = await import('../src/store.js')
const { savePlanRequest } = await import('../src/planRequests.js')

const auth = { authorization: `Bearer ${TOKEN}` }
const ip = (n: number) => ({ 'x-forwarded-for': `10.0.0.${n}` })

describe('admin page', () => {
  beforeAll(migrate)

  it('serves the page and its assets with locked-down headers', async () => {
    const page = await app.request('/admin')
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('Access requests')
    expect(page.headers.get('content-security-policy')).toContain("script-src 'self'")
    expect(page.headers.get('x-frame-options')).toBe('DENY')
    expect(page.headers.get('cache-control')).toBe('no-store')
    expect((await app.request('/admin/admin.js')).headers.get('content-type')).toContain('javascript')
    expect((await app.request('/admin/admin.css')).headers.get('content-type')).toContain('text/css')
  })

  it('never builds HTML from request data (requests come from a public form)', async () => {
    const js = await (await app.request('/admin/admin.js')).text()
    expect(js).not.toContain('innerHTML')
    expect(js).not.toContain('insertAdjacentHTML')
  })

  it('lists and approves requests only with the token', async () => {
    const id = await savePlanRequest({ plan: 'team', email: 'admin-test@example.com' })
    expect((await app.request('/admin/plan-requests')).status).toBe(401)
    const list = await app.request('/admin/plan-requests', { headers: auth })
    expect(list.status).toBe(200)
    const body = (await list.json()) as { requests: { id: string; invite_hash?: string }[] }
    expect(body.requests.some((r) => r.id === id)).toBe(true)
    expect(body.requests.every((r) => r.invite_hash === undefined)).toBe(true)

    const approved = await app.request(`/admin/plan-requests/${id}/approve`, { method: 'POST', headers: auth })
    expect(approved.status).toBe(200)
    expect(((await approved.json()) as { link: string }).link).toContain('/connect?invite=pl_inv_')
    expect((await app.request('/admin/plan-requests/nope/approve', { method: 'POST', headers: auth })).status).toBe(404)
  })

  it('reports why a test email cannot be sent', async () => {
    const res = await app.request('/admin/test-email', { method: 'POST', headers: auth })
    expect(await res.json()).toMatchObject({ ok: false })
  })

  it('locks out an IP after 30 wrong tokens', async () => {
    const wrong = { authorization: 'Bearer wrong', ...ip(7) }
    for (let i = 0; i < 30; i++) expect((await app.request('/admin/plan-requests', { headers: wrong })).status).toBe(401)
    expect((await app.request('/admin/plan-requests', { headers: wrong })).status).toBe(429)
    // The right token still works from that IP.
    expect((await app.request('/admin/plan-requests', { headers: { ...auth, ...ip(7) } })).status).toBe(200)
  })
})
