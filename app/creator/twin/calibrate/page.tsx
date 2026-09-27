"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import styles from "./page.module.css";
import CreatorStudioNavigation from "@/components/creator-platform/CreatorStudioNavigation";
import { PRODUCT_BRAND } from "@/lib/productBrand";

type ProbeStep = {
  key: string;
  kind: "probe";
  message: string;
  allowLeaveOnRead: boolean;
};
type ComparisonStep = {
  key: string;
  kind: "comparison";
  message: string;
  candidateA: string;
  candidateB: string;
};
type VeryMeStep = { key: string; kind: "very_me" };
type NeverMeStep = { key: string; kind: "never_me" };
type MeetStep = {
  key: string;
  kind: "meet";
  message: string;
  twinReply: string;
};
type Step = ProbeStep | ComparisonStep | VeryMeStep | NeverMeStep | MeetStep | null;
type Session = { currentStep?: string | null; status?: string };
type Summary = string | string[] | {
  tendencies?: string | string[];
  styleTendencies?: string | string[];
  observations?: string | string[];
  summary?: string | string[];
  text?: string;
};
type ApiState = {
  session: Session | null;
  step: Step;
  events?: unknown[];
  summary?: Summary | null;
};
type Choice = "A" | "B" | "neither" | "thats_me" | "not_me" | "id_say";

const authGuidance = "Please sign in with your Creator account and make sure it’s linked to your Creator profile.";

function isStep(value: unknown): value is Step {
  if (value === null) return true;
  if (!value || typeof value !== "object") return false;
  const step = value as Record<string, unknown>;
  if (typeof step.key !== "string" || typeof step.kind !== "string") return false;
  if (step.kind === "probe") return typeof step.message === "string" && typeof step.allowLeaveOnRead === "boolean";
  if (step.kind === "comparison") return typeof step.message === "string" &&
    typeof step.candidateA === "string" && typeof step.candidateB === "string";
  if (step.kind === "very_me" || step.kind === "never_me") return true;
  if (step.kind === "meet") return typeof step.message === "string" && typeof step.twinReply === "string";
  return false;
}

function readState(value: unknown): ApiState | null {
  if (!value || typeof value !== "object") return null;
  const result = value as Record<string, unknown>;
  if (!("session" in result) || !("step" in result) || !isStep(result.step)) return null;
  const session = result.session;
  if (session !== null && (typeof session !== "object" || Array.isArray(session))) return null;
  return {
    session: session as Session | null,
    step: result.step,
    events: Array.isArray(result.events) ? result.events : [],
    summary: (result.summary ?? null) as Summary | null,
  };
}

function summaryLines(summary: Summary | null | undefined): string[] {
  if (typeof summary === "string") return summary.trim() ? [summary] : [];
  if (Array.isArray(summary)) return summary.filter((line): line is string => typeof line === "string" && !!line.trim());
  if (!summary || typeof summary !== "object") return [];
  const lines: string[] = [];
  for (const key of ["tendencies", "styleTendencies", "observations"] as const) {
    const value = summary[key];
    if (typeof value === "string" && value.trim()) lines.push(value);
    if (Array.isArray(value)) lines.push(...value.filter((line): line is string => typeof line === "string" && !!line.trim()));
  }
  return [...new Set(lines)];
}

export default function CalibratePage() {
  const [state, setState] = useState<ApiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [messages, setMessages] = useState(["", "", ""]);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [rewrite, setRewrite] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/creator/twin/calibrate", {
        method: "GET",
        cache: "no-store",
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (response.status === 401 || response.status === 403) throw new Error(authGuidance);
      if (!response.ok) throw new Error("Your calibration couldn’t be loaded. Try again in a moment.");
      const next = readState(await response.json());
      if (!next) throw new Error("We couldn’t read your calibration. Try again.");
      setState(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your calibration couldn’t be loaded. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const step = state?.step ?? null;
  useEffect(() => {
    setText("");
    setMessages(["", "", ""]);
    setChoice(null);
    setRewrite("");
  }, [step?.key]);

  async function post(payload: Record<string, unknown>) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/creator/twin/calibrate", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.status === 401 || response.status === 403) throw new Error(authGuidance);
      if (!response.ok) {
        let detail = "";
        try {
          const body = await response.json() as { error?: string };
          detail = typeof body.error === "string" ? body.error : "";
        } catch { /* The endpoint may return a non-JSON error. */ }
        throw new Error(detail || "That reply didn’t save. Please try again.");
      }
      let next: ApiState | null = null;
      try { next = readState(await response.json()); } catch { /* Fall back to GET below. */ }
      if (next) {
        setState(next);
      } else {
        const refreshed = await fetch("/api/creator/twin/calibrate", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        if (refreshed.status === 401 || refreshed.status === 403) throw new Error(authGuidance);
        if (!refreshed.ok) throw new Error("Your reply saved, but the next step couldn’t be loaded. Try refreshing.");
        const refreshedState = readState(await refreshed.json());
        if (!refreshedState) throw new Error("Your reply saved, but we couldn’t read the next step. Try refreshing.");
        setState(refreshedState);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That reply didn’t save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function start() {
    void post({ action: "start" });
  }

  function answer(event: FormEvent<HTMLFormElement>, payload: Record<string, unknown>) {
    event.preventDefault();
    if (!step) return;
    void post({ action: "answer", stepKey: step.key, ...payload });
  }

  const complete = !!state?.session && (state.session.status === "complete" || state.step === null);
  const tendencies = summaryLines(state?.summary);

  return (
    <main className={styles.page}>
      <div className={styles.frame}>
        <header className={styles.topline}>
          <span className={styles.wordmark}>{PRODUCT_BRAND}</span>
          <span className={styles.quietNote}>A little more like you, each time</span>
        </header>
        <CreatorStudioNavigation />

        {loading ? (
          <section className={styles.workspace} aria-label="Loading your calibration">
            <div className={styles.skeleton} role="status" aria-live="polite">
              <span className={styles.visuallyHidden}>Loading your Twin calibration…</span>
              <div className={styles.skeletonLine} />
              <div className={styles.skeletonLine} />
              <div className={styles.skeletonLine} />
            </div>
          </section>
        ) : error && !state ? (
          <section className={styles.workspace}>
            <div className={styles.eyebrow}>Your voice, your way</div>
            <h1 className={styles.promptTitle}>Let’s get your Twin ready.</h1>
            <p className={styles.error} role="alert">{error}</p>
            <div className={styles.actions}>
              <button className={styles.primaryButton} type="button" onClick={() => void load()}>Try again</button>
            </div>
          </section>
        ) : complete ? (
          <section className={`${styles.workspace} ${styles.complete}`} aria-labelledby="complete-title">
            <div className={styles.eyebrow}>Calibration complete</div>
            <h1 id="complete-title">Your Twin is starting to get you.</h1>
            <p className={styles.completeLead}>A few things from the way you answered are beginning to come through.</p>
            {tendencies.length > 0 && (
              <ul className={styles.summaryList} aria-label="Style tendencies from your replies">
                {tendencies.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}
              </ul>
            )}
            {error && <p className={styles.error} role="alert">{error}</p>}
            <p className={styles.bottomNote}>You can keep shaping how your Twin sounds over time.</p>
          </section>
        ) : state?.session && step ? (
          <>
            <section className={styles.intro} aria-labelledby="calibrate-title">
              <div className={styles.eyebrow}>Your Twin · Calibration</div>
              <h1 id="calibrate-title">Teach your Twin to sound like you.</h1>
              <p>A few quick conversations. Reply exactly how you normally would — short, messy, weird, whatever feels like you.</p>
            </section>
            <section className={styles.workspace} aria-label="Teach your Twin">
              <div className={styles.stageLine}><span className={styles.stageDot} aria-hidden="true" /> A few quick replies</div>

              {step.kind === "probe" && (
                <form onSubmit={(event) => answer(event, { text })}>
                  <p className={styles.probeMessage}>{step.message}</p>
                  <label className={styles.fieldLabel} htmlFor="probe-reply">Your reply</label>
                  <textarea id="probe-reply" className={styles.textField} value={text} onChange={(event) => setText(event.target.value)}
                    placeholder="Write what you’d actually send…" disabled={saving} />
                  <div className={styles.actions}>
                    <button className={styles.primaryButton} type="submit" disabled={saving || !text.trim()}>{saving ? "Saving…" : "Send"}</button>
                    {step.allowLeaveOnRead && (
                      <button className={styles.quietButton} type="button" disabled={saving}
                        onClick={() => void post({ action: "answer", stepKey: step.key })}>Leave on read</button>
                    )}
                  </div>
                </form>
              )}

              {step.kind === "comparison" && (
                <form onSubmit={(event) => answer(event, {
                  choice,
                  ...(choice === "neither" ? { rewrite } : {}),
                })}>
                  <p className={styles.probeMessage}>{step.message}</p>
                  <h2 className={styles.promptTitle}>Which sounds more like you?</h2>
                  <div className={styles.choiceGrid} role="group" aria-label="Choose the reply that sounds more like you">
                    <button type="button" className={styles.candidate} aria-pressed={choice === "A"} disabled={saving} onClick={() => setChoice("A")}>
                      <span className={styles.candidateLabel}>A</span><span className={styles.candidateText}>{step.candidateA}</span>
                    </button>
                    <button type="button" className={styles.candidate} aria-pressed={choice === "B"} disabled={saving} onClick={() => setChoice("B")}>
                      <span className={styles.candidateLabel}>B</span><span className={styles.candidateText}>{step.candidateB}</span>
                    </button>
                  </div>
                  <div className={styles.feedbackChoices} role="group" aria-label="Other answer">
                    <button type="button" className={styles.feedbackChoice} aria-pressed={choice === "neither"} disabled={saving} onClick={() => setChoice("neither")}>Neither — I'd say...</button>
                  </div>
                  {choice === "neither" && (
                    <label className={styles.fieldLabel} htmlFor="comparison-rewrite">
                      What would you say?
                      <textarea id="comparison-rewrite" className={styles.textField} value={rewrite} onChange={(event) => setRewrite(event.target.value)}
                        placeholder="Put it in your own words…" disabled={saving} />
                    </label>
                  )}
                  <div className={styles.actions}>
                    <button className={styles.primaryButton} type="submit" disabled={saving || !choice || (choice === "neither" && !rewrite.trim())}>{saving ? "Saving…" : "Continue"}</button>
                  </div>
                </form>
              )}

              {step.kind === "very_me" && (
                <form onSubmit={(event) => answer(event, { messages })}>
                  <h2 className={styles.promptTitle}>Give your Twin three things that feel VERY you.</h2>
                  <p className={styles.subtle}>They can be short. Imagine messages you’d actually send.</p>
                  <div className={styles.messageStack}>
                    {messages.map((value, index) => (
                      <label className={styles.fieldLabel} key={index} htmlFor={`very-me-${index + 1}`}>
                        Message {index + 1}
                        <textarea id={`very-me-${index + 1}`} className={styles.messageField} value={value} disabled={saving}
                          onChange={(event) => setMessages((before) => before.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
                          placeholder="Write a very-you message…" />
                      </label>
                    ))}
                  </div>
                  <div className={styles.actions}>
                    <button className={styles.primaryButton} type="submit" disabled={saving || messages.some((message) => !message.trim())}>{saving ? "Saving…" : "Continue"}</button>
                  </div>
                </form>
              )}

              {step.kind === "never_me" && (
                <form onSubmit={(event) => answer(event, { text })}>
                  <h2 className={styles.promptTitle}>One thing you would NEVER say.</h2>
                  <p className={styles.subtle}>A phrase, a kind of reply, or just the words themselves.</p>
                  <label className={styles.fieldLabel} htmlFor="never-me-reply">What would you never say?</label>
                  <textarea id="never-me-reply" className={styles.textField} value={text} onChange={(event) => setText(event.target.value)}
                    placeholder="Write it here…" disabled={saving} />
                  <div className={styles.actions}>
                    <button className={styles.primaryButton} type="submit" disabled={saving || !text.trim()}>{saving ? "Saving…" : "Continue"}</button>
                  </div>
                </form>
              )}

              {step.kind === "meet" && (
                <div>
                  <p className={styles.probeMessage}>{step.message}</p>
                  <p className={styles.replyLabel}>Your Twin says</p>
                  <p className={styles.twinReply}>{step.twinReply}</p>
                  <form onSubmit={(event) => answer(event, {
                    choice,
                    ...(choice === "id_say" ? { rewrite } : {}),
                  })}>
                    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                      <legend className={styles.fieldLabel} style={{ marginTop: 24 }}>How does that feel?</legend>
                      <div className={styles.feedbackChoices} role="group" aria-label="Give feedback on your Twin’s reply">
                        <button type="button" className={styles.feedbackChoice} aria-pressed={choice === "thats_me"} disabled={saving} onClick={() => setChoice("thats_me")}>That's me</button>
                        <button type="button" className={styles.feedbackChoice} aria-pressed={choice === "not_me"} disabled={saving} onClick={() => setChoice("not_me")}>Not me</button>
                        <button type="button" className={styles.feedbackChoice} aria-pressed={choice === "id_say"} disabled={saving} onClick={() => setChoice("id_say")}>I'd say...</button>
                      </div>
                    </fieldset>
                    {choice === "id_say" && (
                      <label className={styles.fieldLabel} htmlFor="meet-rewrite">
                        What would you say instead?
                        <textarea id="meet-rewrite" className={styles.textField} value={rewrite} onChange={(event) => setRewrite(event.target.value)}
                          placeholder="A quick rewrite is enough…" disabled={saving} />
                      </label>
                    )}
                    <div className={styles.actions}>
                      <button className={styles.primaryButton} type="submit" disabled={saving || !choice || (choice === "id_say" && !rewrite.trim())}>{saving ? "Saving…" : "Continue"}</button>
                    </div>
                  </form>
                </div>
              )}

              {saving && <p className={styles.status} role="status" aria-live="polite">Saving your reply…</p>}
              {error && <p className={styles.error} role="alert">{error}</p>}
              <p className={styles.privacyNote}>There’s no right answer. This is about your real words, not a score.</p>
            </section>
          </>
        ) : (
          <section className={styles.workspace} aria-labelledby="calibrate-title">
            <div className={styles.eyebrow}>Your Twin · Calibration</div>
            <h1 id="calibrate-title" className={styles.promptTitle}>Teach your Twin to sound like you.</h1>
            <p className={styles.subtle}>A few quick conversations. Reply exactly how you normally would — short, messy, weird, whatever feels like you.</p>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <div className={styles.actions}>
              <button className={styles.primaryButton} type="button" disabled={saving} onClick={start}>{saving ? "Starting…" : "Start a few conversations"}</button>
            </div>
            {saving && <p className={styles.status} role="status" aria-live="polite">Starting your calibration…</p>}
          </section>
        )}
        {!loading && <p className={styles.bottomNote}>Your Twin learns from your own replies, at your pace.</p>}
      </div>
      <div className={styles.visuallyHidden} role="status" aria-live="polite" aria-atomic="true">
        {saving ? "Saving your reply." : ""}
      </div>
    </main>
  );
}