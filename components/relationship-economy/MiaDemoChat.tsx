"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import Nav from "@/components/Nav";
import { MIA_HERO_IMAGE } from "@/lib/miaRelationshipEconomy";
import styles from "./MiaDemoChat.module.css";

type Message = { id: number; sender: "mia" | "you"; text: string };

const scriptedReplies = [
  "That sounds like the kind of plan that starts with coffee and ends wherever the afternoon takes us.",
  "I get that. Some days a little fresh air and absolutely no itinerary is the whole plan.",
  "Okay, adding that to my imaginary list of things to think about while I make pasta.",
  "That made me smile. Tell me a little more?",
];

function chooseScriptedReply(text: string, turn: number) {
  const normalized = text.toLowerCase();
  if (normalized.includes("coffee") || normalized.includes("latte")) {
    return "You know me already. Iced oat latte, even when it’s probably too cold for one.";
  }
  if (normalized.includes("weekend") || normalized.includes("travel") || normalized.includes("trip")) {
    return "A weekend away sounds very good. Somewhere by the water, maybe, with no alarm set.";
  }
  if (normalized.includes("music") || normalized.includes("song") || normalized.includes("playlist")) {
    return "I’ve been adding to a playlist for a walk I haven’t taken yet. Send me a song for it?";
  }
  return scriptedReplies[turn % scriptedReplies.length];
}

export default function MiaDemoChat() {
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, sender: "mia", text: "Hey, you made it. I was just deciding if this counts as a slow morning or a late start." },
  ]);
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const reply = chooseScriptedReply(text, messages.length);
    setMessages((current) => [
      ...current,
      { id: Date.now(), sender: "you", text },
      { id: Date.now() + 1, sender: "mia", text: reply },
    ]);
    setDraft("");
  }

  return (
    <>
      <Nav />
      <main className={styles.page}>
        <Link className={styles.backLink} href="/creator/mia">← Back to Mia’s profile</Link>
        <header className={styles.heading}>
          <span>Relationship conversation · local demo</span>
          <h1>A little hello.</h1>
          <p>This isolated scripted preview doesn’t connect to or change the regular chat system.</p>
        </header>
        <section className={styles.chat} aria-label="Mia local demo conversation">
          <div className={styles.chatHeader}>
            <img src={MIA_HERO_IMAGE.src} alt="" />
            <div><strong>Mia</strong><span>Sydney · usually up too late</span></div>
            <span className={styles.localLabel}>Scripted demo</span>
          </div>
          <div className={styles.transcript} ref={listRef} aria-live="polite" aria-relevant="additions">
            <p className={styles.dayline}>A fresh conversation</p>
            {messages.map((message) => (
              <p className={`${styles.bubble} ${message.sender === "you" ? styles.you : styles.mia}`} key={message.id}>
                {message.text}
              </p>
            ))}
          </div>
          <form className={styles.composer} onSubmit={sendMessage}>
            <label htmlFor="mia-demo-message" className={styles.srOnly}>Message Mia</label>
            <textarea
              id="mia-demo-message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Say something…"
              rows={1}
              maxLength={1000}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button type="submit" disabled={!draft.trim()}>Send</button>
          </form>
          <p className={styles.disclosure}>Messages stay in this tab and are not sent to Mia or saved to your account.</p>
        </section>
      </main>
    </>
  );
}