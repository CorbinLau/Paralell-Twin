"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useParams } from "next/navigation";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

type Message = {
  id: string;
  sender: "me" | "them";
  text: string;
  createdAt: string;
  source: "human" | "twin";
  parts: string[];
  delivery?: { modality: string; voiceProvenance?: string; fixture?: boolean };
};
type Relationship = { id: string; creatorName: string; subscriberName: string; stage: string };
type RelationshipRhythm = {
  lastSubscriberMessageAt: string | null;
  lastTwinMessageAt: string | null;
  lastHumanCreatorMessageAt: string | null;
  lastProactivePresenceAt: string | null;
  lastHumanAppearanceAt: string | null;
  recentProactiveCount: number;
  unresolvedOpenLoopCount: number;
};

export default function CreatorRelationshipPage() {
  const params = useParams<{ relationshipId: string }>();
  const relationshipId = params.relationshipId;
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [rhythm, setRhythm] = useState<RelationshipRhythm | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const retryRequest = useRef<{ text: string; id: string } | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch(
        `/api/creator/relationships/${encodeURIComponent(relationshipId)}/messages`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("This relationship could not be opened.");
       const data = await response.json() as {
         relationship?: Relationship;
         messages?: Message[];
         rhythm?: RelationshipRhythm | null;
       };
       if (!data.relationship || !Array.isArray(data.messages) || !isRelationshipRhythm(data.rhythm)) {
         throw new Error("This relationship could not be opened.");
       }
      setRelationship(data.relationship);
      setMessages(data.messages);
       setRhythm(data.rhythm);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "This relationship could not be opened.");
    } finally {
      setLoading(false);
    }
  }, [relationshipId]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages, sending]);

  async function sendMessage() {
    const message = draft.trim();
    if (!message || sending || !relationship) return;
    setSending(true);
    setError(null);
    try {
      const requestId = retryRequest.current?.text === message
        ? retryRequest.current.id
        : crypto.randomUUID();
      retryRequest.current = { text: message, id: requestId };
      const response = await fetch(`/api/creator/relationships/${encodeURIComponent(relationshipId)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, requestId }),
      });
      if (!response.ok) throw new Error("Your message could not be saved. Please try again.");
      const data = await response.json() as { message?: Message };
      if (!data.message || typeof data.message.id !== "string" || data.message.source !== "human") {
        throw new Error("Could not confirm that your message was saved. Refresh the conversation.");
      }
      setMessages((current) => [
        ...current.filter((item) => item.id !== data.message!.id),
        data.message!,
      ]);
      setDraft("");
      retryRequest.current = null;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your message could not be saved.");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return (
    <>
      <Nav />
      <main className="chatPage">
        <div className="chatScene">
          <div className="chatIntro">
            <span className="kicker">Creator relationship</span>
            <h1>Continue as yourself.</h1>
            <p>Pick up the conversation in its existing relationship space.</p>
          </div>
          <section className="chatShell" aria-label={`Relationship with ${relationship?.subscriberName ?? "Subscriber"}`}>
            <header className="chatHeader">
              <div className="profile">
                <div className="profilePhoto" aria-hidden="true">
                  {(relationship?.subscriberName ?? "S").charAt(0).toUpperCase()}
                </div>
                <div className="profileDetails">
                  <strong className="profileName">{relationship?.subscriberName ?? "Relationship"}</strong>
                  <div className="profileMeta">{relationship?.creatorName ?? "Creator"} · Human takeover</div>
                </div>
              </div>
              <a className="chatRefresh" href="/creator/dashboard">Creator dashboard</a>
            </header>
           {rhythm && <RelationshipRhythmPanel rhythm={rhythm} />}
            <div className="messages" ref={messagesRef} aria-live="polite" aria-relevant="additions text">
              <span className="chatDayline">One continuous relationship</span>
              <button type="button" className="chatRefresh" onClick={() => void refresh()} disabled={loading || sending}>
                Refresh conversation
              </button>
              {loading && <span className="chatDayline" role="status">Loading conversation…</span>}
              {error && <p className="chatError" role="alert">{error}</p>}
              {messages.map((message) => {
                const isCreator = message.sender === "them";
                return (
                  <div className={`bubble ${isCreator ? "me" : "them"}`} key={message.id}>
                    {message.text}
                    <small className="bubbleProvenance">
                      {isCreator
                        ? (message.source === "human" ? "You · human" : "Twin")
                        : relationship?.subscriberName ?? "Subscriber"}
                    </small>
                    {message.delivery && message.delivery.modality !== "TEXT" && (
                      <div className="deliveryCard" aria-label={`Attached ${message.delivery.modality.toLowerCase().replaceAll("_", " ")}`}>
                        <strong>
                          {message.delivery.modality === "SYNTHETIC_VOICE" ? "Synthetic Twin voice" :
                            message.delivery.modality === "RECORDED_VOICE" ? "Creator-recorded voice" :
                              message.delivery.modality === "PHOTO" ? "Photo preview" :
                                message.delivery.modality === "SHORT_VIDEO" ? "Short-video preview" : "Media preview"}
                        </strong>
                        <span>{message.delivery.fixture ? "Development-safe preview" : "Shared in conversation"}</span>
                      </div>
                    )}
                  </div>
                );
              })}
              {sending && <span className="chatDayline" role="status">Sending as you…</span>}
            </div>
            <div className="chatComposer">
              <form className="chatInput" onSubmit={handleSubmit}>
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Write as yourself…"
                  aria-label="Write a human Creator message"
                  maxLength={2000}
                  disabled={loading || sending || !!error && !relationship}
                />
                <button type="submit" disabled={loading || sending || !draft.trim()}>
                  {sending ? "Sending…" : "Send"} <span aria-hidden="true">↗</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}

function isRelationshipRhythm(value: RelationshipRhythm | null | undefined): value is RelationshipRhythm {
  if (value === null) return true;
  if (!value || typeof value !== "object") return false;
  const timestamps = [
    value.lastSubscriberMessageAt,
    value.lastTwinMessageAt,
    value.lastHumanCreatorMessageAt,
    value.lastProactivePresenceAt,
    value.lastHumanAppearanceAt,
  ];
  return timestamps.every((item) => item === null ||
      (typeof item === "string" && Number.isFinite(new Date(item).getTime()))) &&
    Number.isFinite(value.recentProactiveCount) &&
    value.recentProactiveCount >= 0 &&
    Number.isFinite(value.unresolvedOpenLoopCount) &&
    value.unresolvedOpenLoopCount >= 0;
}

function RelationshipRhythmPanel({ rhythm }: { rhythm: RelationshipRhythm }) {
  const formatTimestamp = (value: string | null) => value
    ? new Date(value).toLocaleString()
    : "Not recorded";
  return (
    <section className="creatorRelationshipRhythm" aria-labelledby="relationship-rhythm-title">
      <span className="kicker">Relationship rhythm</span>
      <h2 id="relationship-rhythm-title">Observable continuity</h2>
      <dl>
        <div><dt>Last Subscriber message</dt><dd>{formatTimestamp(rhythm.lastSubscriberMessageAt)}</dd></div>
        <div><dt>Last Twin message</dt><dd>{formatTimestamp(rhythm.lastTwinMessageAt)}</dd></div>
        <div><dt>Last Creator message</dt><dd>{formatTimestamp(rhythm.lastHumanCreatorMessageAt)}</dd></div>
        <div><dt>Delivered check-ins, last 24 hours</dt><dd>{rhythm.recentProactiveCount}</dd></div>
        <div><dt>Active Open Loops</dt><dd>{rhythm.unresolvedOpenLoopCount}</dd></div>
      </dl>
      {rhythm.lastHumanAppearanceAt && (
        <p role="status">
          <strong>Human appearance recorded</strong>{" "}
          <time dateTime={rhythm.lastHumanAppearanceAt}>{formatTimestamp(rhythm.lastHumanAppearanceAt)}</time>
        </p>
      )}
    </section>
  );
}