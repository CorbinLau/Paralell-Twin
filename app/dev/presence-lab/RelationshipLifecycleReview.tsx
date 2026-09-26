"use client";

import { useEffect, useState } from "react";
import { isDueOpenLoopEligible } from "@/lib/presenceEvaluation";
import { getTwinResponseTraceSummary } from "@/lib/devRelationshipLifecycleDisplay";
import type {
  LifecycleAction,
  LifecycleScenarioId,
  RelationshipLifecycleState,
} from "@/lib/devRelationshipLifecycle";
import styles from "./RelationshipLifecycleReview.module.css";

type ScenarioSummary = {
  id: LifecycleScenarioId;
  title: string;
  summary: string;
};

type ApiResponse = {
  scenarios?: ScenarioSummary[];
  state?: RelationshipLifecycleState;
  error?: string;
};

const endpoint = "/api/dev/presence-lab/lifecycle";

export default function RelationshipLifecycleReview() {
  const [runId, setRunId] = useState("");
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [scenarioId, setScenarioId] = useState<LifecycleScenarioId | "">("");
  const [state, setState] = useState<RelationshipLifecycleState | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const localRunId = window.crypto.randomUUID();
    setRunId(localRunId);
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as ApiResponse;
        if (!response.ok || !data.scenarios?.length) {
          throw new Error(data.error ?? "Lifecycle review fixtures are unavailable.");
        }
        if (controller.signal.aborted) return;
        setScenarios(data.scenarios);
        const firstScenario = data.scenarios[0];
        setScenarioId(firstScenario.id);
        const resetResponse = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          signal: controller.signal,
          body: JSON.stringify({ action: "reset", runId: localRunId, scenarioId: firstScenario.id }),
        });
        const resetData = await resetResponse.json() as ApiResponse;
        if (!resetResponse.ok || !resetData.state) {
          throw new Error(resetData.error ?? "Could not start the lifecycle fixture.");
        }
        if (!controller.signal.aborted) setState(resetData.state);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "Lifecycle review fixtures are unavailable.");
        }
      });
    return () => controller.abort();
  }, []);

  async function submit(action: LifecycleAction | "reset", targetScenario = scenarioId) {
    if (!runId || !targetScenario) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          action,
          runId,
          ...(action === "reset" ? { scenarioId: targetScenario } : {}),
        }),
      });
      const data = await response.json() as ApiResponse;
      if (!response.ok || !data.state) throw new Error(data.error ?? "Lifecycle action failed.");
      setState(data.state);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Lifecycle action failed.");
    } finally {
      setPending(false);
    }
  }

  function chooseScenario(nextId: LifecycleScenarioId) {
    setScenarioId(nextId);
    void submit("reset", nextId);
  }

  const scenario = scenarios.find((item) => item.id === scenarioId);
  const twinResponseTrace = getTwinResponseTraceSummary(
    Boolean(state?.rhythm.twinResponseCreatedFromHumanAppearance),
  );
  if (error && !state) return <section className={styles.root}><p role="alert">{error}</p></section>;

  return (
    <section className={styles.root} aria-labelledby="lifecycle-title">
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Manual lifecycle review · Development only</p>
          <h2 id="lifecycle-title">Relationship Presence v0.2</h2>
          <p>Evaluate the real continuity selector and Presence Pulse against resettable local fixtures.</p>
        </div>
        <aside className={styles.notice}>
          In-memory state only. Provider calls: 0. “Record local delivery” never sends a message.
        </aside>
      </header>

      <div className={styles.layout}>
        <nav className={styles.sidebar} aria-label="Lifecycle scenarios">
          <h3>Five scenarios</h3>
          {scenarios.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.id === scenarioId ? styles.selected : ""}
              aria-pressed={item.id === scenarioId}
              disabled={pending}
              onClick={() => chooseScenario(item.id)}
            >
              <strong>{item.title}</strong>
              <span>{item.summary}</span>
            </button>
          ))}
        </nav>

        <div className={styles.content}>
          <section className={styles.panel}>
            <div className={styles.scenarioHeading}>
              <div>
                <p className={styles.eyebrow}>Selected fixture</p>
                <h3>{scenario?.title ?? "Loading lifecycle fixture…"}</h3>
                <p>{scenario?.summary}</p>
              </div>
              <button type="button" className={styles.secondary} disabled={pending || !scenarioId} onClick={() => void submit("reset")}>
                Reset scenario
              </button>
            </div>
            <div className={styles.metadata}>
              <span>Fixture time: <strong>{state?.now ?? "Loading…"}</strong></span>
              <span>Timezone: <strong>UTC</strong></span>
              <span>Relationship: <strong>{state?.relationshipId ?? "Loading…"}</strong></span>
              <span>Fixture status: <strong>{state?.scenario.fixtureStatus ?? "Loading…"}</strong></span>
            </div>
            <div className={styles.controls}>
              <button type="button" disabled={pending || !state?.actions.canEvaluate} onClick={() => void submit("evaluate")}>
                Evaluate Presence
              </button>
              <button type="button" disabled={pending || !state?.actions.canRecordDelivery} onClick={() => void submit("record-delivery")}>
                Record local delivery
              </button>
              {state?.actions.canAdvanceToNextDue && (
                <button type="button" className={styles.secondary} disabled={pending} onClick={() => void submit("advance-to-next-due")}>
                  Advance to next opportunity due
                </button>
              )}
              {scenarioId === "quiet-window" && (
                <button type="button" className={styles.secondary} disabled={pending} onClick={() => void submit("advance-61-minutes")}>
                  Advance 61 minutes
                </button>
              )}
              {scenarioId === "saturation" && (
                <button type="button" className={styles.secondary} disabled={pending} onClick={() => void submit("advance-saturation-window")}>
                  Advance past the 24-hour window
                </button>
              )}
              {scenarioId !== "quiet-window" && scenarioId !== "saturation" && (
                <button type="button" className={styles.secondary} disabled={pending} onClick={() => void submit("advance-31-minutes")}>
                  Advance 31 minutes
                </button>
              )}
              {pending && <span className={styles.pending} role="status">Updating local fixture…</span>}
            </div>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </section>

          <section className={styles.panel} aria-labelledby="decision-title">
            <h3 id="decision-title">Current opportunity and decision</h3>
            {state?.lastEvaluation ? (
              <>
                <div className={styles.decisionGrid}>
                  <Decision label="Presence Pulse" decision={state.lastEvaluation.pulseDecision} reason={state.lastEvaluation.pulseReason} />
                  <Decision label="Delivery / dedup guard" decision={state.lastEvaluation.deliveryDecision} reason={state.lastEvaluation.deliveryReason} />
                </div>
                <dl className={styles.details}>
                  <div><dt>Evaluated at</dt><dd>{state.lastEvaluation.evaluatedAt}</dd></div>
                  <div><dt>Candidate memory</dt><dd>{state.lastEvaluation.candidateMemoryId ?? "None selected"}</dd></div>
                  <div><dt>Stable opportunity ID</dt><dd>{state.lastEvaluation.stableOpportunityId ?? "None"}</dd></div>
                </dl>
              </>
            ) : <p className={styles.muted}>Run an evaluation to see the selected candidate, Pulse result, and final delivery guard.</p>}
          </section>

          <section className={styles.panel} aria-labelledby="memory-title">
            <h3 id="memory-title">Relationship memory and Open Loops</h3>
            {state?.memories.length ? (
              <div className={styles.memoryList}>
                {state.memories.map((memory) => (
                  <article className={styles.memory} key={memory.id}>
                    <div className={styles.memoryHeading}>
                      <strong>{memory.normalized_key}</strong>
                      <span className={memory.status === "active" ? styles.active : styles.resolved}>{memory.status}</span>
                    </div>
                    <p>{memory.content}</p>
                    <dl className={styles.details}>
                      <div><dt>Source message identity</dt><dd>{memory.source_message_id}</dd></div>
                      <div><dt>Source fixture text</dt><dd>{memory.sourceText}</dd></div>
                      <div><dt>Due timing</dt><dd>{memory.due_at ?? "No due time"}</dd></div>
                      <div><dt>Confidence / proactive-safe</dt><dd>{memory.confidence} / {memory.safe_for_proactive ? "yes" : "no"}</dd></div>
                      <div><dt>Proactive eligibility now</dt><dd>{memory.status === "active" && isDueOpenLoopEligible(memory, new Date(state.now)) ? "Eligible by due, freshness, status, and safety rules" : "Not eligible now"}</dd></div>
                      <div><dt>Resolution</dt><dd>{memory.resolution ? `${memory.resolution.summary} · source ${memory.resolution.sourceMessageId}` : "Unresolved"}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
            ) : <p className={styles.muted}>No Relationship Memory or Open Loop is seeded in this fixture.</p>}
          </section>

          <section className={styles.panel} aria-labelledby="rhythm-title">
            <div className={styles.scenarioHeading}>
              <div>
                <h3 id="rhythm-title">Relationship Rhythm</h3>
                <p><code>HUMAN_APPEARANCE</code> is human-authored. A Subscriber response can follow it. The optional Twin response trace is local rhythm metadata only: it does not generate a Twin reply, make a provider call, or send a message.</p>
              </div>
            </div>
            <div className={styles.controls}>
              <button type="button" className={styles.secondary} disabled={pending || !state?.actions.canRecordHumanAppearance} onClick={() => void submit("record-human-appearance")}>
                Add HUMAN_APPEARANCE
              </button>
              <button type="button" className={styles.secondary} disabled={pending || !state?.actions.canRecordSubscriberResponse} onClick={() => void submit("record-subscriber-response")}>
                Add Subscriber response
              </button>
              <button type="button" className={styles.secondary} disabled={pending || !state?.actions.canRecordTwinResponse} onClick={() => void submit("record-twin-response")}>
                Add Twin response trace
              </button>
            </div>
            <dl className={styles.details}>
              <div><dt>Delivered Twin Presence</dt><dd>{state?.rhythm.priorPresenceEventId ?? "None yet"}</dd></div>
              <div><dt>HUMAN_APPEARANCE</dt><dd>{state?.rhythm.humanAppearanceEventId ?? "None yet"}</dd></div>
              <div><dt>Subscriber response</dt><dd>{state?.rhythm.subscriberResponseEventId ?? "None yet"}</dd></div>
              <div><dt>{twinResponseTrace.label}</dt><dd>{twinResponseTrace.value}</dd></div>
            </dl>
          </section>

          <section className={styles.panel} aria-labelledby="history-title">
            <h3 id="history-title">Presence History</h3>
            {state?.history.length ? (
              <ol className={styles.history}>
                {[...state.history].reverse().map((event) => (
                  <li key={event.id}>
                    <strong>{event.kind.replaceAll("_", " ")}</strong>
                    <span>{event.occurredAt} · {event.source}</span>
                    {event.decision && <span>{event.decision} · {event.reason}</span>}
                    {event.relatedMemoryId && <span>Memory: {event.relatedMemoryId}</span>}
                    {event.opportunityId && <span>Opportunity: {event.opportunityId}</span>}
                    {event.sourceMessageId && <span>Source message: {event.sourceMessageId}</span>}
                    {event.content && <p>{event.content}</p>}
                  </li>
                ))}
              </ol>
            ) : <p className={styles.muted}>No Presence History events yet.</p>}
          </section>
        </div>
      </div>
    </section>
  );
}

function Decision({ label, decision, reason }: { label: string; decision: string; reason: string }) {
  return (
    <div className={styles.decision}>
      <span>{label}</span>
      <strong className={decision === "SEND" ? styles.send : styles.noSend}>{decision}</strong>
      <small>{reason}</small>
    </div>
  );
}