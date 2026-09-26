"use client";

import { useState } from "react";
import type { DevCookieTransportProbeStatus } from "@/lib/devCookieTransportProbe";

type ProbeResponse = {
  status?: string;
};

const probeEndpoint = "/api/dev/cookie-probe";

export default function DevCookieTransportProbe() {
  const [result, setResult] = useState<DevCookieTransportProbeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runProbe() {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const issueResponse = await fetch(probeEndpoint, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
      });
      if (!issueResponse.ok) throw new Error("Probe request failed.");
      await issueResponse.json() as ProbeResponse;

      const verificationResponse = await fetch(probeEndpoint, {
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
      });
      const verification = await verificationResponse.json() as ProbeResponse;
      if (
        !verificationResponse.ok ||
        (verification.status !== "PROBE_COOKIE_PRESENT" &&
          verification.status !== "PROBE_COOKIE_NOT_PRESENT")
      ) {
        throw new Error("Probe verification failed.");
      }
      setResult(verification.status);
    } catch {
      setError("Probe could not complete.");
    } finally {
      setBusy(false);
    }
  }

  async function clearProbeCookie() {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const response = await fetch(probeEndpoint, {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok) throw new Error("Probe cleanup failed.");
      await response.json() as ProbeResponse;
    } catch {
      setError("Probe cookie could not be cleared.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="cookie-transport-probe-title"
      style={{ margin: "2rem 0", padding: "1rem", border: "1px solid #d9d3df", borderRadius: 12 }}
    >
      <h2 id="cookie-transport-probe-title">Cookie transport probe</h2>
      <button type="button" onClick={runProbe} disabled={busy}>
        {busy ? "Running…" : "Run cookie transport probe"}
      </button>
      <button
        type="button"
        onClick={clearProbeCookie}
        disabled={busy}
        style={{ marginLeft: "0.75rem" }}
      >
        Clear probe cookie
      </button>
      {result && <p role="status">{result}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}