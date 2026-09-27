"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import ConversationPresentation, {
  type ConversationMessage,
  type ConversationPersona,
  type PersonaKey,
} from "@/components/ConversationPresentation";
import Nav from "@/components/Nav";

const personas: ConversationPersona[] = [
  { key: "real_me", name: "Real Me", tagline: "Warm, grounded and unhurried." },
  { key: "midnight_me", name: "Midnight Me", tagline: "Playful and expressive, without changing what is true." },
  { key: "parallel_me", name: "Parallel Me", tagline: "Curious, perceptive and direct." },
];

const messages: ConversationMessage[] = [
  {
    id: "review-01",
    sender: "me",
    source: "human",
    text: "huge presentation tomorrow 😭",
    createdAt: "2026-09-26T22:15:00.000Z",
  },
  {
    id: "review-02",
    sender: "them",
    source: "twin",
    text: "how’d the presentation go?",
    createdAt: "2026-09-26T22:24:00.000Z",
  },
  {
    id: "review-03",
    sender: "me",
    source: "human",
    text: "it went really well 😭 I think I nailed it",
    createdAt: "2026-09-26T22:40:00.000Z",
  },
  {
    id: "review-04",
    sender: "them",
    source: "twin",
    text: "you nailed it 😭\nknew you had it in you.",
    createdAt: "2026-09-26T22:43:00.000Z",
  },
  {
    id: "review-05",
    sender: "me",
    source: "human",
    text: "you remembered I was nervous?",
    createdAt: "2026-09-26T22:50:00.000Z",
  },
  {
    id: "review-06",
    sender: "them",
    source: "twin",
    text: "of course I did.",
    createdAt: "2026-09-26T22:54:00.000Z",
  },
  {
    id: "review-07",
    sender: "them",
    source: "twin",
    text: "I could hear you smiling when you told me.\nYou were ready.",
    createdAt: "2026-09-26T22:56:00.000Z",
  },
  {
    id: "review-08",
    sender: "me",
    source: "human",
    text: "okay that was annoyingly sweet",
    createdAt: "2026-09-27T22:11:00.000Z",
  },
  {
    id: "review-09",
    sender: "them",
    source: "twin",
    text: "dangerous feedback",
    createdAt: "2026-09-27T22:15:00.000Z",
  },
  {
    id: "review-10",
    sender: "me",
    source: "human",
    text: "don't get used to it",
    createdAt: "2026-09-27T22:16:00.000Z",
  },
  {
    id: "review-11",
    sender: "them",
    source: "twin",
    text: "too late",
    createdAt: "2026-09-27T22:18:00.000Z",
  },
  {
    id: "review-12",
    sender: "them",
    source: "twin",
    text: "I knew you had more in you.",
    createdAt: "2026-09-27T22:19:00.000Z",
  },
  {
    id: "review-13",
    sender: "them",
    source: "human",
    text: "I saw how hard you worked for it. I’m proud of you.",
    createdAt: "2026-09-27T22:20:00.000Z",
  },
  {
    id: "review-14",
    sender: "me",
    source: "human",
    text: "I’m getting emotional again 😭",
    createdAt: "2026-09-27T22:21:00.000Z",
  },
];

const timestampReference = new Date("2026-09-27T23:59:00.000Z");
const timestampFormat = { locale: "en-US", timeZone: "UTC" };

export default function ConversationSlice1Review() {
  const [selectedPersona, setSelectedPersona] = useState<PersonaKey>("real_me");
  const [draft, setDraft] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);

  function preventSending(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <>
      <Nav />
      <main className="chatPage chatReviewPage">
        <ConversationPresentation
          creatorName="Mia"
          creatorPreview={false}
          personas={personas}
          selectedPersona={selectedPersona}
          onSelectPersona={setSelectedPersona}
          messages={messages}
          messagesRef={messagesRef}
          draft={draft}
          onDraftChange={setDraft}
          onSubmit={preventSending}
          isTyping={false}
          loadingHistory={false}
          chatError={null}
          introMarker="DEV · Slice 1 + 2 Cluster Review"
          timestampReference={timestampReference}
          timestampFormat={timestampFormat}
          disableSendButton
        />
      </main>
    </>
  );
}