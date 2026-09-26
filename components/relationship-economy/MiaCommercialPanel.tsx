"use client";

import { useState } from "react";
import {
  formatMiaMoney,
  getMiaCommercialSummary,
  getRelationshipTenure,
  type CommercialPeriod,
} from "@/lib/miaRelationshipEconomy";
import { useMiaDemoEconomy } from "./useMiaDemoEconomy";
import styles from "./MiaCommercialPanel.module.css";

export default function MiaCommercialPanel() {
  const { state, ready, error } = useMiaDemoEconomy();
  const [period, setPeriod] = useState<CommercialPeriod>("month");
  const summary = getMiaCommercialSummary(state, period);

  return (
    <section className={styles.panel} aria-labelledby="mia-commercial-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>Private Creator view · demo values</span>
          <h2 id="mia-commercial-title">Mia relationship economy</h2>
          <p>Commercial activity is separate from relationship depth and never changes sentiment.</p>
        </div>
        <div className={styles.period} aria-label="Commercial activity period">
          <button type="button" aria-pressed={period === "month"} onClick={() => setPeriod("month")}>This month</button>
          <button type="button" aria-pressed={period === "all"} onClick={() => setPeriod("all")}>All time</button>
        </div>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.metrics}>
        <article><span>Active subscribers</span><strong>{ready ? summary.activeSubscribers : "—"}</strong><small>Local Mia demo only</small></article>
        <article><span>Subscription status</span><strong className={styles.status}>{ready ? summary.subscriptionStatus : "Checking…"}</strong><small>{summary.subscriptionStartedAt ? `Together here ${getRelationshipTenure(summary.subscriptionStartedAt)}` : "No mock relationship is active"}</small></article>
        <article><span>Gifts / Tips</span><strong>{ready ? summary.giftCount : "—"}</strong><small>{ready ? formatMiaMoney(summary.giftTotalCents) : "Checking local state"}</small></article>
        <article className={styles.total}><span>Total mock spend</span><strong>{ready ? formatMiaMoney(summary.totalMockSpendCents) : "—"}</strong><small>{period === "month" ? "This month" : "All time"} · display-only</small></article>
      </div>
      <div className={styles.privateBottom}>
        <div className={styles.supporter}>
          <span className={styles.eyebrow}>Top supporter · private</span>
          <strong>{ready ? summary.topSupporter?.label ?? "No supporter activity yet" : "Checking…"}</strong>
          {summary.topSupporter && ready && <span>{formatMiaMoney(summary.topSupporter.mockValueCents)} total mock value</span>}
          <small>Creator-only information. No subscriber-facing ranking is shown.</small>
        </div>
        <div className={styles.split}>
          <span className={styles.eyebrow}>Illustrative reference only</span>
          <strong>{formatMiaMoney(summary.referenceCreatorShareCents)} Creator · {formatMiaMoney(summary.referenceJumeShareCents)} JUME</strong>
          <small>80 / 20 example based on one monthly relationship price; not a payout record or configured financial rule.</small>
        </div>
      </div>
      <p className={styles.disclosure}>{summary.billingNotice}</p>
    </section>
  );
}