"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

type Dashboard = {
  creator?: { display_name: string; slug: string } | null;
  summary?: Record<string, number | string>;
  topSupporters?: Array<{ subscriber_id: string; display_name: string; subscription_cents: number | string; gift_cents: number | string; total_cents: number | string }>;
  contentDemand?: Array<{
    theme: string;
    mediaType: "PHOTO" | "VIDEO";
    requestCount: number;
    uniqueRelationshipCount: number;
    lastRequestedAt: string;
  }>;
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

function AudienceDemandSection({ contentDemand }: { contentDemand: Dashboard["contentDemand"] }) {
  return (
    <section className={styles.panel} aria-labelledby="audience-demand-title">
      <div className="kicker">Audience insight</div>
      <h2 id="audience-demand-title">Audience demand</h2>
      <p className={styles.muted}>
        Anonymous themes people looked for when JUME could not find a matching moment. Use them as a cue for what to create next—not a request, promise, or automatic delivery.
      </p>
      {!contentDemand?.length ? (
        <div className={styles.empty}>No unmet content demand yet.</div>
      ) : (
        <div className={styles.cards}>
          {contentDemand.map((item) => (
            <div
              className={styles.stat}
              key={`${item.theme}-${item.mediaType}`}
            >
              <span>
                {item.theme} · {item.mediaType === "VIDEO" ? "Video" : "Photo"}
              </span>
              <strong>{item.uniqueRelationshipCount}</strong>
              <small>
                {item.uniqueRelationshipCount === 1
                  ? "person looked for this recently"
                  : "people looked for this recently"}
              </small>
            </div>
          ))}
        </div>
      )}
      <div className={styles.actions}>
        <Link className="button primary" href="/creator/content">
          Open Media Library
        </Link>
        <Link className="button secondary" href="/creator/personas">
          Explore Twin personas
        </Link>
      </div>
    </section>
  );
}

export default function CreatorPlatformHome({ summaryOnly = false }: { summaryOnly?: boolean } = {}) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void fetch("/api/creator-platform/dashboard", { cache: "no-store" })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Creator dashboard unavailable."); setData(result); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Creator dashboard unavailable."));
  }, []);
  if (error && summaryOnly) {
    return <section className={styles.panel} aria-label="Relationship economy">
      <h2>Your relationship economy</h2>
      <p className={styles.error} role="alert">{error}</p>
    </section>;
  }
  if (error) return <section className={styles.panel}><p className={styles.error}>{error}</p><p className={styles.muted}>Creator tools are available after the account is verified and linked to a Creator profile.</p><Link className="button primary" href="/creator/apply">Apply to become a Creator</Link></section>;
  if (!data) return <div className={styles.panel}>{summaryOnly ? "Loading Audience Demand…" : "Loading your Creator space…"}</div>;
  const summary = data.summary ?? {};
  const currency = String(summary.currency ?? "USD");
  if (summaryOnly) {
    return (
      <div className={styles.stack}>
        <AudienceDemandSection contentDemand={data.contentDemand} />
        <section className={styles.panel} aria-label="Relationship economy">
          <div className="kicker">Private Creator overview</div>
          <h2>Your relationship economy</h2>
          <p className={styles.muted}>Development prototype values for your Creator account. These are not payouts or accounting.</p>
          <div className={styles.cards}>
            <div className={styles.stat}><span>Active subscribers</span><strong>{summary.active_subscribers ?? 0}</strong></div>
            <div className={styles.stat}><span>Monthly subscription value</span><strong>{money(summary.subscription_value_cents, currency)}</strong></div>
            <div className={styles.stat}><span>Gift value</span><strong>{money(summary.gift_value_cents, currency)}</strong></div>
            <div className={styles.stat}><span>Total mock subscriber spend</span><strong>{money(summary.total_value_cents, currency)}</strong></div>
          </div>
          <p className={styles.muted}>
            {data.topSupporters?.[0]
              ? `Private top supporter: ${data.topSupporters[0].display_name} · ${money(data.topSupporters[0].total_cents, currency)} in mock value.`
              : "No private top supporter activity yet."}
          </p>
          <div className={styles.actions}>
            <Link className="button primary" href="/creator/content">Open Media Library</Link>
            <Link className="button secondary" href="/creator/platform">Private commercial details</Link>
          </div>
        </section>
      </div>
    );
  }
  return <div className={styles.stack}>
    <AudienceDemandSection contentDemand={data.contentDemand} />
    <section className={styles.panel}><h2>Your relationship economy</h2>
      <p>{data.creator?.display_name ? `Private prototype summary for ${data.creator.display_name}.` : "A private summary of your Creator activity."}</p>
      <div className={styles.cards}>
        <div className={styles.stat}><span>Active subscribers</span><strong>{summary.active_subscribers ?? 0}</strong></div>
        <div className={styles.stat}><span>Monthly subscription value</span><strong>{money(summary.subscription_value_cents, currency)}</strong></div>
        <div className={styles.stat}><span>Mock Gift value</span><strong>{money(summary.gift_value_cents, currency)}</strong></div>
        <div className={styles.stat}><span>Total mock subscriber spend</span><strong>{money(summary.total_value_cents, currency)}</strong></div>
      </div>
      <p className={styles.muted}>Commercial information is private to your Creator account. These are development prototype values, not payouts or accounting.</p>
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
