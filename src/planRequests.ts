// Access requests from the site. Patchline is invite-only: every "Connect" goes through a request,
// we set the plan up by hand (no payment gateway yet), then approve it, which emails a single-use invite link.
// The requester's email is kept on purpose (we reply to it), but it never goes into logs.
import { randomUUID } from 'node:crypto'
import { createTransport, type Transporter } from 'nodemailer'
import { z } from 'zod'
import { config } from './config.js'
import { newToken, sha256 } from './crypto.js'
import { errMsg, log } from './log.js'
import { scrub } from './scrub.js'
import { all, one, run } from './store.js'

export const PLANS = ['payg', 'indie', 'team', 'custom'] as const
export type Plan = (typeof PLANS)[number]

const PLAN_LABEL: Record<Plan, string> = {
  payg: 'Pay as you go ($1.50 per fix)',
  indie: 'Indie ($29/mo)',
  team: 'Team ($99/mo)',
  custom: 'Custom',
}

const INVITE_PREFIX = 'pl_inv_'
const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000

export const PlanRequest = z.object({
  plan: z.enum(PLANS),
  email: z.email().max(200),
  app: z.string().trim().max(120).optional(),
  note: z.string().trim().max(1000).optional(),
  /** Honeypot: hidden on the site. People leave it empty; bots fill it. */
  website: z.string().max(200).optional(),
})
export type PlanRequestInput = z.infer<typeof PlanRequest>

export const InviteCode = z.string().startsWith(INVITE_PREFIX).max(100)

export type PlanRequestRow = {
  id: string
  plan: Plan
  email: string
  app: string | null
  note: string | null
  created_at: number
  emailed: number
  approved_at: number | null
  invite_expires: number | null
  invite_used_at: number | null
  tenant_id: string | null
}

export async function savePlanRequest(input: PlanRequestInput): Promise<string> {
  const id = randomUUID()
  await run('INSERT INTO plan_requests (id, plan, email, app, note, created_at, emailed) VALUES (?, ?, ?, ?, ?, ?, 0)', [
    id,
    input.plan,
    input.email,
    input.app || null,
    input.note || null,
    Date.now(),
  ])
  return id
}

type Email = { to: string; replyTo?: string; subject: string; text: string }

// One SMTP connection setup per process, created on first use.
let smtp: Transporter | undefined
const smtpTransport = () =>
  (smtp ??= createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    requireTLS: config.SMTP_PORT !== 465, // never send the password before STARTTLS
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  }))

/** Zoho (SMTP) requires the From address to be the signed-in mailbox. */
const smtpFrom = () => `Patchlinee <${config.SMTP_USER}>`

async function sendViaSmtp(msg: Email) {
  await smtpTransport().sendMail({ from: smtpFrom(), to: msg.to, replyTo: msg.replyTo, subject: msg.subject, text: msg.text })
}

async function sendViaResend(msg: Email) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${config.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: config.PLAN_REQUEST_FROM,
      to: [msg.to],
      ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
      subject: msg.subject,
      text: msg.text,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`resend ${res.status}`)
}

export type SendResult = { ok: true; via: 'smtp' | 'resend' } | { ok: false; via: 'smtp' | 'resend' | null; error: string }

/** Sends one plain-text email (Zoho SMTP, else Resend). Never throws; the error is scrubbed (no addresses). */
export async function trySendEmail(msg: Email, ref: string): Promise<SendResult> {
  const via = config.SMTP_USER && config.SMTP_PASS ? 'smtp' : config.RESEND_API_KEY ? 'resend' : null
  if (!via) {
    log.warn('email not sent: no SMTP_USER/SMTP_PASS or RESEND_API_KEY', { ref })
    return { ok: false, via, error: 'Email is not set up: add SMTP_USER and SMTP_PASS (Zoho) on Maritime.' }
  }
  try {
    await (via === 'smtp' ? sendViaSmtp(msg) : sendViaResend(msg))
    return { ok: true, via }
  } catch (err) {
    // nodemailer puts the server's reply (e.g. "535 Authentication Failed") in the message.
    const error = scrub(errMsg(err)).slice(0, 300)
    log.error('email failed', { ref, via, err: error })
    return { ok: false, via, error }
  }
}

export const sendEmail = async (msg: Email, ref: string) => (await trySendEmail(msg, ref)).ok

/** Admin "Send test email": proves the Zoho login works, and shows the server's reply when it doesn't. */
export function sendTestEmail(): Promise<SendResult> {
  if (!config.PLAN_REQUEST_TO) return Promise.resolve({ ok: false, via: null, error: 'PLAN_REQUEST_TO is not set on Maritime.' })
  return trySendEmail(
    {
      to: config.PLAN_REQUEST_TO,
      subject: 'Patchlinee test email',
      text: 'Email works. Access requests and invite links will be sent from this mailbox.',
    },
    'test-email',
  )
}

/** Emails the team. The request is already saved, so a failed email loses nothing (see /admin/plan-requests). */
export async function emailTeam(id: string, input: PlanRequestInput): Promise<boolean> {
  if (!config.PLAN_REQUEST_TO) {
    log.warn('plan request not emailed: PLAN_REQUEST_TO missing', { id })
    return false
  }
  const sent = await sendEmail(
    {
      to: config.PLAN_REQUEST_TO,
      replyTo: input.email,
      subject: `Patchline access request: ${PLAN_LABEL[input.plan]}`,
      text: [
        `New access request: ${PLAN_LABEL[input.plan]}`,
        '',
        `Email: ${input.email}`,
        `App: ${input.app || '-'}`,
        `Note: ${input.note || '-'}`,
        '',
        `Request id: ${id}`,
        'Reply to this email to answer the customer directly.',
        `Approve (emails them a connect link): POST ${config.PUBLIC_URL}/admin/plan-requests/${id}/approve`,
      ].join('\n'),
    },
    id,
  )
  if (sent) await run('UPDATE plan_requests SET emailed = 1 WHERE id = ?', [id])
  return sent
}

export const inviteLink = (code: string) => `${config.SITE_URL}/connect?invite=${encodeURIComponent(code)}`

/**
 * Approves a request: issues a fresh single-use invite (any earlier one stops working) and emails the link.
 * Returns the link too, so the team can send it by hand when email isn't set up.
 */
export async function approveRequest(id: string): Promise<{ link: string; expiresAt: number; emailed: boolean } | null> {
  const req = await one<PlanRequestRow>('SELECT * FROM plan_requests WHERE id = ?', [id])
  if (!req) return null
  const code = newToken(INVITE_PREFIX, 18)
  const expiresAt = Date.now() + INVITE_TTL_MS
  await run(
    'UPDATE plan_requests SET approved_at = ?, invite_hash = ?, invite_expires = ?, invite_used_at = NULL WHERE id = ?',
    [Date.now(), sha256(code), expiresAt, id],
  )
  const link = inviteLink(code)
  const emailed = await sendEmail(
    {
      to: req.email,
      replyTo: config.PLAN_REQUEST_TO,
      subject: 'Your Patchline access is ready',
      text: [
        'You’re in.',
        '',
        `Plan: ${PLAN_LABEL[req.plan]}`,
        '',
        'Open this link on your computer to connect your app. It takes about two minutes:',
        link,
        '',
        'The link works once and expires in 14 days. Reply to this email if you have any questions.',
      ].join('\n'),
    },
    id,
  )
  log.info('access approved', { id, plan: req.plan, emailed })
  return { link, expiresAt, emailed }
}

/** Uses up an invite. Atomic, so two tabs racing the same link get one app. Returns the request id or null. */
export async function redeemInvite(code: string): Promise<string | null> {
  const row = await one<{ id: string }>(
    'UPDATE plan_requests SET invite_used_at = ? WHERE invite_hash = ? AND invite_used_at IS NULL AND invite_expires > ? RETURNING id',
    [Date.now(), sha256(code), Date.now()],
  )
  return row?.id ?? null
}

export const linkTenant = (requestId: string, tenantId: string) =>
  run('UPDATE plan_requests SET tenant_id = ? WHERE id = ?', [tenantId, requestId])

/** Admin list. Invite hashes stay in the DB. */
export const listPlanRequests = (limit = 100) =>
  all<PlanRequestRow>(
    `SELECT id, plan, email, app, note, created_at, emailed, approved_at, invite_expires, invite_used_at, tenant_id
     FROM plan_requests ORDER BY created_at DESC LIMIT ?`,
    [limit],
  )
