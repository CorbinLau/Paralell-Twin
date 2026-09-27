"use client";

import { useEffect, useState } from "react";
import {
  presenceCheckInLabel,
  presenceRhythmLabel,
  presenceRhythmOptions,
  presenceSupportingCopy,
} from "@/lib/creatorPresencePresentation";
import styles from "./PresenceControls.module.css";

type Settings = {
  proactivePresenceEnabled: boolean; intensity: "QUIET" | "NORMAL" | "CLOSE";
  quietWindows: { start: string; end: string }[]; timezoneName: string;
  flirtingPermitted: boolean; suggestiveMediaPermitted: boolean; syntheticVoicePermitted: boolean;
};
type Media = {
  id: string; media_type: string; internal_description: string; intensity: string;
  twin_delivery_allowed: boolean; reuse_allowed: boolean; subscriber_scope: string;
  relationship_stage: string | null; subscriber_id: string | null; active: boolean;
};
type EligibleSubscriber = { id: string; display_name: string };

const initial: Settings = { proactivePresenceEnabled: false, intensity: "NORMAL", quietWindows: [], timezoneName: "UTC", flirtingPermitted: false, suggestiveMediaPermitted: false, syntheticVoicePermitted: false };

export default function PresenceControls() {
  const [settings, setSettings] = useState(initial);
  const [media, setMedia] = useState<Media[]>([]);
  const [eligibleSubscribers, setEligibleSubscribers] = useState<EligibleSubscriber[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingMediaId, setSavingMediaId] = useState("");
  const [quietStart, setQuietStart] = useState("22:00");
  const [quietEnd, setQuietEnd] = useState("07:00");
  useEffect(() => { void fetch("/api/creator/presence", { cache: "no-store" }).then(async (r) => {
    if (!r.ok) throw new Error("Presence settings could not be loaded.");
    const data = await r.json(); setSettings({ ...initial, ...data.settings }); setMedia(Array.isArray(data.media) ? data.media : []); setEligibleSubscribers(Array.isArray(data.eligibleSubscribers) ? data.eligibleSubscribers : []);
  }).catch((e) => setError(e.message)); }, []);
  function set<K extends keyof Settings>(key: K, value: Settings[K]) { setSettings((old) => ({ ...old, [key]: value })); setNotice(""); }
  async function save() {
    setSaving(true); setError(""); setNotice("");
    try { const r = await fetch("/api/creator/presence", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) }); const data = await r.json(); if (!r.ok) throw new Error(data.error || "Could not save settings."); setSettings(data.settings); setNotice("Presence settings saved."); } catch (e) { setError(e instanceof Error ? e.message : "Could not save settings."); } finally { setSaving(false); }
  }
  function addQuietWindow() {
    if (settings.quietWindows.length >= 12) {
      setError("You can save up to 12 quiet windows.");
      return;
    }
    set("quietWindows", [...settings.quietWindows, { start: quietStart, end: quietEnd }]);
  }
  async function updateMedia(item: Media, change: Partial<Pick<Media,
    "active" | "twin_delivery_allowed" | "reuse_allowed" | "subscriber_scope" |
    "relationship_stage" | "subscriber_id" | "intensity">>) {
    setSavingMediaId(item.id); setError(""); setNotice("");
    const next = { ...item, ...change };
    try {
      const response = await fetch(`/api/creator/presence/media/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          active: next.active,
          twinDeliveryAllowed: next.twin_delivery_allowed,
          reuseAllowed: next.reuse_allowed,
          intensity: next.intensity,
          subscriberScope: next.subscriber_scope,
          relationshipStage: next.relationship_stage,
          subscriberId: next.subscriber_id,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Media permission could not be saved.");
      setMedia((items) => items.map((saved) => saved.id === item.id ? data.media : saved));
      setNotice("Media permission saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Media permission could not be saved.");
    } finally {
      setSavingMediaId("");
    }
  }
  function setMediaScope(item: Media, scope: string) {
    if (scope === "SPECIFIC_SUBSCRIBER" && eligibleSubscribers.length === 0) {
      setError("Specific-subscriber scope needs an existing relationship.");
      return;
    }
    void updateMedia(item, {
      subscriber_scope: scope,
      relationship_stage: scope === "RELATIONSHIP_STAGE" ? item.relationship_stage ?? "New" : null,
      subscriber_id: scope === "SPECIFIC_SUBSCRIBER" ? item.subscriber_id ?? eligibleSubscribers[0]?.id ?? null : null,
      ...(scope === "HUMAN_ONLY" ? { twin_delivery_allowed: false } : {}),
    });
  }
  return <div className={styles.shell}>
    <header><p className={styles.kicker}>Creator controls · development</p><h1>Presence</h1><p>{presenceSupportingCopy}</p><p className={styles.help}>These controls do not create messages or send media.</p></header>
    {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
    <section className={styles.card} aria-labelledby="gate"><h2 id="gate">Presence gate</h2>
      <label className={styles.toggle}><input type="checkbox" checked={settings.proactivePresenceEnabled} onChange={(e) => set("proactivePresenceEnabled", e.target.checked)} /><span>{presenceCheckInLabel}</span></label>
      <label>{presenceRhythmLabel}<select value={settings.intensity} onChange={(e) => set("intensity", e.target.value as Settings["intensity"])}>{presenceRhythmOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label>Timezone<input value={settings.timezoneName} onChange={(e) => set("timezoneName", e.target.value)} /></label>
      <fieldset className={styles.windows}>
        <legend>Quiet windows</legend>
        {settings.quietWindows.length === 0 && <p className={styles.help}>No quiet windows are set.</p>}
        {settings.quietWindows.map((window, index) => <div className={styles.windowRow} key={`${window.start}-${window.end}-${index}`}>
          <span>{window.start}–{window.end} ({settings.timezoneName})</span>
          <button type="button" onClick={() => set("quietWindows", settings.quietWindows.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove quiet window ${window.start} to ${window.end}`}>Remove</button>
        </div>)}
        <div className={styles.windowEditor}>
          <label>Start<input type="time" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} /></label>
          <label>End<input type="time" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} /></label>
          <button type="button" onClick={addQuietWindow}>Add quiet window</button>
        </div>
      </fieldset>
      <p className={styles.help}>Quiet windows and permission switches are independent. Enabling this gate never authorizes sentiment, offline plans, or human-only media.</p>
    </section>
    <section className={styles.card} aria-labelledby="permissions"><h2 id="permissions">Independent permissions</h2>
      <label className={styles.toggle}><input type="checkbox" checked={settings.flirtingPermitted} onChange={(e) => set("flirtingPermitted", e.target.checked)} /><span>Allow flirtatious expression where otherwise appropriate</span></label>
      <label className={styles.toggle}><input type="checkbox" checked={settings.suggestiveMediaPermitted} onChange={(e) => set("suggestiveMediaPermitted", e.target.checked)} /><span>Allow suggestive media selection</span></label>
      <label className={styles.toggle}><input type="checkbox" checked={settings.syntheticVoicePermitted} onChange={(e) => set("syntheticVoicePermitted", e.target.checked)} /><span>Allow synthetic Twin voice</span></label>
    </section>
    <section className={styles.card}><h2>Media library</h2><p className={styles.help}>Media storage is not connected yet. No assets are created here. Uploaded media remains unavailable to Twin unless each item is explicitly authorized.</p>
      {media.length > 0 && <ul className={styles.mediaList}>{media.map((item) => <li className={styles.mediaItem} key={item.id}>
        <strong>{item.internal_description}</strong>
        <small>{item.media_type} · {item.subscriber_scope}{item.relationship_stage ? ` · ${item.relationship_stage}` : ""} · {item.intensity}</small>
        <label>Delivery scope<select value={item.subscriber_scope} disabled={savingMediaId === item.id} onChange={(e) => setMediaScope(item, e.target.value)}>
          <option value="ALL_ELIGIBLE">All eligible relationships</option>
          <option value="RELATIONSHIP_STAGE">Relationship stage</option>
          <option value="SPECIFIC_SUBSCRIBER" disabled={eligibleSubscribers.length === 0}>Specific Subscriber</option>
          <option value="HUMAN_ONLY">Human-only</option>
        </select></label>
        {item.subscriber_scope === "RELATIONSHIP_STAGE" && <label>Relationship stage<select value={item.relationship_stage ?? "New"} disabled={savingMediaId === item.id} onChange={(e) => void updateMedia(item, { relationship_stage: e.target.value })}>
          <option value="New">New</option><option value="Familiar">Familiar</option><option value="Close">Close</option><option value="Intimate">Intimate</option>
        </select></label>}
        {item.subscriber_scope === "SPECIFIC_SUBSCRIBER" && <label>Subscriber<select value={item.subscriber_id ?? ""} disabled={savingMediaId === item.id} onChange={(e) => void updateMedia(item, { subscriber_id: e.target.value })}>
          {eligibleSubscribers.map((subscriber) => <option key={subscriber.id} value={subscriber.id}>{subscriber.display_name || "Subscriber"}</option>)}
        </select></label>}
        <label>Intensity<select value={item.intensity} disabled={savingMediaId === item.id} onChange={(e) => void updateMedia(item, { intensity: e.target.value })}>
          <option value="CASUAL">Casual</option><option value="WARM">Warm</option><option value="FLIRTY">Flirty</option><option value="SUGGESTIVE">Suggestive</option>
        </select></label>
        <label className={styles.toggle}><input type="checkbox" checked={item.active} disabled={savingMediaId === item.id} onChange={(e) => void updateMedia(item, { active: e.target.checked })} /><span>Asset active</span></label>
        <label className={styles.toggle}><input type="checkbox" checked={item.twin_delivery_allowed} disabled={savingMediaId === item.id || item.subscriber_scope === "HUMAN_ONLY"} onChange={(e) => void updateMedia(item, { twin_delivery_allowed: e.target.checked })} /><span>Allow Twin delivery{item.subscriber_scope === "HUMAN_ONLY" ? " (Human-only scope)" : ""}</span></label>
        <label className={styles.toggle}><input type="checkbox" checked={item.reuse_allowed} disabled={savingMediaId === item.id} onChange={(e) => void updateMedia(item, { reuse_allowed: e.target.checked })} /><span>Allow reuse</span></label>
      </li>)}</ul>}
    </section>
    <button className={styles.save} type="button" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save presence settings"}</button>
  </div>;
}