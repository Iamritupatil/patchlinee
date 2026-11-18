import type { Metadata } from "next"
import { Footer } from "@/components/sections/Footer"
import { Nav } from "@/components/sections/Nav"
import pageStyles from "../page.module.css"
import { ConnectGate } from "./ConnectGate"
import styles from "./connect.module.css"

export const metadata: Metadata = {
  title: "Connect your app · Patchlinee",
  description: "Request access, then text Patchlinee once from your phone and paste one prompt into your coding agent.",
}

export default function ConnectPage() {
  return (
    <div className={pageStyles.page}>
      <Nav />
      <main className={pageStyles.main}>
        <section id="connect" className={styles.section}>
          <div className={styles.container}>
            <ConnectGate />
          </div>
        </section>
      </main>
      <Footer />
    </div>
  )
}
