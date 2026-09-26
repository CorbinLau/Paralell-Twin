"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

const empty = {
  creatorName: "", email: "", socialProfile: "", audienceSize: "Under 5k",
  contentCategory: "", dmFrequency: "Sometimes", twinInterest: "Maybe — I want to understand it first",
  voiceInterest: "Maybe", notes: "",
};

export default function CreatorApplicationForm() {
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/creator-platform/applications", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) { setSignedIn(false); throw new Error("Sign in before submitting your application."); }
        throw new Error(data.error || "Application could not be saved.");
      }
      setSignedIn(true);
      setNotice("Your application was saved. A team member must verify and link your account before Creator tools are enabled.");
      setForm(empty);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Application could not be saved."); }
    finally { setBusy(false); }
  }
  return <section className={styles.panel}>
    <p className={styles.muted}>Applying does not automatically claim or create a Creator account. After review, an operator verifies your identity and links your account before your private Creator space is enabled.</p>
    <form className={styles.form} onSubmit={submit}>
      <label>Your Creator name<input required maxLength={120} value={form.creatorName} onChange={(e) => setForm({ ...form, creatorName: e.target.value })} /></label>
      <label>Email<input required type="email" maxLength={320} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
      <label>Main social profile<input maxLength={300} value={form.socialProfile} onChange={(e) => setForm({ ...form, socialProfile: e.target.value })} placeholder="https://…" /></label>
      <div className={styles.twoCol}>
        <label>Audience size<select value={form.audienceSize} onChange={(e) => setForm({ ...form, audienceSize: e.target.value })}><option>Under 5k</option><option>5k–20k</option><option>20k–100k</option><option>100k+</option></select></label>
        <label>Content category<input maxLength={300} value={form.contentCategory} onChange={(e) => setForm({ ...form, contentCategory: e.target.value })} placeholder="Music, fitness, lifestyle…" /></label>
      </div>
      <label>Do followers already DM you?<select value={form.dmFrequency} onChange={(e) => setForm({ ...form, dmFrequency: e.target.value })}><option>Yes, frequently</option><option>Sometimes</option><option>Rarely</option></select></label>
      <label>Would you consider authorising a Twin?<select value={form.twinInterest} onChange={(e) => setForm({ ...form, twinInterest: e.target.value })}><option>Yes</option><option>Maybe — I want to understand it first</option><option>No</option></select></label>
      <label>Would you consider recording a Voice Twin?<select value={form.voiceInterest} onChange={(e) => setForm({ ...form, voiceInterest: e.target.value })}><option>Yes</option><option>Maybe</option><option>No</option></select></label>
      <label>What would make this useful to you?<textarea maxLength={2000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="What should a Twin do—and what should it never do?" /></label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <button className="button primary" disabled={busy}>{busy ? "Saving…" : "Submit application"}</button>
      {signedIn === false && <Link className="button secondary" href="/sign-in?redirect_url=%2Fcreator%2Fapply">Sign in</Link>}
    </form>
  </section>;
}