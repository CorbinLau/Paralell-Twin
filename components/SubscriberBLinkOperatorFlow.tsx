"use client";

import { useEffect, useState } from "react";
import { DEV_PROTECTED_MEDIA_REVIEW } from "@/lib/devProtectedMediaReviewFixture";

type ReassignmentReport = {
  status: string;
  role?: string | null;
  authenticatedIdentityFingerprint: string;
  subscriberLinkFingerprint: string | null;
  checks: Record<string, boolean>;
  linkReassigned: boolean;
  diagnostic?: {
    stage: string; reason: string; sqlState: string | null;
    rollback: string; discardConnection: boolean; commitOutcome: string;
  };
};
type OperatorReport = {
  status: string;
  authenticatedIdentityFingerprint?: string;
  subscriberALinkFingerprint?: string | null;
  creatorLinkFingerprints?: { creatorA: string | null; creatorB: string | null };
  checks?: Record<string, boolean>;
  linkCreated?: boolean;
  role?: string;
  reassignment?: ReassignmentReport;
};

export default function SubscriberBLinkOperatorFlow() {
  const [preflight, setPreflight] = useState<OperatorReport | null>(null);
  const [result, setResult] = useState<OperatorReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reassignmentResult, setReassignmentResult] = useState<ReassignmentReport | null>(null);
  const [accessChecks, setAccessChecks] = useState<Record<string, { status: number; expected: number }> | null>(null);

  async function runPreflight() {
    setBusy(true);
    setPreflight(null);
    setResult(null);
    setReassignmentResult(null);
    setAccessChecks(null);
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
  const reassignment = reassignmentResult ?? preflight?.reassignment;

  async function verifyAccess() {
    setBusy(true);
    setAccessChecks(null);
    setError(null);
    try {
      const accountResponse = await fetch("/api/dev/subscriber-b-link-preflight", { cache: "no-store" });
      const account = await accountResponse.json() as OperatorReport;
      setPreflight(account);
      setReassignmentResult(null);
      if (!accountResponse.ok || account.reassignment?.status !== "LINKED") {
        throw new Error("The current signed-in account is not the verified Subscriber B.");
      }
      const requests = [
        ["beta-b protected chat", "/api/chat/messages?relationship=beta-b", 200],
        ["beta-a protected chat", "/api/chat/messages?relationship=beta-a", 404],
        ["subscription-protected media (expected denied without ACTIVE subscription)", `/api/media/${DEV_PROTECTED_MEDIA_REVIEW.mediaId}`, 404],
      ] as const;
      const checks: Record<string, { status: number; expected: number }> = {};
      for (const [label, path, expected] of requests) {
        const response = await fetch(path, { cache: "no-store" });
        checks[label] = { status: response.status, expected };
        await response.body?.cancel();
      }
      setAccessChecks(checks);
      if (Object.values(checks).some((check) => check.status !== check.expected)) {
        setError("Access verification differs from the expected baseline. No subscriptions or entitlements were changed.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Access verification could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function reassignLink() {
    if (preflight?.reassignment?.status !== "PASS") return;
    setBusy(true);
    setError(null);
    setAccessChecks(null);
    try {
      const response = await fetch("/api/dev/subscriber-b-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reassign",
          expectedFingerprint: preflight.reassignment.authenticatedIdentityFingerprint,
        }),
      });
      const report = await response.json() as ReassignmentReport;
      setReassignmentResult(report);
      setPreflight(null);
      if (!response.ok || !report.linkReassigned) {
        setError("Reassignment stopped. Review the failed checks and run a fresh read-only preflight.");
        return;
      }
      await verifyAccess();
    } catch {
      setError("Reassignment outcome could not be confirmed. Run a fresh read-only preflight; do not retry blindly.");
    } finally {
      setBusy(false);
    }
  }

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
      {reassignment && (
        <div style={{ marginTop: "1.5rem" }}>
          <h3>Existing Subscriber B reassignment</h3>
          <p>Reassignment preflight: {reassignment.status}</p>
          {reassignment.diagnostic && (
            <p role="alert">
              Failure stage: {reassignment.diagnostic.stage}; reason: {reassignment.diagnostic.reason};
              SQLSTATE: {reassignment.diagnostic.sqlState ?? "not provided"};
              rollback: {reassignment.diagnostic.rollback};
              connection discarded: {reassignment.diagnostic.discardConnection ? "yes" : "no"}.
              {reassignment.diagnostic.commitOutcome === "unknown" &&
                " Commit outcome is unknown. Do not retry; run a fresh read-only preflight first."}
            </p>
          )}
          <p>Signed-in fingerprint: <code>{reassignment.authenticatedIdentityFingerprint}</code></p>
          <p>Current Subscriber B link: <code>{reassignment.subscriberLinkFingerprint ?? "missing"}</code></p>
          {reassignment.role === "subscriber" && <p>Current signed-in account: Subscriber B</p>}
          <ul>
            {Object.entries(reassignment.checks ?? {}).map(([name, passed]) => (
              <li key={name}>{name}: {passed ? "PASS" : "STOP"}</li>
            ))}
          </ul>
          <p>
            This transfers the existing Subscriber B link and all its existing relationships,
            including beta-b and sample-mira. The old identity loses Subscriber B access.
            Subscriber A, both Creators, relationships, messages and subscriptions are not changed.
          </p>
          <button type="button" onClick={reassignLink}
            disabled={busy || preflight?.reassignment?.status !== "PASS" || reassignmentResult?.linkReassigned}>
            Reassign existing Subscriber B link to this signed-in account
          </button>
          <button type="button" onClick={verifyAccess}
            disabled={busy || reassignment.status !== "LINKED"} style={{ marginLeft: "0.75rem" }}>
            Verify current-session access (read only)
          </button>
          {accessChecks && (
            <ul aria-live="polite">
              {Object.entries(accessChecks).map(([label, check]) => (
                <li key={label}>{label}: HTTP {check.status} — {check.status === check.expected ? "PASS" : "STOP"}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}