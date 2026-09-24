"use client";

import { useEffect, useState } from "react";

type OperatorReport = {
  status: string;
  authenticatedIdentityFingerprint?: string;
  subscriberALinkFingerprint?: string | null;
  creatorLinkFingerprints?: { creatorA: string | null; creatorB: string | null };
  checks?: Record<string, boolean>;
  linkCreated?: boolean;
  role?: string;
};

export default function SubscriberBLinkOperatorFlow() {
  const [preflight, setPreflight] = useState<OperatorReport | null>(null);
  const [result, setResult] = useState<OperatorReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runPreflight() {
    setBusy(true);
    setPreflight(null);
    setResult(null);
    setError(null);
    try {
      const response = await fetch("/api/dev/subscriber-b-link-preflight", { cache: "no-store" });
      const report = await response.json() as OperatorReport;
      if (!response.ok) throw new Error("Preflight could not be completed.");
      setPreflight(report);
    } catch {
      setError("Preflight could not be completed. No link was created.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void runPreflight();
  }, []);

  async function createLink() {
    const expectedFingerprint = preflight?.authenticatedIdentityFingerprint;
    if (preflight?.status !== "PASS" || !expectedFingerprint) return;

    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/dev/subscriber-b-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedFingerprint }),
      });
      const report = await response.json() as OperatorReport;
      setResult(report);
      if (!response.ok) {
        setPreflight(null);
        setError("The link was not created. Review the checks and run a fresh preflight.");
      }
    } catch {
      setPreflight(null);
      setResult(null);
      setError("The link action could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  const activeReport = result ?? preflight;

  return (
    <section aria-labelledby="subscriber-b-link-title" style={{ margin: "2rem 0" }}>
      <h2 id="subscriber-b-link-title">Subscriber B account link</h2>
      <p>This development-only preflight uses the signed-in request and displays only sanitized fingerprints.</p>
      <button type="button" onClick={runPreflight} disabled={busy}>
        {busy && !result ? "Checking…" : "Run Subscriber B read-only preflight"}
      </button>
      {activeReport && (
        <div aria-live="polite" style={{ marginTop: "1rem" }}>
          <p>Subscriber B preflight: {activeReport.status}</p>
          {activeReport.authenticatedIdentityFingerprint && (
            <p>Authenticated identity fingerprint: <code>{activeReport.authenticatedIdentityFingerprint}</code></p>
          )}
          {activeReport.subscriberALinkFingerprint && (
            <p>Preserved Subscriber A link fingerprint: <code>{activeReport.subscriberALinkFingerprint}</code></p>
          )}
          {activeReport.creatorLinkFingerprints && (
            <p>
              Creator link fingerprints: A <code>{activeReport.creatorLinkFingerprints.creatorA ?? "missing"}</code>
              {" · "}B <code>{activeReport.creatorLinkFingerprints.creatorB ?? "missing"}</code>
            </p>
          )}
          {activeReport.checks && (
            <ul>
              {Object.entries(activeReport.checks).map(([name, passed]) => (
                <li key={name}>{name}: {passed ? "PASS" : "STOP"}</li>
              ))}
            </ul>
          )}
          {activeReport.linkCreated && <p>Link created with role: {activeReport.role}</p>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        onClick={createLink}
        disabled={busy || preflight?.status !== "PASS" || result?.status === "LINKED"}
        style={{ marginTop: "0.75rem" }}
      >
        Create Subscriber B link
      </button>
    </section>
  );
}