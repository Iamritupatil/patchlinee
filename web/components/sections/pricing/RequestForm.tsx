"use client"

import { useState, type FormEvent } from "react"
import { requestPlan, type RequestedPlan } from "@/lib/patchline-api"
import styles from "../Pricing.module.css"

type State = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; email: string } | { kind: "error"; message: string }

export const PLAN_NAMES: Record<RequestedPlan, string> = {
  payg: "Pay as you go",
  indie: "Indie",
  team: "Team",
  custom: "Custom",
}

/** Request access form, shared by the pricing section and the connect page. Patchlinee is invite-only. */
export function RequestForm({ plan, onPlanChange }: { plan: RequestedPlan; onPlanChange: (p: RequestedPlan) => void }) {
  const [state, setState] = useState<State>({ kind: "idle" })

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const email = String(data.get("email") ?? "").trim()
    setState({ kind: "sending" })
    try {
      await requestPlan({
        plan,
        email,
        app: String(data.get("app") ?? "").trim() || undefined,
        note: String(data.get("note") ?? "").trim() || undefined,
        website: String(data.get("website") ?? "") || undefined,
      })
      setState({ kind: "sent", email })
    } catch (err) {
      setState({ kind: "error", message: err instanceof Error ? err.message : "Something went wrong. Try again." })
    }
  }

  return (
    <div className={styles.request}>
      {state.kind === "sent" ? (
        <div className={styles.sent} role="status">
          <h3 className="t-h4">Request sent.</h3>
          <p className="t-body2">
            We’ll email {state.email} to set up your {PLAN_NAMES[plan]} plan, usually within one business day. The email
            has a private link to connect your app.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className={styles.form}>
          <h3 className="t-h4">Request access</h3>
          <p className="t-body3">
            Patchlinee is invite-only for now. Pick a plan and we’ll set it up with you by email. There’s no card to enter.
          </p>

          <label className={styles.field}>
            <span className="t-label">Plan</span>
            <select value={plan} onChange={(e) => onPlanChange(e.target.value as RequestedPlan)} className={styles.input}>
              <option value="payg">Pay as you go, $1.50 per fix</option>
              <option value="indie">Indie, $29 a month</option>
              <option value="team">Team, $99 a month</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          <label className={styles.field}>
            <span className="t-label">Email</span>
            <input name="email" type="email" required maxLength={200} autoComplete="email" placeholder="you@company.com" className={styles.input} />
          </label>
          <label className={styles.field}>
            <span className="t-label">App or website (optional)</span>
            <input name="app" maxLength={120} placeholder="myapp.com" className={styles.input} />
          </label>
          <label className={styles.field}>
            <span className="t-label">Anything we should know? (optional)</span>
            <textarea name="note" maxLength={1000} rows={3} placeholder="Number of repos, team size, questions" className={styles.input} />
          </label>
          {/* Honeypot: hidden from people, filled by bots. */}
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className={styles.honeypot} />

          {state.kind === "error" && (
            <p className={`t-body3 ${styles.error}`} role="alert">
              {state.message}
            </p>
          )}
          <button type="submit" disabled={state.kind === "sending"} className={styles.cta}>
            <span className="t-button">{state.kind === "sending" ? "Sending…" : "Request access"}</span>
          </button>
        </form>
      )}
    </div>
  )
}
