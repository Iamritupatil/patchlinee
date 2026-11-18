"use client"

import { KeyRound, Plug } from "lucide-react"
import { useEffect, useState } from "react"
import { Connect, hasSession } from "@/components/sections/connect/Connect"
import { RequestForm } from "@/components/sections/pricing/RequestForm"
import { RippleLoader } from "@/components/ui/Loaders"
import { Tag } from "@/components/ui/Tag"
import type { RequestedPlan } from "@/lib/patchline-api"
import styles from "./connect.module.css"

type Mode = { kind: "loading" } | { kind: "request" } | { kind: "connect"; invite: string | null }

/**
 * Patchlinee is invite-only. Without an invite link (or a setup already started in this tab) visitors see the
 * request form; approved requests get `/connect?invite=...` by email, which runs the two-step setup.
 */
export function ConnectGate() {
  const [mode, setMode] = useState<Mode>({ kind: "loading" })
  const [plan, setPlan] = useState<RequestedPlan>("payg")

  useEffect(() => {
    const invite = new URLSearchParams(window.location.search).get("invite")
    if (invite || hasSession()) setMode({ kind: "connect", invite })
    else setMode({ kind: "request" })
  }, [])

  if (mode.kind === "loading") return <RippleLoader size={32} />

  if (mode.kind === "request") {
    return (
      <>
        <div className={styles.heading}>
          <Tag title="Request access" icon={KeyRound} />
          <h1 className={`t-h2 ${styles.title}`}>Request access to Patchlinee.</h1>
          <p className={`t-body1 ${styles.lead}`}>
            Patchlinee is invite-only for now. Pick a plan and tell us about your app. We’ll email you a private link to
            connect it, usually within one business day.
          </p>
        </div>
        <div className={styles.requestWrap}>
          <RequestForm plan={plan} onPlanChange={setPlan} />
          <p className={`t-body3 ${styles.hint}`}>Already approved? Open the link from your email to connect your app.</p>
        </div>
      </>
    )
  }

  return (
    <>
      <div className={styles.heading}>
        <Tag title="Connect" icon={Plug} />
        <h1 className={`t-h2 ${styles.title}`}>Connect your app in two minutes.</h1>
        <p className={`t-body1 ${styles.lead}`}>
          Text Patchlinee once from your phone, then paste one prompt into your coding agent. That’s the whole setup.
        </p>
      </div>
      <Connect invite={mode.invite} />
    </>
  )
}
