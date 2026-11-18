// Pricing plans. Keep in sync with the cost model (unit economics sheet) and src/planRequests.ts.
export type PlanId = "payg" | "indie" | "team"

export type Plan = {
  id: PlanId
  name: string
  price: string
  period: string
  blurb: string
  features: string[]
  highlight?: boolean
}

export const OVERAGE = "$1.50 per extra fix incident"

export const PLANS: Plan[] = [
  {
    id: "payg",
    name: "Pay as you go",
    price: "$1.50",
    period: "per fix incident",
    blurb: "No monthly fee. Pay only when Patchlinee fixes something.",
    features: ["1 repo", "No monthly fee", "Two tested fixes per incident", "50 info alerts a month", "Alerts on iMessage and WhatsApp"],
  },
  {
    id: "indie",
    name: "Indie",
    price: "$29",
    period: "per month",
    blurb: "For solo builders shipping real apps.",
    features: ["3 repos", "25 fix incidents a month", "500 info alerts + daily digest", "Ask anything by text", OVERAGE],
    highlight: true,
  },
  {
    id: "team",
    name: "Team",
    price: "$99",
    period: "per month",
    blurb: "For small teams who share on-call.",
    features: ["10 repos", "75 fix incidents a month", "3,000 info alerts + daily digest", "Several phones that can approve and ship", OVERAGE],
  },
]
