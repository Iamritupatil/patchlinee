// Links of the "Navigation bar" component. "Pricing" points at the code-built Pricing section.
export const navLinks = [
  { label: "How it works", href: "/#how-it-works" },
  { label: "Features", href: "/#features" },
  { label: "Capabilities", href: "/#capabilities" },
  { label: "Security", href: "/#security" },
  { label: "Pricing", href: "/#pricing" },
] as const

export const navActions = {
  secondary: { label: "Live demo", href: "/demo" },
  primary: { label: "Request access", href: "/connect" },
} as const
