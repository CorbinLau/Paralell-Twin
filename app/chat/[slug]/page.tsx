"use client";

import Nav from "@/components/Nav";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";

type Message = {
  id: string;
  sender: "them" | "me";
  text: string;
};

const initialMessages: Message[] = [
  { id: "seed-1", sender: "them", text: "You said your interview was today. How did it go?" },
  { id: "seed-2", sender: "me", text: "Actually really well. I think I got it 😅" },
  { id: "seed-3", sender: "them", text: "I had a feeling you would. You sounded more ready than you thought." },
  { id: "seed-4", sender: "me", text: "Wait… is this you or your Twin?" },
  { id: "seed-5", sender: "them", text: "You know both of us can be here. Do you really want me to spoil the mystery?" },
];

const personaPreviews = {
  "Real Me": "The side of me that stays close and takes my time.",
  "Midnight Me": "A little more playful when the night stretches on.",
  "Parallel Me": "Sometimes I see the same moment from another angle.",
};

type PersonaPreview = keyof typeof personaPreviews;

export default function EmmaChatPage() {
  const [previewPersona, setPreviewPersona] = useState<PersonaPreview>("Real Me");
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [creatorName, setCreatorName] = useState("Emma");
  const messagesRef = useRef<HTMLDivElement>(null);
  const retryRequest = useRef<{ text: string; id: string } | null>(null);

  async function refreshMessages() {
    setChatError(null);
    try {
      const response = await fetch("/api/chat/messages", { cache: "no-store" });
      if (!response.ok) throw new Error("Conversation could not be loaded. Please try again.");
      const data = await response.json() as { messages?: Message[]; creatorDisplayName?: string };
      if (typeof data.creatorDisplayName !== "string" || !data.creatorDisplayName ||
          !Array.isArray(data.messages) || !data.messages.every(
        (item) => typeof item.id === "string" && typeof item.text === "string" &&
          (item.sender === "me" || item.sender === "them"),
      )) throw new Error("Conversation could not be loaded. Please try again.");
      setMessages([...initialMessages, ...data.messages]);
      setCreatorName(data.creatorDisplayName);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Conversation could not be loaded.");
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => { void refreshMessages(); }, []);

  useEffect(() => {
    const container = messagesRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, isTyping]);

  async function sendMessage() {
    const text = draft.trim();
    if (!text || isTyping || loadingHistory || chatError) return;
    const requestId = retryRequest.current?.text === text ? retryRequest.current.id : crypto.randomUUID();
    retryRequest.current = { text, id: requestId };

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
          mode: "Mystery",
          history: messages,
          requestId,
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
            (item.sender === "me" || item.sender === "them"))) {
        throw new Error("Could not confirm that your message was saved. Refresh the conversation.");
      }
      setMessages((current) => [...current.filter((item) => item.id !== userMessage.id), ...data.messages!]);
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
                <div className="profileMeta"><span className="statusDot" aria-hidden="true" /> Here, when I can be.</div>
              </div>
            </div>
              <span className="chatHeaderMark" aria-hidden="true">✦</span>
            </header>
            <div className="personaSpace">
              <div className="personaSpaceIntro">
                <span>Different sides. Same {creatorName}.</span>
                <p>A glimpse of my moods, depending on the moment.</p>
              </div>
              <div className="personaPreviewOptions" role="group" aria-label="Explore Emma's sides (preview only)">
                {(Object.keys(personaPreviews) as PersonaPreview[]).map((option) => (
                  <button
                    className={`personaPreviewButton ${previewPersona === option ? "selected" : ""}`}
                    key={option}
                    type="button"
                    aria-pressed={previewPersona === option}
                    onClick={() => setPreviewPersona(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            <p className="personaPreviewDescription" aria-live="polite">{personaPreviews[previewPersona]}</p>
            <div className="messages" ref={messagesRef} aria-live="polite" aria-relevant="additions text">
              <span className="chatDayline">A little moment, just for this conversation</span>
              <button type="button" className="chatRefresh" onClick={() => void refreshMessages()} disabled={loadingHistory || isTyping}>Refresh conversation</button>
              {loadingHistory && <span className="chatDayline" role="status">Loading conversation…</span>}
              {messages.map((message) => (
                <div className={`bubble ${message.sender}`} key={message.id}>{message.text}</div>
              ))}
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
                  placeholder={`Write to ${creatorName}…`}
                  aria-label={`Message ${creatorName}`}
                  disabled={isTyping || loadingHistory || Boolean(chatError)}
                />
                <button type="submit" disabled={isTyping || loadingHistory || Boolean(chatError) || !draft.trim()}>Send <span aria-hidden="true">↗</span></button>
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
