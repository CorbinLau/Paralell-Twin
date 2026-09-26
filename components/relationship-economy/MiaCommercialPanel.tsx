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
        <article><span>Subscription</span><strong>{ready ? formatMiaMoney(summary.monthlyPlanValueCents) : "—"}</strong><small>Current mock relationship</small></article>
        <article><span>Gifts</span><strong>{ready ? formatMiaMoney(summary.giftTotalCents) : "—"}</strong><small>{ready ? `${summary.giftCount} ${summary.giftCount === 1 ? "Gift" : "Gifts"}` : "Checking local state"}</small></article>
        <article className={styles.total}><span>Total subscriber spend</span><strong>{ready ? formatMiaMoney(summary.totalMockSpendCents) : "—"}</strong><small>{period === "month" ? "This month" : "All time"} · display-only</small></article>
      </div>
      <div className={styles.privateBottom}>
        <div className={styles.supporter}>
          <span className={styles.eyebrow}>Top supporter · private</span>
          <strong>{ready ? summary.topSupporter?.label ?? "No supporter activity yet" : "Checking…"}</strong>
          {summary.topSupporter && ready && (
            <div className={styles.supporterBreakdown}>
              <span>Total spend: {formatMiaMoney(summary.topSupporter.mockValueCents)}</span>
              <small>Subscription: {formatMiaMoney(summary.monthlyPlanValueCents)} · Gifts: {formatMiaMoney(summary.giftTotalCents)}</small>
            </div>
          )}
          <small>Creator-only information. No subscriber-facing ranking is shown.</small>
        </div>
        <div className={styles.split}>
          <span className={styles.eyebrow}>Subscription split · illustrative only</span>
          <div className={styles.splitDetails}>
            <span>Creator share: <strong>{formatMiaMoney(summary.referenceCreatorShareCents)}</strong></span>
            <span>JUME share: <strong>{formatMiaMoney(summary.referenceJumeShareCents)}</strong></span>
          </div>
          <small>Gift economics are not configured in this prototype. The subscription example is not a payout record.</small>
        </div>
      </div>
      <p className={styles.disclosure}>{summary.billingNotice}</p>
    </section>
  );
}