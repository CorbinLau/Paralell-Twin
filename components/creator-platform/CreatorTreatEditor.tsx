"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "./platform.module.css";

type Treat = { monthlyPriceCents: number; currency: "USD"; invitationCopy: string; ctaCopy: string; active: boolean };
const defaults: Treat = { monthlyPriceCents: 1499, currency: "USD", invitationCopy: "", ctaCopy: "Stay a little closer", active: true };

export default function CreatorTreatEditor() {
  const [treat, setTreat] = useState<Treat>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    void fetch("/api/creator-platform/treat", { cache: "no-store" })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error); setTreat(data.treat); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Creator Treat unavailable."))
      .finally(() => setLoading(false));
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/creator-platform/treat", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(treat),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Creator Treat could not be saved.");
      setNotice("Your monthly price and invitation are saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Creator Treat could not be saved."); }
    finally { setSaving(false); }
  }
  if (loading) return <div className={styles.panel}>Loading Creator Treat…</div>;
  return <div className={styles.stack}>
    <section className={styles.panel}>
      <p className={styles.muted}>Set one recurring Creator Relationship price. This prototype records mock entitlements only; it does not charge anyone.</p>
      <form className={styles.form} onSubmit={save}>
        <label>Monthly relationship price (USD)<input type="number" min="1" max="1000" step="0.01" required
          value={(treat.monthlyPriceCents / 100).toFixed(2)}
          onChange={(e) => setTreat((current) => ({ ...current, monthlyPriceCents: Math.round(Number(e.target.value) * 100) }))} /></label>
        <label>Invitation shown to subscribers<textarea maxLength={240} value={treat.invitationCopy} onChange={(e) => setTreat((current) => ({ ...current, invitationCopy: e.target.value }))} placeholder="Invite them into the relationship in your own words." /></label>
        <label>Button wording<input maxLength={80} required value={treat.ctaCopy} onChange={(e) => setTreat((current) => ({ ...current, ctaCopy: e.target.value }))} /></label>
        <label><span>Offer available</span><select value={String(treat.active)} onChange={(e) => setTreat((current) => ({ ...current, active: e.target.value === "true" }))}><option value="true">Yes</option><option value="false">Not right now</option></select></label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p className={styles.notice} role="status">{notice}</p>
        <button className="button primary" disabled={saving}>{saving ? "Saving…" : "Save monthly price"}</button>
      </form>
    </section>
    <aside className={styles.treat}>
      <div><div className="kicker">Subscriber-facing invitation</div><p>{treat.invitationCopy || "Keep the conversation going and get access to a more private side of my world."}</p><span className={styles.muted}>A mock subscription only. No payment is processed.</span></div>
      <div className={styles.treatPrice}>${(treat.monthlyPriceCents / 100).toFixed(2)} / month</div>
    </aside>
  </div>;
}