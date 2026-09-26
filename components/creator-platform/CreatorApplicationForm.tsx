"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

const empty = {
  creatorName: "",
  email: "",
  socialProfile: "",
  audienceSize: "",
  contentCategory: "",
  dmFrequency: "",
};

export default function CreatorApplicationForm() {
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/creator-platform/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          setSignedIn(false);
          throw new Error("Sign in to save your application. Your answers are still here.");
        }
        throw new Error(data.error || "Application could not be saved.");
      }
      setSignedIn(true);
      setNotice("Your application is saved to your account. A team member will review it, verify your identity, and link your Creator account before the private Creator tools are enabled.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Application could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="application-form-heading">
      <div className={styles.applicationFormHeading}>
        <div className="kicker">Start with the basics</div>
        <h2 id="application-form-heading">Tell us about your Creator work</h2>
        <p className={styles.muted}>Only your name and email are required. The rest helps us understand what you want to build.</p>
      </div>
      <form className={styles.form} onSubmit={submit}>
        <label>
          Creator name
          <input required maxLength={120} value={form.creatorName} onChange={(event) => setForm({ ...form, creatorName: event.target.value })} autoComplete="name" />
        </label>
        <label>
          Email
          <input required type="email" maxLength={320} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} autoComplete="email" />
        </label>
        <label>
          Main social profile <span className={styles.muted}>(optional)</span>
          <input type="url" maxLength={300} value={form.socialProfile} onChange={(event) => setForm({ ...form, socialProfile: event.target.value })} placeholder="https://…" />
        </label>
        <div className={styles.twoCol}>
          <label>
            Approximate audience size <span className={styles.muted}>(optional)</span>
            <select value={form.audienceSize} onChange={(event) => setForm({ ...form, audienceSize: event.target.value })}>
              <option value="">Skip for now</option>
              <option>Under 5k</option>
              <option>5k–20k</option>
              <option>20k–100k</option>
              <option>100k+</option>
            </select>
          </label>
          <label>
            What do you create? <span className={styles.muted}>(optional)</span>
            <input maxLength={300} value={form.contentCategory} onChange={(event) => setForm({ ...form, contentCategory: event.target.value })} placeholder="Music, fitness, food…" />
          </label>
        </div>
        <label>
          Do followers already message you? <span className={styles.muted}>(optional)</span>
          <select value={form.dmFrequency} onChange={(event) => setForm({ ...form, dmFrequency: event.target.value })}>
            <option value="">Skip for now</option>
            <option value="Yes, frequently">Most days</option>
            <option value="Sometimes">Sometimes</option>
            <option value="Rarely">Rarely</option>
          </select>
        </label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        <div className={styles.actions}>
          <button className="button primary" disabled={busy}>{busy ? "Saving…" : "Send my application"}</button>
          {signedIn === false && <Link className="button secondary" href="/sign-in?redirect_url=%2Fcreator%2Fapply">Sign in</Link>}
        </div>
      </form>
    </section>
  );
}