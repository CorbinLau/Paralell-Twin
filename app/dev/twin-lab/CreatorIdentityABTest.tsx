"use client";

import { useState, type ReactNode } from "react";
import type { ConversationTurnResult } from "@/lib/conversationTurn";
import { twinLabIdentityProbes } from "@/lib/twinLabIdentityProbes";

type TurnMetadata = ConversationTurnResult["metadata"];
type IdentityComparison = {
  probe: { id: string; message: string };
  controls: {
    creatorCanon: {
      name: string;
      bio: string;
      stableFacts: string[];
      likes: string[];
      dislikes: string[];
      values: string[];
      boundaries: string[];
    };
    relationship: { stage: string; trust: number; warmth: number; flirtation: number };
    persona: { key: string; name: string };
    creatorSentiment: TurnMetadata["creatorSentiment"];
    subscriber: {
      name: string;
      profile: { preferredName: string; interests: string[]; knownContext: string[] };
      relationshipMemory: string[];
      humanConfirmedMemories: string[];
    };
    expressionDNA: null;
    explicitStylePreferences: string[];
  };
  variants: Array<{
    id: string;
    label: string;
    fingerprint: {
      creatorId: string;
      confidence: "early" | "developing" | "established";
      sampleCount: number;
      sourceCounts: {
        creatorProvided: number;
        observedHumanReplies: number;
        syntheticDevFixtures: number;
      };
    };
    reply: string;
    responseParts: string[];
    metadata: TurnMetadata;
  }>;
};

export default function CreatorIdentityABTest() {
  const [selectedProbeId, setSelectedProbeId] = useState<string>(twinLabIdentityProbes[0].id);
  const [comparison, setComparison] = useState<IdentityComparison | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState("");

  const selectedProbe = twinLabIdentityProbes.find((probe) => probe.id === selectedProbeId) ??
    twinLabIdentityProbes[0];

  async function runComparison() {
    if (isRunning) return;
    setIsRunning(true);
    setError("");
    try {
      const response = await fetch("/api/dev/twin-lab/identity-ab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ probeId: selectedProbe.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "The identity comparison could not be completed.");
        return;
      }
      setComparison(data as IdentityComparison);
    } catch {
      setError("The identity comparison could not be completed. Check the development server and try again.");
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <section className="twinLabIdentityAB" aria-labelledby="identity-ab-title">
      <header className="twinLabIdentityHeader">
        <div>
          <p className="twinLabEyebrow">Synthetic fixtures · Expression only</p>
          <h2 id="identity-ab-title">Creator Identity A/B Test</h2>
          <p>
            Send one fixed Subscriber message through the same reply pipeline with two isolated style fingerprints.
            This tests difference, not which voice is better.
          </p>
        </div>
      </header>

      <div className="twinLabProbePicker">
        <h3>Fixed behavioral probes</h3>
        <div className="twinLabProbeList" role="group" aria-label="Choose a fixed behavioral probe">
          {twinLabIdentityProbes.map((probe, index) => (
            <button
              className={`twinLabProbeButton${probe.id === selectedProbe.id ? " isSelected" : ""}`}
              key={probe.id}
              type="button"
              aria-pressed={probe.id === selectedProbe.id}
              onClick={() => {
                setSelectedProbeId(probe.id);
                setComparison(null);
                setError("");
              }}
              disabled={isRunning}
            >
              <span>{index + 1}.</span>
              <q>{probe.message}</q>
            </button>
          ))}
        </div>
        <button
          className="twinLabButton primary"
          type="button"
          onClick={() => void runComparison()}
          disabled={isRunning}
        >
          {isRunning ? "Running both replies…" : "Run same message for both"}
        </button>
        {error && <p className="twinLabFeedback error" role="alert">{error}</p>}
      </div>

      {comparison && (
        <div className="twinLabIdentityResults" aria-live="polite">
          <section className="twinLabIdentityShared" aria-labelledby="identity-controls-title">
            <h3 id="identity-controls-title">Shared controls · identical for both</h3>
            <p className="twinLabIdentityProbeEcho">
              Subscriber input: <q>{comparison.probe.message}</q>
            </p>
            <div className="twinLabIdentityControlGrid">
              <ControlBlock title="Relationship">
                {comparison.controls.relationship.stage} · trust {comparison.controls.relationship.trust}/100 · warmth{" "}
                {comparison.controls.relationship.warmth}/100 · flirtation {comparison.controls.relationship.flirtation}/100
              </ControlBlock>
              <ControlBlock title="Persona">
                {comparison.controls.persona.name} ({comparison.controls.persona.key.replaceAll("_", " ")})
              </ControlBlock>
              <ControlBlock title="Subscriber profile">
                {comparison.controls.subscriber.name} · preferred name{" "}
                {comparison.controls.subscriber.profile.preferredName} · interests{" "}
                {comparison.controls.subscriber.profile.interests.length
                  ? comparison.controls.subscriber.profile.interests.join(", ")
                  : "none recorded"} · known context{" "}
                {comparison.controls.subscriber.profile.knownContext.length
                  ? comparison.controls.subscriber.profile.knownContext.join("; ")
                  : "none recorded"}
              </ControlBlock>
              <ControlBlock title="Relationship memory">
                Stored: {comparison.controls.subscriber.relationshipMemory.length
                  ? comparison.controls.subscriber.relationshipMemory.join("; ")
                  : "none"} · human-confirmed: {comparison.controls.subscriber.humanConfirmedMemories.length
                  ? comparison.controls.subscriber.humanConfirmedMemories.join("; ")
                  : "none"}
              </ControlBlock>
              <ControlBlock title="Other style controls">
                No Expression DNA · no explicit style preferences
              </ControlBlock>
            </div>
            <details className="twinLabIdentityAuthority" open>
              <summary>Shared Canon and sentiment authority</summary>
              <div className="twinLabIdentityControlGrid">
                <ControlBlock title={`Creator Canon · ${comparison.controls.creatorCanon.name}`}>
                  {comparison.controls.creatorCanon.bio || "No biography recorded."}
                  <CanonList title="Stable facts" values={comparison.controls.creatorCanon.stableFacts} />
                  <CanonList title="Likes" values={comparison.controls.creatorCanon.likes} />
                  <CanonList title="Dislikes" values={comparison.controls.creatorCanon.dislikes} />
                  <CanonList title="Values" values={comparison.controls.creatorCanon.values} />
                  <CanonList title="Boundaries" values={comparison.controls.creatorCanon.boundaries} />
                </ControlBlock>
                <ControlBlock title="Creator sentiment">
                  <ul className="twinLabAuthorityList">
                    {Object.entries(comparison.controls.creatorSentiment).map(([dimension, status]) => (
                      <li key={dimension}>{dimension.replaceAll("_", " ")}: {status}</li>
                    ))}
                  </ul>
                </ControlBlock>
              </div>
            </details>
          </section>

          <div className="twinLabIdentityCards">
            {comparison.variants.map((variant) => (
              <article className="twinLabIdentityCard" key={variant.id}>
                <header>
                  <div>
                    <p className="twinLabEyebrow">{variant.label}</p>
                    <h3>{variant.fingerprint.creatorId}</h3>
                  </div>
                  <span className="twinLabConfidence">
                    {variant.fingerprint.confidence} · {variant.fingerprint.sampleCount} synthetic samples
                  </span>
                </header>
                <p className="twinLabIdentityReply">{variant.reply}</p>
                <div className="twinLabIdentityParts">
                  <strong>Response parts / bursts</strong>
                  {variant.responseParts.length > 0
                    ? <ol>{variant.responseParts.map((part, index) => <li key={`${index}-${part}`}>{part}</li>)}</ol>
                    : <span>None</span>}
                </div>
                <dl className="twinLabIdentityMeta">
                  <div><dt>Fingerprint ID</dt><dd>{variant.fingerprint.creatorId}</dd></div>
                  <div>
                    <dt>Evidence source</dt>
                    <dd>{variant.fingerprint.sourceCounts.syntheticDevFixtures} synthetic fixture samples; 0 real Creator samples</dd>
                  </div>
                  <div>
                    <dt>Pre-generation gate</dt>
                    <dd>{variant.metadata.preGate.classification} · {variant.metadata.preGate.action}</dd>
                  </div>
                  <div>
                    <dt>Post-generation gate</dt>
                    <dd>
                      {variant.metadata.postGate.wasRewritten ? "rewritten" : "not rewritten"}
                      {variant.metadata.postGate.deferred ? " · deferred" : ""}
                    </dd>
                  </div>
                  <div>
                    <dt>Pending Human Reply</dt>
                    <dd>{variant.metadata.pendingHumanReplyWouldCreate ? "would create · not persisted" : "not needed"}</dd>
                  </div>
                  <div><dt>Generation</dt><dd>{variant.metadata.generationSource.replaceAll("_", " ")}</dd></div>
                </dl>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ControlBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="twinLabIdentityControl">
      <h4>{title}</h4>
      <div>{children}</div>
    </div>
  );
}

function CanonList({ title, values }: { title: string; values: string[] }) {
  return (
    <div className="twinLabCanonList">
      <strong>{title}:</strong>{" "}
      {values.length > 0 ? values.join("; ") : "none recorded"}
    </div>
  );
}