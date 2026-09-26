"use client";

import { useEffect, useState } from "react";
import type { PresenceLabInspection } from "@/lib/presenceLabScenarios";
import RelationshipLifecycleReview from "./RelationshipLifecycleReview";
import modeStyles from "./PresenceLabModes.module.css";
import styles from "./PresenceLab.module.css";

export default function PresenceLab({ className }: { className?: string }) {
  const [items, setItems] = useState<PresenceLabInspection[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"scenarios" | "lifecycle">("scenarios");
  useEffect(() => {
    fetch("/api/dev/presence-lab", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Presence Lab unavailable.");
        setItems(data.scenarios);
        setSelected(data.scenarios[0]?.scenario.id ?? "");
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Presence Lab unavailable."));
  }, []);
  const item = items.find((entry) => entry.scenario.id === selected) ?? items[0];
  if (error) return <main className={`${className ?? ""} ${styles.root}`}><p role="alert">{error}</p></main>;
  return (
    <main className={`${className ?? ""} ${styles.root}`}>
      <header className={styles.header}>
        <div><p className={styles.eyebrow}>Internal testing · Development only</p><h1>Presence Lab</h1><p>{mode === "scenarios" ? "Inspect deterministic continuity, timing, modality, and safety decisions without saving or sending anything." : "Review five stateful Relationship Presence lifecycle fixtures without touching database state or sending messages."}</p></div>
        <aside className={styles.notice}>{mode === "scenarios" ? "Read-only fixtures. Provider calls: 0. No media is real or delivered." : "Manual review only. Local in-memory fixtures. Provider calls: 0."}</aside>
      </header>
      <nav className={modeStyles.modeToggle} aria-label="Presence Lab views">
        <button type="button" aria-pressed={mode === "scenarios"} onClick={() => setMode("scenarios")}>Presence scenarios A–L</button>
        <button type="button" aria-pressed={mode === "lifecycle"} onClick={() => setMode("lifecycle")}>Relationship lifecycle review</button>
      </nav>
      {mode === "lifecycle" ? <RelationshipLifecycleReview /> : (
        <div className={styles.layout}>
          <nav className={styles.sidebar} aria-label="Presence scenarios">
            <h2>Scenarios</h2>
            {items.map((entry) => <button className={entry.scenario.id === selected ? styles.selected : ""} aria-pressed={entry.scenario.id === selected} key={entry.scenario.id} type="button" onClick={() => setSelected(entry.scenario.id)}><strong>{entry.scenario.label}</strong><span>{entry.scenario.title}</span></button>)}
          </nav>
          {item ? <Inspection item={item} /> : <section className={styles.empty}>Loading deterministic fixtures…</section>}
        </div>
      )}
    </main>
  );
}

function Inspection({ item }: { item: PresenceLabInspection }) {
  const { scenario, memories, openLoops, recurringContexts, subscriberInteractionFingerprint: fingerprint, crossRelationshipPrior, crossCreatorPriorEnabled, permissions, eligibleMedia, recentHistory, pulse, orchestrator, authority, chatReplyPreview, chatReplySource, finalDeliveryPreview, relationshipRhythm } = item;
  return <section className={styles.inspection} aria-labelledby="presence-scenario-title">
    <header><p className={styles.eyebrow}>Selected scenario</p><h2 id="presence-scenario-title">{scenario.title}</h2><p>{scenario.subscriberMessage}</p></header>
    <div className={styles.result}><div><span>Presence Pulse</span><strong className={pulse.decision === "SEND" ? styles.send : styles.noSend}>{pulse.decision}</strong><small>{pulse.reason}</small></div><div><span>Orchestrator</span><strong>{orchestrator.modality}</strong><small>{orchestrator.reason}</small></div><div><span>Authority</span><strong>{authority.status}</strong><small>{authority.summary}</small></div></div>
    <section className={styles.preview}>
      <span className={styles.eyebrow}>Preview only · Nothing is sent</span>
      <p><strong>Proactive result:</strong> {orchestrator.modality}. {finalDeliveryPreview}</p>
      {chatReplyPreview
        ? <p><strong>Normal chat reply from the existing {chatReplySource} path:</strong> {chatReplyPreview}</p>
        : <p><strong>Normal chat preview:</strong> No scenario-specific reply is available in the existing deterministic path; the shared fallback is omitted. No provider was called.</p>}
      {orchestrator.voiceProvenance && <small>Voice provenance: {orchestrator.voiceProvenance === "SYNTHETIC_TWIN" ? "Synthetic Twin voice" : "Creator-recorded voice"}; no audio was generated.</small>}
    </section>
    <div className={styles.grid}>
      <InspectionBlock title="Relationship memory"><JsonList items={memories.map((memory) => `${memory.type}: ${memory.safeSummary}`)} empty="None extracted" /></InspectionBlock>
      <InspectionBlock title="Open loops"><JsonList items={openLoops.map((loop) => `${loop.normalizedKey}${loop.dueAt ? ` · due ${loop.dueAt}` : ""}`)} empty="None" /></InspectionBlock>
      <InspectionBlock title="Recurring context"><JsonList items={recurringContexts.map((context) => `${context.recurrenceKey ?? context.normalizedKey} · evidence ${context.confidence}`)} empty="None" /></InspectionBlock>
      <InspectionBlock title="Subscriber interaction aggregates"><JsonList items={[`Text: ${JSON.stringify(fingerprint.textLength.values)}`, `Modality: ${JSON.stringify(fingerprint.modality.values)}`, `Provenance: ${fingerprint.textLength.provenance.join(", ") || "None"}`]} empty="None" /></InspectionBlock>
      <InspectionBlock title="Creator permissions"><JsonList items={Object.entries(permissions).map(([key, value]) => `${key}: ${value ? "permitted" : "not permitted"}`)} empty="None" /></InspectionBlock>
       <InspectionBlock title="Media fixtures"><JsonList items={eligibleMedia.map((asset) => `${asset.id} · ${asset.mediaType} · ${asset.scope} · ${asset.eligibility.reason} · ${asset.fixtureStatus}`)} empty="No fixtures" /></InspectionBlock>
      <InspectionBlock title="Recent presence history"><JsonList items={recentHistory} empty="None" /></InspectionBlock>
       <InspectionBlock title="Relationship rhythm · synthetic fixture">
         <JsonList
           items={relationshipRhythm ? [
             `Fixture status: ${relationshipRhythm.fixtureStatus}`,
             `Delivered Twin Presence: ${relationshipRhythm.priorPresence.id} · ${relationshipRhythm.priorPresence.occurredAt}`,
             `HUMAN_APPEARANCE: ${relationshipRhythm.humanAppearance.id} · human-authored Creator message · linked to ${relationshipRhythm.humanAppearance.linkedPresenceId}`,
             ...(relationshipRhythm.subscriberResponse
               ? [`Subscriber response afterward: ${relationshipRhythm.subscriberResponse.id} · ${relationshipRhythm.subscriberResponse.occurredAt}`]
               : []),
             `Twin response created from HUMAN_APPEARANCE: ${relationshipRhythm.twinResponseCreated ? "yes" : "no"}`,
           ] : []}
           empty="No synthetic rhythm fixture for this scenario"
         />
       </InspectionBlock>
       <InspectionBlock title="Cross-Creator prior"><JsonList items={crossRelationshipPrior ? [`Sharing enabled: ${crossCreatorPriorEnabled ? "yes" : "no"}`, crossRelationshipPrior.summary, `Share class: ${crossRelationshipPrior.shareClass}`] : []} empty="Not applicable" /></InspectionBlock>
    </div>
  </section>;
}

function InspectionBlock({ title, children }: { title: string; children: React.ReactNode }) { return <section className={styles.block}><h3>{title}</h3>{children}</section>; }
function JsonList({ items, empty }: { items: string[]; empty: string }) { return items.length ? <ul>{items.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</ul> : <p className={styles.muted}>{empty}</p>; }