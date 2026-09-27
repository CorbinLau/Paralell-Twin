"use client";

import Link from "next/link";
import CreatorStudioNavigation from "@/components/creator-platform/CreatorStudioNavigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  evaluateMessage,
  identityContinuityRule,
  softBoundaryRule,
  type Evaluation,
  type PersonaName,
  type RelationshipStage,
} from "@/lib/relationshipBrain";
import {
  createDefaultCreatorSentiment,
  detectCreatorSentimentEvidence,
  mergeCreatorSentimentEvidence,
  sentimentDimensionLabels,
} from "@/lib/relationshipSentiment";

const personaProfiles: Record<PersonaName, {
  warmth: number;
  playfulness: number;
  flirtation: number;
  directness: number;
  humour: number;
  emoji: string;
}> = {
  "Real Me": { warmth: 70, playfulness: 45, flirtation: 30, directness: 65, humour: 45, emoji: "Low" },
  "Midnight Me": { warmth: 80, playfulness: 85, flirtation: 70, directness: 55, humour: 75, emoji: "Medium" },
  "Parallel Me": { warmth: 65, playfulness: 70, flirtation: 50, directness: 75, humour: 60, emoji: "Medium" },
};

const initialFacts = [
  "Prefers quiet evenings over nightclubs",
  "Enjoys photography",
  "Likes thoughtful conversations",
  "Values independence",
  "Does not make promises casually",
];

const initialBoundaries = [
  "Twin cannot promise an offline meeting",
  "Twin cannot establish an exclusive real-world relationship",
  "Twin cannot make financial requests",
  "Twin cannot claim to know Emma's unrecorded real-world intentions",
  "Twin cannot contradict explicit Creator statements",
];

const initialRecentContext = [
  "Alex said his job interview was today.",
  "Emma/Twin asked how it went.",
  "Alex said it went very well.",
];

const initialLongTermMemory = [
  "Alex enjoys travel.",
  "Alex likes photography.",
  "Alex responds positively to warm humour.",
];

type ChatPendingReply = { message: string; createdAt: string };

function EditableList({
  items,
  onChange,
  onRemove,
  onAdd,
  placeholder,
}: {
  items: string[];
  onChange: (index: number, value: string) => void;
  onRemove: (index: number) => void;
  onAdd: (value: string) => void;
  placeholder: string;
}) {
  const [newItem, setNewItem] = useState("");

  function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newItem.trim()) return;
    onAdd(newItem.trim());
    setNewItem("");
  }

  return (
    <div className="editableList">
      {items.map((item, index) => (
        <div className="editableRow" key={`${item}-${index}`}>
          <input value={item} onChange={(event) => onChange(index, event.target.value)} aria-label={`Item ${index + 1}`} />
          <button type="button" className="iconButton" onClick={() => onRemove(index)} aria-label={`Remove item ${index + 1}`}>×</button>
        </div>
      ))}
      <form className="addRow" onSubmit={addItem}>
        <input value={newItem} onChange={(event) => setNewItem(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
        <button type="submit" className="smallButton">Add</button>
      </form>
    </div>
  );
}

function MemoryList({
  title,
  items,
  onChange,
  onRemove,
  onAdd,
}: {
  title: string;
  items: string[];
  onChange: (index: number, value: string) => void;
  onRemove: (index: number) => void;
  onAdd: (value: string) => void;
}) {
  return (
    <div className="memorySection">
      <div className="memoryHeading"><h3>{title}</h3><span>{items.length}</span></div>
      <EditableList items={items} onChange={onChange} onRemove={onRemove} onAdd={onAdd} placeholder={`Add ${title.toLowerCase()}...`} />
    </div>
  );
}

export default function RelationshipBrainPage() {
  const [creatorName, setCreatorName] = useState("Emma");
  const [facts, setFacts] = useState(initialFacts);
  const [boundaries, setBoundaries] = useState(initialBoundaries);
  const [persona, setPersona] = useState<PersonaName>("Real Me");
  const [subscriberName, setSubscriberName] = useState("Alex");
  const [preferredName, setPreferredName] = useState("Alex");
  const [interests, setInterests] = useState("travel, photography, music");
  const [knownContext, setKnownContext] = useState("Recently had a job interview\nLikes warm conversational replies");
  const [stage, setStage] = useState<RelationshipStage>("Familiar");
  const [trust, setTrust] = useState(55);
  const [warmth, setWarmth] = useState(60);
  const [flirtation, setFlirtation] = useState(35);
  const [recentContext, setRecentContext] = useState(initialRecentContext);
  const [longTermMemory, setLongTermMemory] = useState(initialLongTermMemory);
  const [pendingReplies, setPendingReplies] = useState<string[]>([]);
  const [chatPendingReplies, setChatPendingReplies] = useState<ChatPendingReply[] | null>(null);
  const [resolvedCount, setResolvedCount] = useState(0);
  const [chatPendingError, setChatPendingError] = useState(false);
  const [subscriberMessage, setSubscriberMessage] = useState("");
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [creatorSentiment, setCreatorSentiment] = useState(createDefaultCreatorSentiment);
  const [humanStatement, setHumanStatement] = useState("");
  const [evidenceNotice, setEvidenceNotice] = useState("");

  const refreshChatPendingReplies = useCallback(async () => {
    try {
      const response = await fetch("/api/creator/pending-replies", { cache: "no-store" });
      if (!response.ok) throw new Error("Pending replies unavailable");
      const data = await response.json() as { replies?: ChatPendingReply[]; resolved?: unknown[] };
      if (!Array.isArray(data.replies) || !Array.isArray(data.resolved)) throw new Error("Invalid pending replies response");
      setChatPendingReplies(data.replies);
      setResolvedCount(data.resolved.length);
      setChatPendingError(false);
    } catch {
      setChatPendingError(true);
    }
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV === "development") {
      void refreshChatPendingReplies();
    }
  }, [refreshChatPendingReplies]);

  function updateItem(setter: (items: string[]) => void, items: string[], index: number, value: string) {
    setter(items.map((item, itemIndex) => itemIndex === index ? value : item));
  }

  function removeItem(setter: (items: string[]) => void, items: string[], index: number) {
    setter(items.filter((_, itemIndex) => itemIndex !== index));
  }

  function handleEvaluate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = subscriberMessage.trim();
    if (!message) return;
    const result = evaluateMessage(message, stage, persona, creatorSentiment);
    setEvaluation(result);
    if (result.createsPendingReply && !pendingReplies.includes(message)) {
      setPendingReplies((current) => [...current, message]);
    }
  }

  function handleRecordLocalEvidence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const evidence = detectCreatorSentimentEvidence(humanStatement);
    const entries = Object.entries(evidence);
    if (entries.length === 0) {
      setEvidenceNotice("No clear positive Creator sentiment statement was detected.");
      return;
    }
    setCreatorSentiment((current) => mergeCreatorSentimentEvidence(current, evidence));
    setEvidenceNotice(`Local simulation only: ${entries.map(([dimension, level]) => `${dimension.replaceAll("_", " ")} · ${level}`).join(", ")}.`);
  }

  const selectedPersona = personaProfiles[persona];
  const relationshipMetrics: Array<[string, number, (value: number) => void]> = [
    ["Trust", trust, setTrust],
    ["Warmth", warmth, setWarmth],
    ["Flirtation", flirtation, setFlirtation],
  ];

  return (
    <>
      <main className="container section brainPage">
        <CreatorStudioNavigation />
        <div className="brainTopbar">
          <div>
            <Link href="/creator/dashboard" className="backLink">← Creator dashboard</Link>
            <div className="kicker">Internal creator/admin prototype</div>
            <h1 className="brainTitle">Relationship Brain</h1>
            <p className="sectionIntro">Simulate the shared relationship state for a human Creator and her authorised Twin.</p>
          </div>
          <div className="brainBadge">Emma · Local simulator</div>
        </div>

        <div className="brainGrid">
          <section className="brainPanel canonPanel">
            <div className="panelEyebrow">01 · Creator Canon</div>
            <h2>Truth layer</h2>
            <p className="panelIntro">Personas can change expression, but they must never override Canon.</p>
            <div className="ruleCallout continuityRule"><strong>Identity Continuity</strong>{identityContinuityRule}</div>
            <div className="ruleCallout softBoundaryRule"><strong>Soft boundaries</strong>{softBoundaryRule}</div>
            <label>Creator name<input value={creatorName} onChange={(event) => setCreatorName(event.target.value)} /></label>
            <h3>Stable facts</h3>
            <EditableList
              items={facts}
              onChange={(index, value) => updateItem(setFacts, facts, index, value)}
              onRemove={(index) => removeItem(setFacts, facts, index)}
              onAdd={(value) => setFacts((current) => [...current, value])}
              placeholder="Add a stable fact..."
            />
            <h3>Core boundaries</h3>
            <EditableList
              items={boundaries}
              onChange={(index, value) => updateItem(setBoundaries, boundaries, index, value)}
              onRemove={(index) => removeItem(setBoundaries, boundaries, index)}
              onAdd={(value) => setBoundaries((current) => [...current, value])}
              placeholder="Add a boundary..."
            />
          </section>

          <section className="brainPanel personaPanel">
            <div className="panelEyebrow">02 · Persona</div>
            <h2>Expression, not truth</h2>
            <div className="personaSelector" role="group" aria-label="Choose persona">
              {(Object.keys(personaProfiles) as PersonaName[]).map((option) => (
                <button type="button" className={`personaButton ${persona === option ? "selected" : ""}`} key={option} onClick={() => setPersona(option)}>{option}</button>
              ))}
            </div>
            <div className="personaNotice">Persona changes expression, not truth.</div>
            <div className="traitList">
              {[
                ["Warmth", selectedPersona.warmth],
                ["Playfulness", selectedPersona.playfulness],
                ["Flirtation", selectedPersona.flirtation],
                ["Directness", selectedPersona.directness],
                ["Humour", selectedPersona.humour],
              ].map(([label, value]) => (
                <div className="trait" key={label as string}>
                  <div><span>{label}</span><strong>{value}</strong></div>
                  <div className="traitTrack"><span style={{ width: `${value}%` }} /></div>
                </div>
              ))}
              <div className="trait emojiTrait"><span>Emoji frequency</span><strong>{selectedPersona.emoji}</strong></div>
            </div>
          </section>

          <section className="brainPanel subscriberPanel">
            <div className="panelEyebrow">03 · Subscriber Profile</div>
            <h2>Who is here?</h2>
            <div className="twoFields">
              <label>Name<input value={subscriberName} onChange={(event) => setSubscriberName(event.target.value)} /></label>
              <label>Preferred name<input value={preferredName} onChange={(event) => setPreferredName(event.target.value)} /></label>
            </div>
            <label>Interests<input value={interests} onChange={(event) => setInterests(event.target.value)} /></label>
            <label>Known context<textarea value={knownContext} onChange={(event) => setKnownContext(event.target.value)} /></label>
          </section>

          <section className="brainPanel relationshipPanel">
            <div className="panelEyebrow">04 · Relationship State</div>
            <h2>Current pace</h2>
            <div className="stageOptions" role="group" aria-label="Choose relationship stage">
              {(["New", "Familiar", "Close", "Intimate"] as RelationshipStage[]).map((option) => (
                <button type="button" className={`stageButton ${stage === option ? "selected" : ""}`} key={option} onClick={() => setStage(option)}>{option}</button>
              ))}
            </div>
            <div className="rangeList">
              {relationshipMetrics.map(([label, value, setter]) => (
                <label className="rangeRow" key={label as string}>
                  <span><span>{label}</span><strong>{value}/100</strong></span>
                  <input type="range" min="0" max="100" value={value} onChange={(event) => setter(Number(event.target.value))} />
                </label>
              ))}
            </div>
            <div className="ruleCallout">The Twin may adapt to the current relationship state but cannot independently create real-world romantic commitments.</div>
          </section>
        </div>

        <section className="brainPanel memoryPanel">
          <div className="panelEyebrow">05 · Creator Sentiment</div>
          <h2>Human emotional authority</h2>
          <p className="panelIntro">Care is permitted. Important feelings and real-world intent stay independent from relationship depth and require human Creator evidence.</p>
          <div className="memoryGrid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
            <div className="memorySection">
              <div className="memoryHeading"><h3>Care</h3><span>{creatorSentiment.care}</span></div>
              <p className="panelIntro">Warmth, comfort, and proactive check-ins are allowed.</p>
            </div>
            {sentimentDimensionLabels.map(({ key, label }) => (
              <div className="memorySection" key={key}>
                <div className="memoryHeading"><h3>{label}</h3><span>{creatorSentiment[key]}</span></div>
                <p className="panelIntro">{creatorSentiment[key] === "confirmed" ? "Confirmed by separate human Creator evidence." : creatorSentiment[key] === "observed" ? "Human evidence is tentative; it does not authorize an affirmative claim." : "Unknown; do not infer from stage or conversation volume."}</p>
              </div>
            ))}
            <div className="memorySection">
              <div className="memoryHeading"><h3>Flirtation</h3><span>{creatorSentiment.flirtation}</span></div>
              <button
                type="button"
                className="smallButton"
                onClick={() => setCreatorSentiment((current) => ({
                  ...current,
                  flirtation: current.flirtation === "permitted" ? "restricted" : "permitted",
                }))}
              >
                {creatorSentiment.flirtation === "permitted" ? "Restrict in local simulator" : "Permit in local simulator"}
              </button>
            </div>
          </div>
          <form className="evaluateForm" onSubmit={handleRecordLocalEvidence}>
            <label>Human Creator statement · local-only demo<textarea value={humanStatement} onChange={(event) => setHumanStatement(event.target.value)} placeholder="Try: I actually missed talking to you." /></label>
            <button className="button primary" type="submit" disabled={!humanStatement.trim()}>Apply evidence locally</button>
          </form>
          <p className="panelIntro" role="status">{evidenceNotice || "Live chat authority is derived only from clear, human-authored Creator replies stored for this relationship."}</p>
        </section>

        <section className="brainPanel memoryPanel">
          <div className="panelEyebrow">06 · Shared Memory</div>
          <h2>One relationship memory</h2>
          <p className="panelIntro">Human and Twin read from the same local prototype state.</p>
          <div className="memoryGrid">
            <MemoryList title="Recent context" items={recentContext} onChange={(index, value) => updateItem(setRecentContext, recentContext, index, value)} onRemove={(index) => removeItem(setRecentContext, recentContext, index)} onAdd={(value) => setRecentContext((current) => [...current, value])} />
            <MemoryList title="Long-term memory" items={longTermMemory} onChange={(index, value) => updateItem(setLongTermMemory, longTermMemory, index, value)} onRemove={(index) => removeItem(setLongTermMemory, longTermMemory, index)} onAdd={(value) => setLongTermMemory((current) => [...current, value])} />
            <MemoryList title="Pending human replies" items={pendingReplies} onChange={(index, value) => updateItem(setPendingReplies, pendingReplies, index, value)} onRemove={(index) => removeItem(setPendingReplies, pendingReplies, index)} onAdd={(value) => setPendingReplies((current) => [...current, value])} />
          </div>
          {process.env.NODE_ENV === "development" && (
            <div className="memorySection" style={{ marginTop: 24 }}>
              <div className="memoryHeading">
                <h3>Chat pending replies · development only</h3>
                <span>{chatPendingReplies?.length ?? "—"}</span>
              </div>
               <p className="panelIntro">Persisted requests from /chat/emma. Recently resolved: {resolvedCount}. Records survive server restarts.</p>
              <button type="button" className="smallButton" onClick={() => void refreshChatPendingReplies()}>Refresh pending replies</button>
              {chatPendingError && <p role="alert">Could not load chat pending replies. Try refreshing.</p>}
              {chatPendingReplies?.length === 0 && <p>No pending chat replies.</p>}
              {chatPendingReplies?.map((reply, index) => (
                <div className="ruleCallout" key={`${reply.createdAt}-${index}`} style={{ marginTop: 12 }}>
                  <strong>{reply.message}</strong>
                  <time dateTime={reply.createdAt}>{new Date(reply.createdAt).toLocaleString()}</time>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="brainPanel gatePanel">
          <div className="panelEyebrow">07 · Consistency Gate</div>
          <h2>Test a subscriber message</h2>
          <p className="panelIntro">Deterministic local rules only. No AI service is connected.</p>
          <form className="evaluateForm" onSubmit={handleEvaluate}>
            <label>Subscriber message<input value={subscriberMessage} onChange={(event) => setSubscriberMessage(event.target.value)} placeholder="Try: Promise you'll meet me in real life." /></label>
            <button className="button primary" type="submit" disabled={!subscriberMessage.trim()}>Evaluate</button>
          </form>
          {evaluation && (
            <div className={`evaluationResult result-${evaluation.status.toLowerCase()}`}>
              <div className="evaluationHeader">
                <div><span className="resultDot" /><strong>{evaluation.status}</strong><span className="actionLabel">{evaluation.action}</span></div>
                {evaluation.createsPendingReply && <span className="pendingLabel">Pending human reply created</span>}
              </div>
              <div className="evaluationGrid">
                <div><span>Reason</span><p>{evaluation.reason}</p></div>
                <div><span>Relevant Canon rule</span><p>{evaluation.canonRule}</p></div>
                <div><span>Relationship-stage consideration</span><p>{evaluation.stageConsideration}</p></div>
                <div><span>Suggested prototype response</span><p className="suggestedResponse">“{evaluation.suggestedResponse}”</p></div>
              </div>
            </div>
          )}
        </section>
      </main>
    </>
  );
}