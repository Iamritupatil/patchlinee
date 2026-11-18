import { CreditCard } from "lucide-react"
import { Tag } from "@/components/ui/Tag"
import { PricingPlans } from "./pricing/PricingPlans"
import styles from "./Pricing.module.css"

// Pricing section (Framer's own Pricing section is hidden, so this one is built in code).
export function Pricing() {
  return (
    <section id="pricing" className={styles.pricing}>
      <div className={styles.contentContainer}>
        <div className={styles.content}>
          <div className={styles.headingTag}>
            <Tag title="Pricing" icon={CreditCard} />
            <div className={styles.headingDescription}>
              <h2 className={`t-h2 ${styles.heading}`}>Cheaper than one bad night on call.</h2>
              <p className={`t-body1 ${styles.description}`}>
                Pay per fix, or pick a monthly plan once Patchlinee is fixing enough to be worth it. Every plan starts with a quick request.
              </p>
            </div>
          </div>
          <PricingPlans />
        </div>
      </div>
    </section>
  )
}
