"use client";

import Nav from "@/components/Nav";
import CreatorBPresencePreview from "@/components/CreatorBPresencePreview";
import { getConversationTimestampDisplay } from "@/lib/conversationPresentation";
import { useParams } from "next/navigation";
import { Fragment, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";

type Message = {
  id: string;
  sender: "them" | "me";
  text: string;
  createdAt?: string;
  source?: "human" | "twin";
  delivery?: {
    modality: "TEXT" | "SYNTHETIC_VOICE" | "RECORDED_VOICE" | "PHOTO" | "SHORT_VIDEO" | "TEXT_MEDIA" | "VOICE_MEDIA";
    voiceProvenance?: "CREATOR_RECORDED" | "SYNTHETIC_TWIN";
    fixture?: boolean;
  };
};

type PersonaKey = "real_me" | "midnight_me" | "parallel_me";
type PublicPersona = { key: PersonaKey; name: string; tagline: string };

export default function ChatPage() {
  const params = useParams<{ slug: string }>();
  const relationshipSlug = params.slug;
  const selectionStorageKey = `parallel-twin-selected-persona:${relationshipSlug}`;
  const [availablePersonas, setAvailablePersonas] = useState<PublicPersona[]>([]);
  const [selectedPersona, setSelectedPersona] = useState<PersonaKey | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [creatorName, setCreatorName] = useState("Creator");
  const [creatorPreview, setCreatorPreview] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const messagesRef = useRef<HTMLDivElement>(null);
  const retryRequest = useRef<{ text: string; id: string; personaKey: PersonaKey } | null>(null);

  async function refreshMessages() {
    setChatError(null);
    try {
      const previewParameter = creatorPreview ? "&creatorPreview=1" : "";
      const response = await fetch(
        `/api/chat/messages?relationship=${encodeURIComponent(relationshipSlug)}${previewParameter}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("Conversation could not be loaded. Please try again.");
      const data = await response.json() as { messages?: Message[]; creatorDisplayName?: string; personas?: PublicPersona[] };
      if (typeof data.creatorDisplayName !== "string" || !data.creatorDisplayName ||
          !Array.isArray(data.personas) || data.personas.length === 0 ||
          !data.personas.every((item) => ["real_me", "midnight_me", "parallel_me"].includes(item.key) &&
            typeof item.name === "string" && typeof item.tagline === "string") ||
          !Array.isArray(data.messages) || !data.messages.every(
        (item) => typeof item.id === "string" && typeof item.text === "string" &&
           (item.sender === "me" || item.sender === "them") &&
           (item.source === undefined || item.source === "human" || item.source === "twin") &&
           (item.delivery === undefined || typeof item.delivery === "object"),
       )) throw new Error("Conversation could not be loaded. Please try again.");
      setMessages(data.messages);
      setCreatorName(data.creatorDisplayName);
      setAvailablePersonas(data.personas);
      const stored = window.sessionStorage.getItem(selectionStorageKey);
      const next = data.personas.find((item) => item.key === stored)?.key ?? data.personas[0].key;
      setSelectedPersona(next);
      window.sessionStorage.setItem(selectionStorageKey, next);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Conversation could not be loaded.");
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    setCreatorPreview(url.searchParams.get("creatorPreview") === "1");
    setPreviewReady(true);
  }, []);

  useEffect(() => {
    if (previewReady) void refreshMessages();
  }, [relationshipSlug, previewReady, creatorPreview]);

  useEffect(() => {
    const container = messagesRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, isTyping]);

  async function sendMessage() {
    const text = draft.trim();
    if (!text || !selectedPersona || isTyping || loadingHistory || chatError) return;
    const requestId = retryRequest.current?.text === text &&
      retryRequest.current?.personaKey === selectedPersona ? retryRequest.current.id : crypto.randomUUID();
    retryRequest.current = { text, id: requestId, personaKey: selectedPersona };

    const userMessage: Message = {
      id: `local-${crypto.randomUUID()}`,
      sender: "me",
      text,
    };
    setMessages((currentMessages) => [...currentMessages, userMessage]);
    setDraft("");
    setIsTyping(true);
    setChatError(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          relationship: relationshipSlug,
          personaKey: selectedPersona,
          requestId,
          creatorPreview,
        }),
      });

      if (!response.ok) {
        throw new Error("Chat request failed.");
      }

      const data = await response.json() as { reply?: unknown; handoffSaved?: boolean; messages?: Message[] };
      if (data.handoffSaved === false && typeof data.reply === "string") {
        retryRequest.current = null;
        setMessages((current) => [...current, { id: `local-${crypto.randomUUID()}`, sender: "them", text: data.reply as string }]);
        return;
      }
      if (typeof data.reply !== "string" || !data.reply.trim()) {
        throw new Error("Chat response was empty.");
      }
      if (!Array.isArray(data.messages) || data.messages.length !== 2 ||
          !data.messages.every((item) => typeof item.id === "string" && typeof item.text === "string" &&
           (item.sender === "me" || item.sender === "them") &&
           (item.source === undefined || item.source === "human" || item.source === "twin") &&
           (item.delivery === undefined || typeof item.delivery === "object"))) {
        throw new Error("Could not confirm that your message was saved. Refresh the conversation.");
      }
      const receivedIds = new Set(data.messages.map((item) => item.id));
      setMessages((current) => [
        ...current.filter((item) => item.id !== userMessage.id && !receivedIds.has(item.id)),
        ...data.messages!,
      ]);
      if (creatorPreview) setPreviewRefreshKey((key) => key + 1);
      retryRequest.current = null;
    } catch (error) {
      setMessages((current) => current.filter((item) => item.id !== userMessage.id));
      setDraft(text);
      setChatError(error instanceof Error ? error.message : "Message could not be sent. Please try again.");
    } finally {
      setIsTyping(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sendMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      sendMessage();
    }
  }

  const timestampReference = new Date();
  let previousMessageDay: string | null = null;

  return (
    <>
      <Nav />
      <main className="chatPage">
        <div className="chatScene">
          <div className="chatIntro">
            <span className="kicker">A space with {creatorName}</span>
            <h1>Stay a little longer.</h1>
            <p>A conversation that feels like your own little corner of the world.</p>
          </div>
          <section className="chatShell" aria-label={`Conversation with ${creatorName}`}>
            <header className="chatHeader">
            <div className="profile">
              <div className="profilePhoto" aria-label={`${creatorName} profile photo placeholder`}>{creatorName.charAt(0).toUpperCase()}</div>
              <div className="profileDetails">
                <strong className="profileName">{creatorName}</strong>
                <div className="profileMeta">
                  {creatorPreview
                    ? "Development preview · isolated Subscriber relationship"
                    : <><span className="statusDot" aria-hidden="true" /> Here, when I can be.</>}
                </div>
              </div>
            </div>
              <span className="chatHeaderMark" aria-hidden="true">✦</span>
            </header>
            {creatorPreview && (
              <>
                <p className="devPreviewBanner">
                  Creator-owned development preview. Messages you send here simulate the isolated Subscriber fixture; they do not sign in as or link a Subscriber account.
                </p>
                <CreatorBPresencePreview
                  refreshKey={previewRefreshKey}
                  onDelivered={() => void refreshMessages()}
                />
              </>
            )}
            <div className="personaSpace">
              <div className="personaSpaceIntro">
                <span>Different sides. Same {creatorName}.</span>
                <p>A glimpse of my moods, depending on the moment.</p>
              </div>
              <div className="personaPreviewOptions" role="group" aria-label={`Choose a side of ${creatorName} for the next reply`}>
                {availablePersonas.map((option) => (
                  <button
                    className={`personaPreviewButton ${selectedPersona === option.key ? "selected" : ""}`}
                    key={option.key}
                    type="button"
                    aria-pressed={selectedPersona === option.key}
                    disabled={isTyping || loadingHistory}
                    onClick={() => {
                      setSelectedPersona(option.key);
                      window.sessionStorage.setItem(selectionStorageKey, option.key);
                    }}
                  >
                    {option.name}
                  </button>
                ))}
              </div>
            </div>
            <p className="personaPreviewDescription" aria-live="polite">{availablePersonas.find((item) => item.key === selectedPersona)?.tagline ?? "The same person, with a different mood."} <span>· For the next reply</span></p>
            <div className="messages" ref={messagesRef} aria-live="polite" aria-relevant="additions text">
              <span className="chatDayline">A little moment, just for this conversation</span>
              <button type="button" className="chatRefresh" onClick={() => void refreshMessages()} disabled={loadingHistory || isTyping}>Refresh conversation</button>
              {loadingHistory && <span className="chatDayline" role="status">Loading conversation…</span>}
              {messages.map((message) => {
                const timestamp = message.createdAt
                  ? getConversationTimestampDisplay(message.createdAt, timestampReference)
                  : null;
                const startsNewDay = Boolean(timestamp && timestamp.dayKey !== previousMessageDay);
                if (timestamp) previousMessageDay = timestamp.dayKey;

                return (
                  <Fragment key={message.id}>
                    {startsNewDay && timestamp && (
                      <time className="chatDateSeparator" dateTime={message.createdAt}>
                        {timestamp.dayLabel}
                      </time>
                    )}
                    <div className={`messageItem ${message.sender}`}>
                      <div className={`bubble ${message.sender}`}>
                        {message.text}
                        {message.delivery && message.delivery.modality !== "TEXT" && (
                          <div className="deliveryCard" aria-label={`Attached ${message.delivery.modality.toLowerCase().replace("_", " ")}`}>
                            <strong>
                              {message.delivery.modality === "SYNTHETIC_VOICE" ? "Synthetic Twin voice preview" :
                                message.delivery.modality === "RECORDED_VOICE" ? "Creator-recorded voice preview" :
                                  message.delivery.modality === "PHOTO" ? "Photo preview" :
                                    message.delivery.modality === "SHORT_VIDEO" ? "Short-video preview" :
                                      message.delivery.modality === "TEXT_MEDIA" ? "Photo with text" :
                                        message.delivery.modality === "VOICE_MEDIA" ? "Voice preview" : "Media preview"}
                            </strong>
                            {message.delivery.modality === "SYNTHETIC_VOICE" &&
                              <small>Synthetic Twin voice; not a Creator recording.</small>}
                            {message.delivery.modality === "RECORDED_VOICE" &&
                              <small>Creator-recorded voice; not recorded for this moment.</small>}
                            {message.delivery.fixture && <small>Development preview only — no audio or media file attached.</small>}
                          </div>
                        )}
                      </div>
                      {timestamp && (
                        <time className="chatMessageTime" dateTime={message.createdAt}>
                          {timestamp.timeLabel}
                        </time>
                      )}
                    </div>
                  </Fragment>
                );
              })}
              {isTyping && (
                <div className="bubble them typing" role="status" aria-label={`${creatorName} is composing a reply`}>
                  <span className="typingDots" aria-hidden="true"><i /><i /><i /></span>
                </div>
              )}
            </div>
            <div className="chatComposer">
              <form className="chatInput" onSubmit={handleSubmit}>
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={creatorPreview ? "Write a development Subscriber message…" : `Write to ${creatorName}…`}
                  aria-label={creatorPreview ? "Write a simulated Subscriber message" : `Message ${creatorName}`}
                  disabled={isTyping || loadingHistory || !selectedPersona || Boolean(chatError)}
                />
                <button type="submit" disabled={isTyping || loadingHistory || !selectedPersona || Boolean(chatError) || !draft.trim()}>Send <span aria-hidden="true">↗</span></button>
              </form>
              {chatError && <p className="chatError" role="alert">{chatError} <button type="button" onClick={() => void refreshMessages()}>Retry loading</button></p>}
              <p className="chatDisclosure">{creatorName} and her authorised Twin may both be here.</p>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
