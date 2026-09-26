"use client";

import { useEffect, useState, type FormEvent } from "react";
import { formatRelationshipProfilePrice } from "@/lib/relationshipProfile";
import CreatorPromotionsWorkspace from "./CreatorPromotionsWorkspace";
import styles from "./platform.module.css";

type Treat = {
  monthlyPriceCents: number;
  currency: "USD";
  invitationCopy: string;
  ctaCopy: string;
  active: boolean;
};

const defaults: Treat = {
  monthlyPriceCents: 1499,
  currency: "USD",
  invitationCopy: "",
  ctaCopy: "Stay a little closer",
  active: true,
};
const invitationIdeas = [
  {
    invitation: "I’m saving up for a better ring light. Come a little closer and I’ll share what I’m making.",
    cta: "Help with the glow",
  },
  {
    invitation: "Keep my iced-latte habit alive and I’ll let you stay for the everyday bits.",
    cta: "Coffee’s on me",
  },
  {
    invitation: "A little more of my work-in-progress, my routines, and the things I don’t post everywhere.",
    cta: "Stay a little closer",
  },
];

export default function CreatorTreatEditor() {
  const [treat, setTreat] = useState<Treat>(defaults);
  const [ideaIndex, setIdeaIndex] = useState(0);
  const [treatSaveVersion, setTreatSaveVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void fetch("/api/creator-platform/treat", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Creator Treat unavailable.");
        setTreat(data.treat);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Creator Treat unavailable."))
      .finally(() => setLoading(false));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/creator-platform/treat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(treat),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Creator Treat could not be saved.");
      if (!data.treat) throw new Error("The Treat saved, but its latest state could not be loaded. Refresh and try again.");
      setTreat(data.treat as Treat);
      setTreatSaveVersion((version) => version + 1);
      setNotice("Your price and invitation are saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Creator Treat could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function useIdea() {
    const idea = invitationIdeas[ideaIndex];
    setTreat((current) => ({ ...current, invitationCopy: idea.invitation, ctaCopy: idea.cta }));
  }

  if (loading) return <div className={styles.panel}>Loading your Creator Treat…</div>;

  return (
    <div className={styles.stack}>
      <section className={styles.panel}>
        <p className={styles.muted}>
          Set one monthly relationship offer. You choose the price, invitation, and whether it is available. This prototype records mock entitlements only; it does not charge anyone.
        </p>
        <form className={styles.form} onSubmit={save}>
          <label>
            Monthly price (USD)
            <input
              type="number"
              min="1"
              max="1000"
              step="0.01"
              required
              value={(treat.monthlyPriceCents / 100).toFixed(2)}
              onChange={(event) => setTreat((current) => ({
                ...current,
                monthlyPriceCents: Math.round(Number(event.target.value) * 100),
              }))}
            />
          </label>
          <label>
            Your invitation
            <textarea
              maxLength={240}
              value={treat.invitationCopy}
              onChange={(event) => setTreat((current) => ({ ...current, invitationCopy: event.target.value }))}
              placeholder="Invite someone into the relationship in your own words."
            />
          </label>
          <label>
            Words on the button
            <input
              maxLength={80}
              required
              value={treat.ctaCopy}
              onChange={(event) => setTreat((current) => ({ ...current, ctaCopy: event.target.value }))}
              placeholder="Stay a little closer"
            />
          </label>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={treat.active}
              onChange={(event) => setTreat((current) => ({ ...current, active: event.target.checked }))}
            />
            <span>
              <strong>Accept new subscribers</strong>
              <small>Turn this off to pause the offer. Existing access is unchanged.</small>
            </span>
          </label>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          <button className="button primary" disabled={saving}>{saving ? "Saving…" : "Save my Creator Treat"}</button>
        </form>
      </section>

      <section className={styles.ideaCard} aria-labelledby="invitation-ideas-heading">
        <div className="kicker">Starting ideas</div>
        <h2 id="invitation-ideas-heading">Borrow a starting point, then make it yours.</h2>
        <p className={styles.muted}>These examples are written by the product team. They are not generated from your profile, identity, or private data.</p>
        <blockquote>{invitationIdeas[ideaIndex].invitation}</blockquote>
        <div className={styles.actions}>
          <button type="button" className="button secondary" onClick={useIdea}>Use this idea</button>
          <button type="button" className="button secondary" onClick={() => setIdeaIndex((index) => (index + 1) % invitationIdeas.length)}>Another idea</button>
        </div>
      </section>

      <aside className={styles.treatPreview} aria-label="Subscriber-facing preview">
        <div className="kicker">How your invitation appears</div>
        <h2>Creator Treat</h2>
        <p>{treat.invitationCopy || "Your invitation will appear here in your own words."}</p>
        <div className={styles.treatPreviewFooter}>
          <strong>{formatRelationshipProfilePrice(treat.monthlyPriceCents, treat.currency)} <span>/ month</span></strong>
          <button type="button" className="button primary" disabled={!treat.active}>{treat.ctaCopy}</button>
        </div>
        <p className={styles.muted}>Renews monthly · Cancel anytime</p>
        {!treat.active && <p className={styles.muted}>This offer is paused for new subscribers.</p>}
      </aside>
      <CreatorPromotionsWorkspace treatSaveVersion={treatSaveVersion} />
    </div>
  );
}