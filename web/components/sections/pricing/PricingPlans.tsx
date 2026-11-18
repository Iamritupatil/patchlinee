"use client"

import { Check } from "lucide-react"
import { useRef, useState } from "react"
import type { RequestedPlan } from "@/lib/patchline-api"
import { PLANS } from "./plans"
import { RequestForm } from "./RequestForm"
import styles from "../Pricing.module.css"

// Every plan goes through a request: Patchlinee is invite-only, and approved requests get a connect link by email.
export function PricingPlans() {
  const [plan, setPlan] = useState<RequestedPlan>("payg")
  const [open, setOpen] = useState(false)
  // Remount the form on each card click so a sent request can be followed by another.
  const [formKey, setFormKey] = useState(0)
  const formRef = useRef<HTMLDivElement>(null)

  const choose = (p: RequestedPlan) => {
    setPlan(p)
    setOpen(true)
    setFormKey((k) => k + 1)
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }))
  }

  return (
    <>
      <div className={styles.grid}>
        {PLANS.map((p) => (
          <div key={p.id} className={`${styles.card} ${p.highlight ? styles.cardHighlight : ""}`}>
            {p.highlight && <span className={`t-label ${styles.badge}`}>Most popular</span>}
            <div className={styles.cardTop}>
              <h3 className="t-h4">{p.name}</h3>
              <p className={`t-body3 ${styles.blurb}`}>{p.blurb}</p>
              <p className={styles.priceRow}>
                <span className={`t-h2 ${styles.price}`}>{p.price}</span>
                <span className="t-body3">{p.period}</span>
              </p>
            </div>
            <ul className={styles.features}>
              {p.features.map((f) => (
                <li key={f} className="t-body3">
                  <Check size={16} strokeWidth={2} aria-hidden className={styles.check} />
                  {f}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => choose(p.id)} className={`${styles.cta} ${p.highlight ? "" : styles.ctaSecondary}`}>
              <span className="t-button">Request {p.name}</span>
            </button>
          </div>
        ))}
      </div>

      <p className={`t-body3 ${styles.custom}`}>
        Need more repos or incidents?{" "}
        <button type="button" className={styles.linkButton} onClick={() => choose("custom")}>
          Ask for a custom plan
        </button>
      </p>

      <div ref={formRef} className={styles.requestWrap}>
        {open && <RequestForm key={formKey} plan={plan} onPlanChange={setPlan} />}
      </div>
    </>
  )
}
