import { z } from 'zod'

const optional = z.string().trim().min(1).optional().catch(undefined)

const Env = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(8080),
    PUBLIC_URL: z.url().default('http://localhost:8080'),
    CORS_ORIGINS: z.string().default('http://localhost:3000'),
    DATABASE_URL: z.string().default('file:./data/patchline.db'),
    DATABASE_AUTH_TOKEN: optional,
    ADMIN_TOKEN: z.string().min(24).optional().catch(undefined),
    KEIKI_BASE_URL: z.url().default('https://onkeiki.com'),
    KEIKI_API_KEY: optional,
    KEIKI_AGENT_ID: optional,
    KEIKI_WEBHOOK_SECRET: optional,
    KEIKI_JOIN_LINK: optional,
    KEIKI_JOIN_CODE: optional,
    KEIKI_SMS_NUMBER: optional,
    SKILLS_SOURCE: z.string().default('Iamritupatil/patchline'),
    KEIKI_DEBUG: z.stringbool().default(false),
    ANTHROPIC_API_KEY: optional,
    // Access requests and invite emails. Zoho Mail over SMTP when SMTP_USER + SMTP_PASS are set, else Resend.
    // SMTP_HOST: smtp.zoho.in for India-hosted Zoho accounts (mail.zoho.in), smtp.zoho.com otherwise.
    SMTP_HOST: z.string().default('smtp.zoho.in'),
    // 587 (STARTTLS): Maritime times out on 465.
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: optional,
    /** Zoho app-specific password (Zoho Mail → Security → App passwords), not the login password. */
    SMTP_PASS: optional,
    RESEND_API_KEY: optional,
    PLAN_REQUEST_TO: z.email().optional().catch(undefined),
    PLAN_REQUEST_FROM: z.string().default('Patchline <onboarding@resend.dev>'),
    // Access is invite-only: /api/signup needs an invite from an approved request. Set false only for local dev.
    INVITE_REQUIRED: z.stringbool().default(true),
    /** The marketing site, for invite links (`${SITE_URL}/connect?invite=...`). */
    SITE_URL: z.url().default('http://localhost:3000'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return
    // KEIKI_WEBHOOK_SECRET is not required to boot: without it, /keiki/tools refuses every call (503).
    for (const key of ['KEIKI_API_KEY', 'KEIKI_AGENT_ID', 'ADMIN_TOKEN'] as const) {
      if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required in production' })
    }
  })

export const config = Env.parse(process.env)
export const isProd = config.NODE_ENV === 'production'
export const corsOrigins = config.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
