"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

type Dashboard = {
  creator?: { display_name: string; slug: string } | null;
  summary?: Record<string, number | string>;
  topSupporters?: Array<{ subscriber_id: string; display_name: string; subscription_cents: number | string; gift_cents: number | string; total_cents: number | string }>;
  recentActivity?: Array<{
    activity_type: string;
    subscriber_name: string;
    amount_cents: number | string;
    currency: string;
    occurred_at: string;
    gift_label?: string | null;
    relationship_id?: string | null;
    source_surface?: string | null;
    campaign_slug_snapshot?: string | null;
  }>;
};
function money(value: number | string | undefined, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(value ?? 0) / 100);
}
function sourceLabel(value: string | null | undefined) {
  switch (value) {
    case "relationship_home": return "Relationship Home";
    case "creator_profile": return "Creator profile";
    case "creator_preview/dev": return "Creator Preview (dev)";
    case "campaign": return "Campaign";
    default: return "Not recorded";
  }
}

export default function CreatorPlatformHome() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void fetch("/api/creator-platform/dashboard", { cache: "no-store" })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Creator dashboard unavailable."); setData(result); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Creator dashboard unavailable."));
  }, []);
  if (error) return <section className={styles.panel}><p className={styles.error}>{error}</p><p className={styles.muted}>Creator tools are available after the account is verified and linked to a Creator profile.</p><Link className="button primary" href="/creator/apply">Apply to become a Creator</Link></section>;
  if (!data) return <div className={styles.panel}>Loading your Creator space…</div>;
  const summary = data.summary ?? {};
  const currency = String(summary.currency ?? "USD");
  return <div className={styles.stack}>
    <section className={styles.panel}><h2>{data.creator?.display_name ?? "Your Creator space"}</h2>
      <p>Set up your human Creator identity, choose what to share, and preview it before publication.</p>
      <div className={styles.cards}>
        <div className={styles.stat}><span>Active subscribers</span><strong>{summary.active_subscribers ?? 0}</strong></div>
        <div className={styles.stat}><span>Monthly subscription value</span><strong>{money(summary.subscription_value_cents, currency)}</strong></div>
        <div className={styles.stat}><span>Mock Gift value</span><strong>{money(summary.gift_value_cents, currency)}</strong></div>
        <div className={styles.stat}><span>Total mock subscriber spend</span><strong>{money(summary.total_value_cents, currency)}</strong></div>
      </div>
      <p className={styles.muted}>Commercial information is private to your Creator account. These are prototype values, not payouts or accounting.</p>
      <div className={styles.actions}>
        <Link className="button primary" href="/creator/profile">Edit your profile</Link>
        <Link className="button secondary" href="/creator/content">Manage your content</Link>
        <Link className="button secondary" href="/creator/treat">Set your monthly Treat</Link>
      </div>
    </section>
    <section className={styles.panel}><h2>Private top supporters</h2>
      {!data.topSupporters?.length ? <div className={styles.empty}>No mock commercial activity yet.</div> :
        <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Subscriber</th><th>Subscription</th><th>Gifts</th><th>Total</th></tr></thead><tbody>
          {data.topSupporters.map((item) => <tr key={item.subscriber_id}><td>{item.display_name}</td><td>{money(item.subscription_cents)}</td><td>{money(item.gift_cents)}</td><td>{money(item.total_cents)}</td></tr>)}
        </tbody></table></div>}
    </section>
    <section className={styles.panel}><h2>Recent activity</h2>
      {!data.recentActivity?.length ? <div className={styles.empty}>Mock subscriptions and Gifts will appear here.</div> :
         <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Activity</th><th>Subscriber</th><th>Gift / relationship</th><th>Value</th><th>Source</th><th>Date</th></tr></thead><tbody>
          {data.recentActivity.map((item, index) => <tr key={`${item.activity_type}-${item.occurred_at}-${index}`}>
            <td>{item.activity_type === "GIFT" ? "Mock Gift" : "Mock subscription"}</td>
            <td>{item.subscriber_name}</td>
            <td>{item.activity_type === "GIFT"
              ? <>{item.gift_label || "Gift"}<small>{item.relationship_id ? `Relationship ${item.relationship_id}` : "No relationship linked"}</small></>
              : "—"}</td>
            <td>{money(item.amount_cents, item.currency)}</td>
            <td>{item.activity_type === "GIFT"
              ? <>{sourceLabel(item.source_surface)}{item.campaign_slug_snapshot && <small>Campaign: {item.campaign_slug_snapshot}</small>}</>
              : "—"}</td>
            <td>{new Date(item.occurred_at).toLocaleDateString()}</td>
          </tr>)}
        </tbody></table></div>}
      <p className={styles.muted}>Spending does not change relationship depth, sentiment, Creator intent, or Twin behavior.</p>
    </section>
  </div>;
}