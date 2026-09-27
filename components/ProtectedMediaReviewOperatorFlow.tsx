"use client";

import { useEffect, useState } from "react";

type ReviewState = "READY" | "ACTIVE" | "INACTIVE" | "STOP";
type ReviewReport = {
  state: ReviewState;
  status?: string;
  authenticatedIdentityFingerprint?: string;
  manualReviewOnly?: boolean;
  priorState?: {
    subscription: string;
    creatorPublicationStatus: string;
    contentPublicationState: string;
  };
  checks?: Record<string, boolean>;
};

const mediaRoute = "/api/media/4421472d-c649-4507-b961-b26e04215915";

export default function ProtectedMediaReviewOperatorFlow() {
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/dev/protected-media-review", {
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
      });
      const data = await response.json() as ReviewReport;
      if (!response.ok) throw new Error("Protected-media review status could not be checked.");
      setReport(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Protected-media review status could not be checked.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function perform(action: "activate" | "deactivate" | "restore") {
    const expectedFingerprint = report?.authenticatedIdentityFingerprint ?? null;
    if (!expectedFingerprint) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/dev/protected-media-review", {
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, expectedFingerprint }),
      });
      const data = await response.json() as ReviewReport;
      if (!response.ok) throw new Error("Review action stopped; no partial fixture change was kept.");
      await refresh();
      if (action === "restore") {
        setReport((current) => current ? { ...current, state: "READY", priorState: data.priorState } : current);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Review action could not be completed.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const state = report?.state;
  const stateCopy = state === "READY"
    ? "Ready. No beta-b subscription row exists; the Creator profile and content are drafts."
    : state === "ACTIVE"
      ? "Temporary entitlement is ACTIVE. The Creator profile and media item are temporarily published in Development."
      : state === "INACTIVE"
        ? "Temporary entitlement is ENDED. The published item should be denied by the normal subscription check."
        : state === "STOP"
          ? "Preflight stopped. The fixture was not changed."
          : "Checking Development fixture…";

  return (
    <section aria-labelledby="protected-media-review-title" style={{ margin: "2rem 0", padding: "1rem", border: "1px solid #d9d3df", borderRadius: 12 }}>
      <h2 id="protected-media-review-title">Development protected-media entitlement review</h2>
      <p>
        <strong>DEVELOPMENT / MANUAL REVIEW ONLY.</strong> This fixture changes only the beta-b
        subscription row and temporarily publishes its existing profile and protected draft item so
        the normal media authorization can reach the subscription check. It creates no payment,
        commercial event, Gift, relationship, or account link.
      </p>
      {report?.priorState && (
        <p>
          Recorded prior state: subscription {report.priorState.subscription}; Creator profile{" "}
          {report.priorState.creatorPublicationStatus}; content {report.priorState.contentPublicationState}.
        </p>
      )}
      <p aria-live="polite">Fixture status: {stateCopy}</p>
      {report?.checks && (
        <ul>
          {Object.entries(report.checks).map(([name, passed]) => (
            <li key={name}>{name}: {passed ? "PASS" : "STOP"}</li>
          ))}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
      {state === "ACTIVE" || state === "INACTIVE" ? (
        <p>
          Subscriber B review route: <a href="/c/beta-b">/c/beta-b</a>. Direct protected stream:{" "}
          <a href={mediaRoute}>{mediaRoute}</a>. The stream should return 200 when ACTIVE and 404 when ENDED.
          Start the existing Subscriber B review session above before testing these links.
        </p>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginTop: "1rem" }}>
        {state === "READY" && (
          <button type="button" onClick={() => void perform("activate")} disabled={busy}>
            {busy ? "Working…" : "Activate temporary entitlement"}
          </button>
        )}
        {state === "ACTIVE" && (
          <>
            <button type="button" onClick={() => void perform("deactivate")} disabled={busy}>
              {busy ? "Working…" : "Set inactive for denial check"}
            </button>
            <button type="button" onClick={() => void perform("restore")} disabled={busy}>
              Restore exact prior state
            </button>
          </>
        )}
        {state === "INACTIVE" && (
          <>
            <button type="button" onClick={() => void perform("activate")} disabled={busy}>
              {busy ? "Working…" : "Reactivate for access check"}
            </button>
            <button type="button" onClick={() => void perform("restore")} disabled={busy}>
              Restore exact prior state
            </button>
          </>
        )}
        <button type="button" onClick={() => void refresh()} disabled={busy}>
          Refresh status
        </button>
      </div>
    </section>
  );
}