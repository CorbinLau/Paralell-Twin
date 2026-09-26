"use client";

import { useEffect, useState } from "react";

type ReviewReport = {
  status: string;
  preflightStatus?: string;
  authenticatedIdentityFingerprint?: string;
  subscriberLinkFingerprint?: string | null;
  reviewSessionActive?: boolean;
  reviewDiagnostic?:
    | "COOKIE_NOT_PRESENT"
    | "COOKIE_INVALID_OR_UNVERIFIABLE"
    | "OPERATOR_MISMATCH"
    | "SUBSCRIBER_LINK_MISSING"
    | "REVIEW_ACTIVE";
  target?: { subscriberId: string; creatorSlug: string; existingFixtureSlug: string };
  resolvedReviewTarget?: { subscriberId: string; creatorSlug: string; existingFixtureSlug: string } | null;
  miraState?: { relationshipCount: number; messageCount: number; subscriptionCount: number };
  checks?: Record<string, boolean>;
};

export default function SubscriberReviewOperatorFlow() {
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/dev/subscriber-review", {
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
      });
      const data = await response.json() as ReviewReport;
      if (!response.ok) throw new Error("Review identity checks could not be completed.");
      setReport(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Review identity checks could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function startReview() {
    const expectedFingerprint = report?.authenticatedIdentityFingerprint;
    if (report?.status !== "PASS" || !expectedFingerprint) return;
    setBusy(true);
    setError(null);
    let postSucceeded = false;
    try {
      const response = await fetch("/api/dev/subscriber-review", {
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enter", expectedFingerprint }),
      });
      const result = await response.json() as ReviewReport;
      if (!response.ok) {
        setReport(result);
        throw new Error("Review session was not started. Re-run the checks and try again.");
      }

      postSucceeded = true;
      const verificationResponse = await fetch("/api/dev/subscriber-review", {
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
      });
      const verification = await verificationResponse.json() as ReviewReport;
      setReport(verification);
      const verifiedForSubscriberB =
        verificationResponse.ok &&
        verification.reviewSessionActive === true &&
        verification.reviewDiagnostic === "REVIEW_ACTIVE" &&
        verification.resolvedReviewTarget?.subscriberId === "beta-fixture-subscriber-b";
      if (!verifiedForSubscriberB) {
        const diagnostic = verification.reviewDiagnostic ?? "COOKIE_INVALID_OR_UNVERIFIABLE";
        setError(`Review activation failed: ${diagnostic}. No navigation occurred.`);
        return;
      }

      window.location.assign("/c/sample-mira");
    } catch (cause) {
      setError(postSucceeded
        ? "Review activation could not be verified: COOKIE_INVALID_OR_UNVERIFIABLE. No navigation occurred."
        : cause instanceof Error ? cause.message : "Review session was not started.");
    } finally {
      setBusy(false);
    }
  }

  async function exitReview() {
    const expectedFingerprint = report?.authenticatedIdentityFingerprint;
    if (!expectedFingerprint) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/dev/subscriber-review", {
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "exit", expectedFingerprint }),
      });
      if (!response.ok) throw new Error("Review session could not be cleared.");
      window.location.assign("/account");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Review session could not be cleared.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="subscriber-review-title" style={{ margin: "2rem 0", padding: "1rem", border: "1px solid #d9d3df", borderRadius: 12 }}>
      <h2 id="subscriber-review-title">Development Subscriber review</h2>
      <p>
        Uses the existing linked Subscriber B fixture for up to four hours. It changes no account links,
        subscriptions, or messages, and uses the normal Subscriber authorization checks.
      </p>
      {report && (
        <div aria-live="polite">
          <p>Preflight status: {report.preflightStatus ?? report.status}</p>
          <p>Review session: {report.reviewDiagnostic ?? "NOT_VERIFIED"}</p>
          {report.authenticatedIdentityFingerprint && (
            <p>Operator fingerprint: <code>{report.authenticatedIdentityFingerprint}</code></p>
          )}
          {report.subscriberLinkFingerprint && (
            <p>Existing Subscriber link fingerprint: <code>{report.subscriberLinkFingerprint}</code></p>
          )}
          {report.target && (
            <p>
              Target: {report.target.subscriberId} → /c/{report.target.creatorSlug}
              {" · "}fixture authorization: /chat/{report.target.existingFixtureSlug}
            </p>
          )}
          {report.miraState && (
            <p>
              Mira state before review: {report.miraState.relationshipCount} relationship(s),
              {" "}{report.miraState.messageCount} message(s), {report.miraState.subscriptionCount} subscription(s)
            </p>
          )}
          {report.checks && (
            <ul>
              {Object.entries(report.checks).map(([name, passed]) => (
                <li key={name}>{name}: {passed ? "PASS" : "STOP"}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {report?.reviewSessionActive ? (
        <>
          <a href="/c/sample-mira">Continue to Mira’s profile</a>
          <button type="button" onClick={exitReview} disabled={busy} style={{ marginLeft: "0.75rem" }}>
            {busy ? "Exiting…" : "Exit review session"}
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={startReview} disabled={busy || report?.status !== "PASS"}>
            {busy ? "Checking…" : "Enter as Subscriber B and open Mira"}
          </button>
          <button type="button" onClick={exitReview} disabled={busy || !report?.authenticatedIdentityFingerprint} style={{ marginLeft: "0.75rem" }}>
            Clear review session
          </button>
        </>
      )}
    </section>
  );
}