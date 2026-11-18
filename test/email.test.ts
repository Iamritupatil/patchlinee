import { beforeAll, describe, expect, it, vi } from 'vitest'

// Configure Zoho SMTP before config.ts is parsed (built at runtime: no secret-looking literals).
const sendMail = vi.hoisted(() => {
  process.env.SMTP_USER = 'team@example.com'
  process.env.SMTP_PASS = ['app', 'pass', 'word'].join('-')
  process.env.PLAN_REQUEST_TO = 'team@example.com'
  return vi.fn(async (_mail: { to: string; text: string }) => ({ messageId: 'x' }))
})
vi.mock('nodemailer', () => ({ createTransport: vi.fn(() => ({ sendMail })) }))

const { approveRequest, emailTeam, savePlanRequest } = await import('../src/planRequests.js')
const { all, migrate } = await import('../src/store.js')

describe('email via Zoho SMTP', () => {
  beforeAll(migrate)

  it('emails the team about a request, from the Zoho mailbox, reply-to the requester', async () => {
    const input = { plan: 'payg' as const, email: 'dev@example.com' }
    const id = await savePlanRequest(input)
    expect(await emailTeam(id, input)).toBe(true)
    expect(sendMail).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: 'Patchlinee <team@example.com>', to: 'team@example.com', replyTo: 'dev@example.com' }),
    )
    const [row] = await all<{ emailed: number }>('SELECT emailed FROM plan_requests WHERE id = ?', [id])
    expect(row?.emailed).toBe(1)
  })

  it('emails the invite link to the requester on approval', async () => {
    const id = await savePlanRequest({ plan: 'indie', email: 'customer@example.com' })
    const result = await approveRequest(id)
    expect(result?.emailed).toBe(true)
    const last = sendMail.mock.lastCall![0]
    expect(last.to).toBe('customer@example.com')
    expect(last.text).toContain(result!.link)
  })

  it('reports a failed send instead of throwing', async () => {
    sendMail.mockRejectedValueOnce(new Error('535 auth failed'))
    const input = { plan: 'team' as const, email: 'dev@example.com' }
    expect(await emailTeam(await savePlanRequest(input), input)).toBe(false)
  })
})
