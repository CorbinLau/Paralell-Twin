"use client";

import { useState } from "react";

type LabVariant = {
  reply: string;
  authorityResult: {
    classification: string;
    action: string;
    wasRewritten: boolean;
    deferred: boolean;
    pendingHumanReplyWouldCreate: boolean;
  };
  fingerprintGuidance: string;
  expressionGuidance: string;
  semanticConstraints: string[];
};

type LabPair = {
  prompt: string;
  baseline: LabVariant;
  calibrated: LabVariant;
};

type LabResponse = {
  context: {
    canon: {
      name: string;
      bio: string;
      stableFacts: string[];
      likes: string[];
      dislikes: string[];
      values: string[];
      boundaries: string[];
    };
    persona: { key: string; name: string };
    relationship: { stage: string; trust: number; warmth: number; flirtation: number };
    subscriber: { name: string; history: string[]; humanConfirmedMemories: string[] };
    creatorSentiment: Record<string, string>;
    expressionDNA: { id: string; provenance: string };
    fingerprint: {
      sampleCount: number;
      confidence: string;
      evidenceSufficiency: { calibration: string; realWorld: string };
      sourceCounts: Record<string, number>;
    };
  };
  semanticConstraints: string[];
  pairs: LabPair[];
};

export default function CalibrationBeforeAfterLab() {
  const [result, setResult] = useState<LabResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  async function runLab() {
    setRunning(true);
    setError("");
    try {
      const response = await fetch("/api/dev/twin-lab/calibration-before-after", {
        method: "POST",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const body = await response.json();
      if (!response.ok) {
        setError(typeof body.error === "string" ? body.error : "The comparison could not be run.");
        return;
      }
      setResult(body as LabResponse);
    } catch {
      setError("The comparison could not be run. Check the development server and try again.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="calibrationLab" aria-labelledby="calibration-lab-title">
      <header className="calibrationLabHeader">
        <div>
          <p className="twinLabEyebrow">Development only · Behavioral inspection</p>
          <h2 id="calibration-lab-title">Calibration before / after</h2>
          <p>Run the same eight unseen messages through a baseline and a calibrated expression profile.</p>
        </div>
        <button className="twinLabButton primary" type="button" onClick={runLab} disabled={running}>
          {running ? "Running comparisons…" : result ? "Run again" : "Run comparison"}
        </button>
      </header>

      <div className="calibrationLabNotice" role="note">
        Only the linguistic fingerprint changes. This is for inspection, not scoring.
      </div>
      {error && <p className="twinLabFeedback error" role="alert">{error}</p>}

      {result && (
        <>
          <dl className="calibrationLabContext">
            <div><dt>Persona</dt><dd>{result.context.persona.name}</dd></div>
            <div><dt>Relationship</dt><dd>{result.context.relationship.stage}</dd></div>
            <div><dt>Sentiment authority</dt><dd>Shared between both replies</dd></div>
            <div>
              <dt>Fingerprint evidence</dt>
              <dd>
                {result.context.fingerprint.sampleCount} samples · {result.context.fingerprint.confidence} ·
                {" "}calibration {result.context.fingerprint.evidenceSufficiency.calibration} /
                {" "}real-world {result.context.fingerprint.evidenceSufficiency.realWorld}
              </dd>
            </div>
          </dl>
          <details className="calibrationLabSharedContext">
            <summary>Inspect the shared Canon, Persona, relationship and Subscriber context</summary>
            <pre>{JSON.stringify({
              canon: result.context.canon,
              persona: result.context.persona,
              relationship: result.context.relationship,
              subscriber: result.context.subscriber,
              creatorSentimentAuthority: result.context.creatorSentiment,
              expressionDNA: result.context.expressionDNA,
              fingerprintEvidenceSources: result.context.fingerprint.sourceCounts,
            }, null, 2)}</pre>
          </details>
          <ul className="calibrationLabConstraints">
            {result.semanticConstraints.map((constraint) => <li key={constraint}>{constraint}</li>)}
          </ul>

          <div className="calibrationLabPairs">
            {result.pairs.map((pair) => (
              <article className="calibrationLabPair" key={pair.prompt}>
                <h3 className="calibrationLabPrompt">{pair.prompt}</h3>
                <div className="calibrationLabColumns">
                  <LabColumn title="BASELINE" variant={pair.baseline} />
                  <LabColumn title="CALIBRATED" variant={pair.calibrated} />
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function LabColumn({ title, variant }: { title: string; variant: LabVariant }) {
  return (
    <section className="calibrationLabColumn" aria-label={title}>
      <h4>{title}</h4>
      <p className="calibrationLabReply">{variant.reply}</p>
      <dl className="calibrationLabAuthority">
        <div><dt>Authority result</dt><dd>{variant.authorityResult.classification} · {variant.authorityResult.action}</dd></div>
        <div><dt>Rewritten / deferred</dt><dd>{variant.authorityResult.wasRewritten ? "Yes" : "No"} / {variant.authorityResult.deferred ? "Yes" : "No"}</dd></div>
        <div><dt>Human reply</dt><dd>{variant.authorityResult.pendingHumanReplyWouldCreate ? "Would be created" : "Not needed"}</dd></div>
      </dl>
      <details>
        <summary>Fingerprint and expression guidance</summary>
        <pre>{variant.fingerprintGuidance}</pre>
        <pre>{variant.expressionGuidance}</pre>
      </details>
    </section>
  );
}