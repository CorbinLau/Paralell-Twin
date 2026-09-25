"use client";

import { useState } from "react";
import { twinLabIdentityProbes } from "@/lib/twinLabIdentityProbes";
import type { ConversationTurnResult } from "@/lib/conversationTurn";

type Variant = {
  id: string;
  label: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  turns: Array<{ message: string; reply: string; responseParts: string[]; metadata: ConversationTurnResult["metadata"] }>;
};

export default function SequentialIdentityABTest() {
  const [messages, setMessages] = useState<string[]>([]);
  const [histories, setHistories] = useState<Variant["history"][]>([[], []]);
  const [draft, setDraft] = useState("");
  const [variants, setVariants] = useState<Variant[] | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  async function addTurn() {
    const message = draft.trim();
    if (!message || running) return;
    setRunning(true);
    setError("");
    try {
      const response = await fetch("/api/dev/twin-lab/identity-ab/sequential", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, quietHistory: histories[0], fireHistory: histories[1] }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "The sequential comparison could not be completed.");
        return;
      }
      setMessages((current) => [...current, data.message]);
      setHistories(data.variants.map((variant: Variant) => variant.history));
      setVariants((current) => data.variants.map((variant: Variant, index: number) => ({
        ...variant,
        turns: [...(current?.[index]?.turns ?? []), { ...variant.turns[0], message: data.message }],
      })));
      setDraft("");
    } catch {
      setError("The sequential comparison could not be completed. Check the development server.");
    } finally {
      setRunning(false);
    }
  }

  function reset() {
    setMessages([]);
    setHistories([[], []]);
    setVariants(null);
    setDraft("");
    setError("");
  }

  return (
    <section className="twinLabIdentityAB" aria-labelledby="sequential-identity-title">
      <header className="twinLabIdentityHeader">
        <div>
          <p className="twinLabEyebrow">Development only · Sequential context</p>
          <h2 id="sequential-identity-title">Sequential Identity A/B</h2>
          <p>Send the same trimmed Subscriber message to Quiet and Fire. Each variant keeps only its own user and Twin history.</p>
        </div>
        <button className="twinLabButton secondary" type="button" onClick={reset} disabled={running}>Reset both</button>
      </header>
      <div className="twinLabProbePicker">
        <h3>Suggested context probes</h3>
        <div className="twinLabProbeList">
          {twinLabIdentityProbes.slice(0, 3).map((probe) => (
            <button className="twinLabProbeButton" type="button" key={probe.id} onClick={() => setDraft(probe.message)} disabled={running}>
              <q>{probe.message}</q>
            </button>
          ))}
        </div>
      </div>
      {variants && (
        <div className="twinLabIdentityCards" aria-live="polite">
          {variants.map((variant) => (
            <article className="twinLabIdentityCard" key={variant.id}>
              <header><div><p className="twinLabEyebrow">{variant.label}</p><h3>{variant.id}</h3></div></header>
              <ol className="twinLabSequentialTurns">
                {variant.turns.map((turn, index) => (
                  <li key={`${index}-${turn.reply}`}>
                    <strong>{turn.message}</strong>
                    <p className="twinLabIdentityReply">{turn.reply}</p>
                    <small>
                      {turn.metadata.preGate.classification} · {turn.metadata.postGate.deferred ? "deferred" : "not deferred"} ·{" "}
                      {turn.metadata.pendingHumanReplyWouldCreate ? "pending human reply" : "no pending human reply"}
                    </small>
                  </li>
                ))}
              </ol>
              <details><summary>Variant-only history ({variant.history.length} messages)</summary>
                <ol>{variant.history.map((item, index) => <li key={`${index}-${item.role}`}>{item.role}: {item.content}</li>)}</ol>
              </details>
            </article>
          ))}
        </div>
      )}
      <form className="twinLabComposer" onSubmit={(event) => { event.preventDefault(); void addTurn(); }}>
        <label htmlFor="sequential-twin-lab-message">Next identical Subscriber message</label>
        <textarea id="sequential-twin-lab-message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} rows={3} disabled={running} />
        <div className="twinLabComposerFooter">
          <span>{draft.length}/2000 characters · {messages.length} turns</span>
          <button className="twinLabButton primary" type="submit" disabled={running || !draft.trim()}>{running ? "Running both…" : "Run both"}</button>
        </div>
      </form>
      {error && <p className="twinLabFeedback error" role="alert">{error}</p>}
    </section>
  );
}