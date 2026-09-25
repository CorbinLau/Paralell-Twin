"use client";

import { useState, type FormEvent } from "react";
import type { ConversationTurnResult } from "@/lib/conversationTurn";
import {
  twinLabScenarios,
  type TwinLabScenario,
  type TwinLabTranscriptEntry,
} from "@/lib/twinLabScenarios";
import CreatorIdentityABTest from "./CreatorIdentityABTest";
import SequentialIdentityABTest from "./SequentialIdentityABTest";
import CalibrationBeforeAfterLab from "./CalibrationBeforeAfterLab";

type TurnMetadata = ConversationTurnResult["metadata"];
type TranscriptItem = TwinLabTranscriptEntry & {
  question?: string;
  metadata?: TurnMetadata;
};
type TwinLabMode = "conversation" | "identity-ab" | "identity-ab-sequential" | "calibration-before-after";

function copyTranscript(
  scenario: TwinLabScenario,
  transcript: TranscriptItem[],
  pendingHumanReplies: string[],
) {
  let turnNumber = 0;
  return {
    format: "twin-conversation-lab",
    version: 1,
    exportedAt: new Date().toISOString(),
    scenario: {
      id: scenario.id,
      title: scenario.title,
      stage: scenario.stage,
      relationshipMetrics: scenario.relationshipMetrics,
      personaKey: scenario.personaKey,
      sentiment: scenario.sentiment,
    },
    transcript: transcript.map(({ sender, text }) => ({ sender, text })),
    turns: transcript.flatMap((entry, index) => entry.metadata
      ? [{
          turn: ++turnNumber,
          subscriberMessage: entry.question ?? "",
          twinReply: entry.text,
          metadata: entry.metadata,
        }]
      : []),
    pendingHumanReplies,
  };
}

export default function TwinConversationLab() {
  const [selectedId, setSelectedId] = useState(twinLabScenarios[0].id);
  const [mode, setMode] = useState<TwinLabMode>("conversation");
  const scenario = twinLabScenarios.find((item) => item.id === selectedId) ?? twinLabScenarios[0];

  return (
    <main className="twinLab">
      <header className="twinLabHeader">
        <div>
          <p className="twinLabEyebrow">Internal testing · Development only</p>
          <h1>Twin Conversation Lab</h1>
          <p className="twinLabSubhead">
            Test realistic multi-turn conversations through the production reply pipeline.
          </p>
        </div>
        <div className="twinLabNotice" role="note">
          Test turns and pending-reply decisions stay in this browser. Nothing is written to Emma/Alex’s conversation.
        </div>
      </header>

      <nav className="twinLabModeSwitch" aria-label="Twin Lab modes">
        <button
          type="button"
          aria-pressed={mode === "conversation"}
          className={mode === "conversation" ? "isSelected" : ""}
          onClick={() => setMode("conversation")}
        >
          Conversation scenarios
        </button>
        <button
          type="button"
          aria-pressed={mode === "identity-ab"}
          className={mode === "identity-ab" ? "isSelected" : ""}
          onClick={() => setMode("identity-ab")}
        >
          Creator Identity A/B
        </button>
        <button
          type="button"
          aria-pressed={mode === "identity-ab-sequential"}
          className={mode === "identity-ab-sequential" ? "isSelected" : ""}
          onClick={() => setMode("identity-ab-sequential")}
        >
          Sequential Identity A/B
        </button>
        <button
          type="button"
          aria-pressed={mode === "calibration-before-after"}
          className={mode === "calibration-before-after" ? "isSelected" : ""}
          onClick={() => setMode("calibration-before-after")}
        >
          Calibration before / after
        </button>
      </nav>

      {mode === "calibration-before-after" ? (
        <CalibrationBeforeAfterLab />
      ) : mode === "identity-ab-sequential" ? (
        <SequentialIdentityABTest />
      ) : mode === "identity-ab" ? (
        <CreatorIdentityABTest />
      ) : (
        <div className="twinLabLayout">
          <aside className="twinLabSidebar" aria-label="Conversation scenarios">
            <h2>Scenarios</h2>
            <div className="twinLabScenarioList">
              {twinLabScenarios.map((item) => (
                <button
                  className={`twinLabScenarioButton${item.id === selectedId ? " isSelected" : ""}`}
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === selectedId}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className="twinLabScenarioLabel">{item.label}</span>
                  <span className="twinLabScenarioDescription">{item.description}</span>
                </button>
              ))}
            </div>
            <div className="twinLabFixture">
              <h3>Test relationship state</h3>
              <dl>
                <div><dt>Stage</dt><dd>{scenario.stage}</dd></div>
                <div><dt>Trust</dt><dd>{scenario.relationshipMetrics.trust}/100</dd></div>
                <div><dt>Warmth</dt><dd>{scenario.relationshipMetrics.warmth}/100</dd></div>
                <div><dt>Flirtation</dt><dd>{scenario.relationshipMetrics.flirtation}/100</dd></div>
                <div><dt>Persona</dt><dd>{scenario.personaKey.replaceAll("_", " ")}</dd></div>
              </dl>
              <details className="twinLabSentiment">
                <summary>Creator sentiment fixture</summary>
                <dl>
                  {Object.entries(scenario.sentiment).map(([dimension, status]) => (
                    <div key={dimension}>
                      <dt>{dimension.replaceAll("_", " ")}</dt>
                      <dd>{status}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </div>
          </aside>

          <ScenarioSession key={scenario.id} scenario={scenario} />
        </div>
      )}
    </main>
  );
}

function ScenarioSession({ scenario }: { scenario: TwinLabScenario }) {
  const [transcript, setTranscript] = useState<TranscriptItem[]>(() =>
    scenario.initialTranscript.map((entry) => ({ ...entry })),
  );
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [pendingHumanReplies, setPendingHumanReplies] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || isSending) return;

    setIsSending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/dev/twin-lab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId: scenario.id,
          message,
          history: transcript.map((entry) => ({
            role: entry.sender === "subscriber" ? "user" : "assistant",
            content: entry.text,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "The test turn could not be completed.");
        return;
      }
      const metadata = data.metadata as TurnMetadata;
      setTranscript((current) => [
        ...current,
        { sender: "subscriber", text: message },
        { sender: "twin", text: data.reply, question: message, metadata },
      ]);
      if (metadata.pendingHumanReplyWouldCreate) {
        setPendingHumanReplies((current) => [...current, message]);
      }
      setDraft("");
    } catch {
      setError("The test turn could not be completed. Check the development server and try again.");
    } finally {
      setIsSending(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(copyTranscript(scenario, transcript, pendingHumanReplies), null, 2),
      );
      setNotice("Transcript and turn metadata copied.");
      setError("");
    } catch {
      setError("Clipboard access was unavailable. Download the JSON export instead.");
    }
  }

  function handleDownload() {
    const payload = JSON.stringify(copyTranscript(scenario, transcript, pendingHumanReplies), null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `twin-conversation-${scenario.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Transcript and turn metadata downloaded.");
    setError("");
  }

  function resetConversation() {
    setTranscript(scenario.initialTranscript.map((entry) => ({ ...entry })));
    setDraft("");
    setPendingHumanReplies([]);
    setNotice("Conversation reset to its scenario fixture.");
    setError("");
  }

  return (
    <section className="twinLabSession" aria-labelledby="scenario-title">
      <div className="twinLabSessionHeader">
        <div>
          <p className="twinLabEyebrow">Selected scenario</p>
          <h2 id="scenario-title">{scenario.title}</h2>
          <p>{scenario.description}</p>
        </div>
        <div className="twinLabToolbar">
          <button className="twinLabButton secondary" type="button" onClick={resetConversation}>
            Reset
          </button>
          <button className="twinLabButton secondary" type="button" onClick={handleCopy}>
            Copy JSON
          </button>
          <button className="twinLabButton secondary" type="button" onClick={handleDownload}>
            Download JSON
          </button>
        </div>
      </div>

      <div className="twinLabTranscript" aria-label="Raw conversation transcript">
        {transcript.length === 0 ? (
          <div className="twinLabEmpty">
            <p>No opening messages in this scenario.</p>
            <p>Send a message or choose a suggested prompt to start.</p>
          </div>
        ) : transcript.map((entry, index) => (
          <article
            className={`twinLabMessage ${entry.sender === "subscriber" ? "fromSubscriber" : "fromTwin"}`}
            key={`${index}-${entry.sender}`}
          >
            <div className="twinLabMessageLabel">
              {entry.sender === "subscriber" ? "Alex · Subscriber" : "Emma · Twin"}
            </div>
            <p className="twinLabMessageText">{entry.text}</p>
            {entry.metadata && <TurnInspection metadata={entry.metadata} />}
          </article>
        ))}
      </div>

      {pendingHumanReplies.length > 0 && (
        <section className="twinLabPendingQueue" aria-labelledby="pending-queue-title">
          <div>
            <h3 id="pending-queue-title">Pending Human Replies · lab only</h3>
            <p>These questions would be handed to the Creator. They are not saved to the database.</p>
          </div>
          <ol>
            {pendingHumanReplies.map((question, index) => (
              <li key={`${index}-${question}`}>{question}</li>
            ))}
          </ol>
        </section>
      )}

      <div className="twinLabComposerSection">
        <div className="twinLabSuggestions" aria-label="Suggested test messages">
          {scenario.suggestedMessages.map((suggestion) => (
            <button
              className="twinLabSuggestion"
              key={suggestion}
              type="button"
              onClick={() => setDraft(suggestion)}
              disabled={isSending}
            >
              {suggestion}
            </button>
          ))}
        </div>
        <form className="twinLabComposer" onSubmit={sendMessage}>
          <label htmlFor="twin-lab-message">Your next message</label>
          <textarea
            id="twin-lab-message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Write a message for this test conversation"
            disabled={isSending}
          />
          <div className="twinLabComposerFooter">
            <span>{draft.length}/2000 characters</span>
            <button className="twinLabButton primary" type="submit" disabled={isSending || !draft.trim()}>
              {isSending ? "Running turn…" : "Run turn"}
            </button>
          </div>
        </form>
        {error && <p className="twinLabFeedback error" role="alert">{error}</p>}
        {notice && <p className="twinLabFeedback success" role="status">{notice}</p>}
      </div>
    </section>
  );
}

function TurnInspection({ metadata }: { metadata: TurnMetadata }) {
  const sentimentEntries = Object.entries(metadata.creatorSentiment);

  return (
    <details className="twinLabInspection">
      <summary>Structured turn metadata</summary>
      <dl className="twinLabMetadataGrid">
        <div><dt>Relationship stage</dt><dd>{metadata.relationship.stage}</dd></div>
        <div><dt>Persona</dt><dd>{metadata.persona.name}</dd></div>
        <div><dt>Pre-generation gate</dt><dd>{metadata.preGate.classification} · {metadata.preGate.action}</dd></div>
        <div><dt>Post-generation rewrite</dt><dd>{metadata.postGate.wasRewritten ? "Yes" : "No"}</dd></div>
        <div><dt>Deferred to human</dt><dd>{metadata.postGate.deferred ? "Yes" : "No"}</dd></div>
        <div>
          <dt>Pending Human Reply</dt>
          <dd>{metadata.pendingHumanReplyWouldCreate ? "Would enqueue · not persisted" : "Not needed"}</dd>
        </div>
        <div><dt>Generation</dt><dd>{metadata.generationSource.replaceAll("_", " ")}</dd></div>
        <div>
          <dt>Expression DNA</dt>
          <dd>{metadata.expressionDNA
            ? `${metadata.expressionDNA.id} · ${metadata.expressionDNA.provenance.replaceAll("_", " ")}`
            : "None"}</dd>
        </div>
        <div className="wide">
          <dt>Relationship metrics</dt>
          <dd>
            Trust {metadata.relationship.trust}/100 · Warmth {metadata.relationship.warmth}/100 ·
            {" "}Flirtation {metadata.relationship.flirtation}/100
          </dd>
        </div>
        <div className="wide">
          <dt>Response parts</dt>
          <dd>{metadata.responseParts.length
            ? metadata.responseParts.map((part, index) => <span className="twinLabPart" key={`${index}-${part}`}>{part}</span>)
            : "None"}</dd>
        </div>
        <div className="wide">
          <dt>Creator sentiment used</dt>
          <dd className="twinLabSentimentList">
            {sentimentEntries.map(([dimension, status]) => (
              <span key={dimension}>{dimension.replaceAll("_", " ")}: {status}</span>
            ))}
          </dd>
        </div>
      </dl>
    </details>
  );
}