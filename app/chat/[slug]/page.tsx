"use client";

import Nav from "@/components/Nav";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";

type Message = {
  id: number;
  sender: "them" | "me";
  text: string;
};

const initialMessages: Message[] = [
  { id: 1, sender: "them", text: "You said your interview was today. How did it go?" },
  { id: 2, sender: "me", text: "Actually really well. I think I got it 😅" },
  { id: 3, sender: "them", text: "I had a feeling you would. You sounded more ready than you thought." },
  { id: 4, sender: "me", text: "Wait… is this you or your Twin?" },
  { id: 5, sender: "them", text: "You know both of us can be here. Do you really want me to spoil the mystery?" },
];

const personaPreviews = {
  "Real Me": "The familiar side of Emma — thoughtful, warm, and quietly present.",
  "Midnight Me": "A little more playful, for conversations that stretch into the night.",
  "Parallel Me": "The curious side that sees a moment from another angle.",
};

type PersonaPreview = keyof typeof personaPreviews;

export default function EmmaChatPage() {
  const [previewPersona, setPreviewPersona] = useState<PersonaPreview>("Real Me");
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = messagesRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, isTyping]);

  async function sendMessage() {
    const text = draft.trim();
    if (!text || isTyping) return;

    const userMessage: Message = {
      id: Date.now(),
      sender: "me",
      text,
    };
    setMessages((currentMessages) => [...currentMessages, userMessage]);
    setDraft("");
    setIsTyping(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          mode: "Mystery",
          history: messages,
        }),
      });

      if (!response.ok) {
        throw new Error("Chat request failed.");
      }

      const data = await response.json() as { reply?: unknown };
      if (typeof data.reply !== "string" || !data.reply.trim()) {
        throw new Error("Chat response was empty.");
      }
      const reply = data.reply.trim();

      setMessages((currentMessages) => [
        ...currentMessages,
        { id: Date.now() + 1, sender: "them", text: reply },
      ]);
    } catch {
      setMessages((currentMessages) => [
        ...currentMessages,
        { id: Date.now() + 1, sender: "them", text: "I’m here with you. Tell me what happened next." },
      ]);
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
            <span className="kicker">A space with Emma</span>
            <h1>Stay a little longer.</h1>
            <p>A conversation that feels like your own little corner of the world.</p>
          </div>
          <section className="chatShell" aria-label="Conversation with Emma">
            <header className="chatHeader">
            <div className="profile">
              <div className="profilePhoto" aria-label="Emma profile photo placeholder">E</div>
              <div className="profileDetails">
                <strong className="profileName">Emma</strong>
                <div className="profileMeta"><span className="statusDot" aria-hidden="true" /> Here, in her own way.</div>
              </div>
            </div>
              <span className="chatHeaderMark" aria-hidden="true">✦</span>
            </header>
            <div className="personaSpace">
              <div className="personaSpaceIntro">
                <span>Different sides. Same Emma.</span>
                <p>A glimpse of the moods that make her, her.</p>
              </div>
              <div className="personaPreviewOptions" role="group" aria-label="Explore Emma's sides">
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
              {messages.map((message) => (
                <div className={`bubble ${message.sender}`} key={message.id}>{message.text}</div>
              ))}
              {isTyping && (
                <div className="bubble them typing" role="status" aria-label="Emma is composing a reply">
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
                  placeholder="Write to Emma…"
                  aria-label="Message Emma"
                  disabled={isTyping}
                />
                <button type="submit" disabled={isTyping || !draft.trim()}>Send <span aria-hidden="true">↗</span></button>
              </form>
              <p className="chatDisclosure">Emma and her authorised Twin may both be here.</p>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
