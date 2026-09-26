"use client";

import { useCallback, useEffect, useState } from "react";

type PreviewState = { creatorAway: boolean; simulatedNow: string; updatedAt: string };
type Memory = {
  id: string;
  type: string;
  content: string;
  evidenceCount: number;
  dueAt: string | null;
  status: "active" | "resolved";
  resolution?: string | null;
};
type Event = {
  evaluatedAt: string;
  decision: "SEND" | "NO_SEND";
  reason: string;
  modality: string;
  delivered: boolean;
  relatedMemoryId?: string;
};
type Scenario = {
  relationship?: { slug: string; subscriberName: string };
  state?: PreviewState;
  settings?: { proactivePresenceEnabled: boolean; syntheticVoicePermitted: boolean };
  memories?: Memory[];
  history?: Event[];
};

export default function CreatorBPresencePreview({
  refreshKey,
  onDelivered,
}: {
  refreshKey: number;
  onDelivered: () => void;
}) {
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/dev/subscriber-experience", { cache: "no-store" });
      if (!response.ok) throw new Error("Creator B development controls are unavailable for this account.");
      const data = await response.json() as Scenario;
      setScenario(data);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Development preview unavailable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh, refreshKey]);

  async function act(action: "away" | "return" | "advance" | "evaluate") {
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/dev/subscriber-experience", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await response.json() as {
        error?: string;
        state?: PreviewState;
        event?: Event;
      };
      if (!response.ok) throw new Error(data.error ?? "Development action failed.");
      if (action === "evaluate" && data.event) {
        setNotice(data.event.decision === "SEND" && data.event.delivered
          ? `Presence delivered in the conversation · ${data.event.modality}.`
          : `No message sent · ${data.event.reason}.`);
        if (data.event.decision === "SEND" && data.event.delivered) onDelivered();
      } else {
        setNotice(action === "advance"
          ? "Simulation advanced 25 hours."
          : action === "away" ? "Creator marked unavailable in this development simulation."
            : "Creator marked returned.");
      }
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Development action failed.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="creatorBPreview" aria-labelledby="creator-b-preview-title">
      <div className="creatorBPreviewTop">
        <div>
          <span className="kicker">Development only · Creator B fixture</span>
          <h2 id="creator-b-preview-title">
            {scenario?.relationship?.subscriberName ?? "Subscriber"} relationship scenario
          </h2>
          <p>Use the existing chat above to act as the isolated development Subscriber.</p>
        </div>
        <span className={`presenceStatePill ${scenario?.state?.creatorAway ? "away" : ""}`}>
          {scenario?.state?.creatorAway ? "Creator away" : "Creator available"}
        </span>
      </div>
      <div className="creatorBPreviewActions">
        <button type="button" onClick={() => void act("away")} disabled={working || loading}>Simulate Creator away</button>
        <button type="button" onClick={() => void act("advance")} disabled={working || loading}>Advance 25 hours</button>
        <button type="button" onClick={() => void act("evaluate")} disabled={working || loading}>Evaluate Presence now</button>
        <button type="button" onClick={() => void act("return")} disabled={working || loading}>Creator returns</button>
      </div>
      {scenario?.state && (
        <p className="creatorBPreviewClock">
          Simulation time: <time dateTime={scenario.state.simulatedNow}>
            {new Date(scenario.state.simulatedNow).toLocaleString()}
          </time>
          {" · "}
          Presence {scenario.settings?.proactivePresenceEnabled ? "enabled" : "disabled in Creator settings"}
          {scenario.settings?.syntheticVoicePermitted ? " · Synthetic voice permitted" : ""}
        </p>
      )}
      {notice && <p className="creatorBPreviewNotice" role="status">{notice}</p>}
      {error && <p className="chatError" role="alert">{error}</p>}

      <div className="creatorBPreviewMemory">
        <strong>Relationship memory</strong>
        {loading && <span>Loading memory…</span>}
        {!loading && (scenario?.memories?.length ?? 0) === 0 && <span>No relationship memory captured yet.</span>}
        {scenario?.memories?.map((memory) => (
          <div className="creatorBMemoryRow" key={memory.id}>
            <span className={`memoryStatus ${memory.status}`}>{memory.status === "resolved" ? "Resolved" : memory.type}</span>
            <span>{memory.content}</span>
            <small>
              {memory.evidenceCount} evidence{memory.evidenceCount === 1 ? "" : " items"}
              {memory.dueAt ? ` · due ${new Date(memory.dueAt).toLocaleString()}` : ""}
              {memory.resolution ? ` · ${memory.resolution}` : ""}
            </small>
          </div>
        ))}
      </div>
      <details className="creatorBPreviewHistory">
        <summary>Development Presence history</summary>
        {scenario?.history?.length ? (
          <ol>
            {scenario.history.map((item, index) => (
              <li key={`${item.evaluatedAt}-${index}`}>
                <time dateTime={item.evaluatedAt}>{new Date(item.evaluatedAt).toLocaleString()}</time>
                {" · "}{item.decision} · {item.reason} · {item.modality}
                {item.delivered ? " · delivered" : ""}
              </li>
            ))}
          </ol>
        ) : <p>No Presence evaluations recorded.</p>}
      </details>
    </section>
  );
}