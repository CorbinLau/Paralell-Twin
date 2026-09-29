"use client";

import { type FormEvent, useState } from "react";
import type { ConversationMessage } from "./ConversationPresentation";
import type {
  ContentRoutingMediaType,
  ContentRoutingResult,
  RoutedMediaPresentation,
} from "@/lib/contentRouting";

type ContentRoutingPromptProps = {
  creatorName: string;
  relationshipSlug: string;
  creatorPreview: boolean;
  disabled: boolean;
  onRouted: (messages: ConversationMessage[]) => void;
};

function isRoutedMedia(value: unknown): value is RoutedMediaPresentation {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  const accessModes = ["PUBLIC", "FOLLOWER", "SUBSCRIBER", "PPV", "SUBSCRIBER_PPV"];
  return (item.mediaType === "PHOTO" || item.mediaType === "VIDEO") &&
    typeof item.theme === "string" &&
    typeof item.caption === "string" &&
    typeof item.teaser === "string" &&
    typeof item.accessMode === "string" && accessModes.includes(item.accessMode) &&
    (item.ppvPriceCents === null || Number.isInteger(item.ppvPriceCents)) &&
    typeof item.locked === "boolean" &&
    (item.locked
      ? item.mediaReference === undefined
      : typeof item.mediaReference === "string" &&
        /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.mediaReference));
}

function isRoutingResult(value: unknown): value is ContentRoutingResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  if (typeof result.requestedTheme !== "string" ||
      (result.requestedMediaType !== "PHOTO" && result.requestedMediaType !== "VIDEO")) return false;
  if (result.status === "NO_MATCH") return result.reason === "NO_ELIGIBLE_MEDIA";
  return result.status === "MATCH" && isRoutedMedia(result.match);
}

export default function ContentRoutingPrompt({
  creatorName,
  relationshipSlug,
  creatorPreview,
  disabled,
  onRouted,
}: ContentRoutingPromptProps) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState("");
  const [choosingFormat, setChoosingFormat] = useState(false);
  const [routing, setRouting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function continueToFormat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!theme.trim() || disabled) return;
    setChoosingFormat(true);
    setError(null);
  }

  async function chooseMediaType(requestedMediaType: ContentRoutingMediaType) {
    const requestedTheme = theme.trim();
    if (!requestedTheme || disabled || routing) return;
    setRouting(true);
    setError(null);
    try {
      const response = await fetch("/api/chat/content-route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          relationship: relationshipSlug,
          requestedTheme,
          requestedMediaType,
          creatorPreview,
        }),
      });
      if (!response.ok) throw new Error("That moment could not be checked right now.");
      const result: unknown = await response.json();
      if (!isRoutingResult(result)) throw new Error("That moment could not be checked right now.");

      const choiceLabel = requestedMediaType === "PHOTO" ? "Photos" : "Video";
      const commonMessages: ConversationMessage[] = [
        { id: `local-route-theme-${crypto.randomUUID()}`, sender: "me", text: requestedTheme },
        { id: `local-route-type-${crypto.randomUUID()}`, sender: "me", text: choiceLabel },
      ];
      if (result.status === "NO_MATCH") {
        onRouted([
          ...commonMessages,
          {
            id: `local-route-none-${crypto.randomUUID()}`,
            sender: "them",
            source: "twin",
            text: "I don’t have one that fits that mood right now.",
          },
        ]);
      } else {
        onRouted([
          ...commonMessages,
          {
            id: `local-route-match-${crypto.randomUUID()}`,
            sender: "them",
            source: "twin",
            text: result.match.caption.trim() || result.match.teaser.trim() || "Here’s one that fits.",
            routedMedia: result.match,
          },
        ]);
      }
      setOpen(false);
      setTheme("");
      setChoosingFormat(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "That moment could not be checked right now.");
    } finally {
      setRouting(false);
    }
  }

  if (!open) {
    return (
      <button
        className="contentRouteStart"
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Find a moment
      </button>
    );
  }

  return (
    <div className="contentRoutePrompt" aria-label={`Choose a moment with ${creatorName}`}>
      <strong>{creatorName}</strong>
      {!choosingFormat ? (
        <form onSubmit={continueToFormat}>
          <label htmlFor="content-route-theme">What are you in the mood for?</label>
          <div>
            <input
              id="content-route-theme"
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
              maxLength={80}
              autoComplete="off"
              disabled={disabled}
            />
            <button type="submit" disabled={disabled || !theme.trim()}>Next</button>
          </div>
        </form>
      ) : (
        <div>
          <p>Photos or video?</p>
          <div className="contentRouteOptions">
            <button type="button" disabled={disabled || routing} onClick={() => void chooseMediaType("PHOTO")}>
              Photos
            </button>
            <button type="button" disabled={disabled || routing} onClick={() => void chooseMediaType("VIDEO")}>
              Video
            </button>
            <button type="button" disabled={routing} onClick={() => setChoosingFormat(false)}>
              Back
            </button>
          </div>
        </div>
      )}
      <button
        className="contentRouteCancel"
        type="button"
        disabled={routing}
        onClick={() => {
          setOpen(false);
          setChoosingFormat(false);
          setError(null);
        }}
      >
        Cancel
      </button>
      {routing && <span role="status">Looking through shared moments…</span>}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
