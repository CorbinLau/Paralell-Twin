"use client";

import Nav from "@/components/Nav";
import CreatorBPresencePreview from "@/components/CreatorBPresencePreview";
import ContentRoutingPrompt from "@/components/ContentRoutingPrompt";
import ConversationPresentation, {
  type ConversationMessage,
  type ConversationPersona,
  type PersonaKey,
} from "@/components/ConversationPresentation";
import { useParams } from "next/navigation";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";

type Message = ConversationMessage;
type PublicPersona = ConversationPersona;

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
  const [likedMediaIds, setLikedMediaIds] = useState<Set<string>>(() => new Set());
  const [mediaReactionsReady, setMediaReactionsReady] = useState(false);
  const [mediaReactionStatus, setMediaReactionStatus] = useState<string | null>(null);
  const [creatorName, setCreatorName] = useState("Creator");
  const [creatorPreview, setCreatorPreview] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const messagesRef = useRef<HTMLDivElement>(null);
  const retryRequest = useRef<{ text: string; id: string; personaKey: PersonaKey } | null>(null);

  async function refreshMessages() {
    setChatError(null);
    setLikedMediaIds(new Set());
    setMediaReactionsReady(false);
    setMediaReactionStatus(null);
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
      if (!creatorPreview) {
        try {
          const reactionResponse = await fetch(
            `/api/chat/reactions?relationship=${encodeURIComponent(relationshipSlug)}`,
            { cache: "no-store" },
          );
          if (!reactionResponse.ok) throw new Error("Media reactions are unavailable.");
          const reactionData = await reactionResponse.json() as { mediaIds?: unknown };
          if (
            !Array.isArray(reactionData.mediaIds) ||
            !reactionData.mediaIds.every((mediaId) => typeof mediaId === "string")
          ) throw new Error("Media reactions are unavailable.");
          setLikedMediaIds(new Set(reactionData.mediaIds));
          setMediaReactionsReady(true);
        } catch {
          setMediaReactionStatus("Likes are temporarily unavailable. Refresh to try again.");
        }
      }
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

      const data = await response.json() as { reply?: unknown; messages?: Message[] };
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

  async function changeMediaReaction(
    messageId: string,
    mediaId: string,
    liked: boolean,
  ): Promise<void> {
    if (creatorPreview || !mediaReactionsReady) {
      throw new Error("Media reactions are unavailable.");
    }
    const response = await fetch("/api/chat/reactions", {
      method: liked ? "PUT" : "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ relationship: relationshipSlug, messageId }),
    });
    let result: { mediaId?: unknown; liked?: unknown } | null = null;
    try {
      result = await response.json() as { mediaId?: unknown; liked?: unknown };
    } catch {
      // A malformed response is reported as a failed reaction below.
    }
    if (!response.ok || result?.mediaId !== mediaId || result.liked !== liked) {
      throw new Error("Could not save your like. Try again.");
    }
    setLikedMediaIds((current) => {
      const next = new Set(current);
      if (liked) next.add(mediaId);
      else next.delete(mediaId);
      return next;
    });
  }

  return (
    <>
      <Nav />
      <main className="chatPage">
        <ConversationPresentation
          creatorName={creatorName}
          creatorPreview={creatorPreview}
          personas={availablePersonas}
          selectedPersona={selectedPersona}
          onSelectPersona={(key) => {
            setSelectedPersona(key);
            window.sessionStorage.setItem(selectionStorageKey, key);
          }}
          messages={messages}
          likedMediaIds={likedMediaIds}
          mediaReactionsReady={mediaReactionsReady && !creatorPreview}
          mediaReactionStatus={mediaReactionStatus}
          onMediaReactionChange={changeMediaReaction}
          messagesRef={messagesRef}
          draft={draft}
          onDraftChange={setDraft}
          onSubmit={handleSubmit}
          onDraftKeyDown={handleKeyDown}
          isTyping={isTyping}
          loadingHistory={loadingHistory}
          chatError={chatError}
          onRefresh={() => void refreshMessages()}
          onRetryLoading={() => void refreshMessages()}
          contentRoutingPrompt={
            <ContentRoutingPrompt
              creatorName={creatorName}
              relationshipSlug={relationshipSlug}
              creatorPreview={creatorPreview}
              disabled={isTyping || loadingHistory || Boolean(chatError)}
              onRouted={(routedMessages) => {
                setMessages((current) => [...current, ...routedMessages]);
              }}
            />
          }
          headerAddon={creatorPreview && (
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
        />
      </main>
    </>
  );
}
