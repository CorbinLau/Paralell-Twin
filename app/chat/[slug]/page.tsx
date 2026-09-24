"use client";

import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { FormEvent, KeyboardEvent, useState } from "react";

type ChatMode = "Human" | "Twin" | "Mystery";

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

const mockReplies: Record<ChatMode, string> = {
  Human: "I’m here. Tell me what happened next.",
  Twin: "I’m listening. Tell me the part you keep replaying.",
  Mystery: "I’m here with you. Tell me what happened next.",
};

export default function ChatPrototypePage() {
  const [mode, setMode] = useState<ChatMode>("Mystery");
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [isTyping, setIsTyping] = useState(false);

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
          mode,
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
        { id: Date.now() + 1, sender: "them", text: mockReplies[mode] },
      ]);
    } finally {
      setIsTyping(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sendMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      sendMessage();
    }
  }

  return (
    <>
      <Nav />
      <main className="container section">
        <div className="kicker">A conversation with Emma</div>
        <h2>Stay close, even in the in-between.</h2>
        <p className="sectionIntro">Emma may be here herself or through her authorised Twin. Either way, the feeling of the conversation stays continuous.</p>
        <div className="chatShell">
          <div className="chatHeader">
            <div className="profile">
              <div className="profilePhoto" aria-label="Emma profile photo placeholder">E</div>
              <div>
                <strong>Emma</strong>
                <div className="profileMeta"><span className="statusDot" /> Here when she can be</div>
              </div>
            </div>
            <span className="badge">Conversation open</span>
          </div>
          <details className="debugControl">
            <summary>Prototype controls</summary>
            <div className="modeControl" aria-label="Prototype mode simulation">
              <span className="modeLabel">Simulate reply mode</span>
              <div className="modeOptions" role="group" aria-label="Choose simulated reply mode">
                {(["Human", "Twin", "Mystery"] as ChatMode[]).map((option) => (
                  <button
                    className={`modeButton ${mode === option ? "selected" : ""}`}
                    key={option}
                    type="button"
                    aria-pressed={mode === option}
                    onClick={() => setMode(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </details>
          <div className="messages" aria-live="polite">
            {messages.map((message) => (
              <div className={`bubble ${message.sender}`} key={message.id}>{message.text}</div>
            ))}
            {isTyping && <div className="bubble them typing" aria-label="Reply is being composed">Typing<span aria-hidden="true">…</span></div>}
          </div>
          <form className="chatInput" onSubmit={handleSubmit}>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message Emma…"
              aria-label="Message Emma"
              disabled={isTyping}
            />
            <button className="button primary" type="submit" disabled={isTyping || !draft.trim()}>Send</button>
          </form>
        </div>
        <p className="notice consentNote">Emma may be present herself or through an authorised Twin. That possibility is always part of the conversation.</p>
      </main>
      <Footer />
    </>
  );
}
