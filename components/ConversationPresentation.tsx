"use client";

import { Fragment, useState } from "react";
import type {
  FormEventHandler,
  KeyboardEventHandler,
  ReactNode,
  RefObject,
} from "react";
import {
  getConversationTimestampDisplay,
  type ConversationTimestampFormat,
} from "@/lib/conversationPresentation";
import { getCreatorMessageClusterPositions } from "@/lib/conversationClusters";
import type { RoutedMediaPresentation } from "@/lib/contentRouting";
import { isReactableDeliveredMedia } from "@/lib/mediaReactionEligibility";

export type PersonaKey = "real_me" | "midnight_me" | "parallel_me";

export type ConversationPersona = {
  key: PersonaKey;
  name: string;
  tagline: string;
};

export type ConversationMessage = {
  id: string;
  sender: "them" | "me";
  text: string;
  createdAt?: string;
  source?: "human" | "twin";
  delivery?: {
    modality: "TEXT" | "SYNTHETIC_VOICE" | "RECORDED_VOICE" | "PHOTO" | "SHORT_VIDEO" | "TEXT_MEDIA" | "VOICE_MEDIA";
    mediaId?: string;
    voiceProvenance?: "CREATOR_RECORDED" | "SYNTHETIC_TWIN";
    fixture?: boolean;
    creatorPreview?: boolean;
  };
  routedMedia?: RoutedMediaPresentation;
};

type ConversationPresentationProps = {
  creatorName: string;
  creatorPreview: boolean;
  personas: ConversationPersona[];
  selectedPersona: PersonaKey | null;
  onSelectPersona: (key: PersonaKey) => void;
  messages: ConversationMessage[];
  messagesRef: RefObject<HTMLDivElement | null>;
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onDraftKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  isTyping: boolean;
  loadingHistory: boolean;
  chatError: string | null;
  onRefresh?: () => void;
  onRetryLoading?: () => void;
  likedMediaIds?: ReadonlySet<string>;
  mediaReactionsReady?: boolean;
  mediaReactionStatus?: string | null;
  onMediaReactionChange?: (messageId: string, mediaId: string, liked: boolean) => Promise<void>;
  headerAddon?: ReactNode;
  contentRoutingPrompt?: ReactNode;
  introMarker?: string;
  timestampReference?: Date;
  timestampFormat?: ConversationTimestampFormat;
  disableSendButton?: boolean;
};

export default function ConversationPresentation({
  creatorName,
  creatorPreview,
  personas,
  selectedPersona,
  onSelectPersona,
  messages,
  messagesRef,
  draft,
  onDraftChange,
  onSubmit,
  onDraftKeyDown,
  isTyping,
  loadingHistory,
  chatError,
  onRefresh,
  onRetryLoading,
  likedMediaIds = new Set<string>(),
  mediaReactionsReady = false,
  mediaReactionStatus = null,
  onMediaReactionChange,
  headerAddon,
  contentRoutingPrompt,
  introMarker,
  timestampReference: timestampReferenceProp,
  timestampFormat,
  disableSendButton = false,
}: ConversationPresentationProps) {
  const timestampReference = timestampReferenceProp ?? new Date();
  const composerDisabled = isTyping || loadingHistory || !selectedPersona || Boolean(chatError);
  const creatorClusterPositions = getCreatorMessageClusterPositions(messages);
  let previousMessageDay: string | null = null;

  return (
    <div className="chatScene">
      <div className="chatIntro">
        {introMarker && <span className="chatReviewMarker">{introMarker}</span>}
        <span className="kicker">A space with {creatorName}</span>
        <h1>Stay a little longer.</h1>
        <p>A conversation that feels like your own little corner of the world.</p>
      </div>
      <section className="chatShell" aria-label={`Conversation with ${creatorName}`}>
        <header className="chatHeader">
          <div className="profile">
            <div className="profilePhoto" aria-label={`${creatorName} profile photo placeholder`}>
              {creatorName.charAt(0).toUpperCase()}
            </div>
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
        {headerAddon}
        <div className="personaSpace">
          <div
            className="personaPreviewOptions"
            role="group"
            aria-label={`Choose how ${creatorName}'s Twin continues the conversation in the next reply`}
          >
            {personas.map((option) => (
              <button
                className={`personaPreviewButton ${selectedPersona === option.key ? "selected" : ""}`}
                key={option.key}
                type="button"
                aria-pressed={selectedPersona === option.key}
                disabled={isTyping || loadingHistory}
                onClick={() => onSelectPersona(option.key)}
              >
                {option.name}
              </button>
            ))}
          </div>
        </div>
        <p className="personaPreviewDescription" aria-live="polite" aria-atomic="true">
          {personas.find((item) => item.key === selectedPersona)?.tagline ??
            "The Twin continues in this Creator's authorized style."}
          {` · The Twin carries this tone into the next reply. ${creatorName} remains the person in this relationship.`}
        </p>
        <div className="messages" ref={messagesRef} aria-live="polite" aria-relevant="additions text">
          {onRefresh && (
            <button
              type="button"
              className="chatRefresh"
              onClick={onRefresh}
              disabled={loadingHistory || isTyping}
            >
              Refresh conversation
            </button>
          )}
          {loadingHistory && <span className="chatDayline" role="status">Loading conversation…</span>}
          {!loadingHistory && !chatError && messages.length === 0 && (
            <p className="notice" role="status">
              Your private conversation with {creatorName} starts here. Ask a question or share something you’d like them to know.
            </p>
          )}
          {mediaReactionStatus && !creatorPreview && (
            <p className="mediaReactionUnavailable" role="status">{mediaReactionStatus}</p>
          )}
          {messages.map((message, index) => {
            const timestamp = message.createdAt
              ? getConversationTimestampDisplay(message.createdAt, timestampReference, timestampFormat)
              : null;
            const startsNewDay = Boolean(timestamp && timestamp.dayKey !== previousMessageDay);
            if (timestamp) previousMessageDay = timestamp.dayKey;
            const clusterPosition = creatorClusterPositions[index];
            const clusterClassName = clusterPosition ? `creatorCluster-${clusterPosition}` : "";
            const deliveredMediaReference = message.delivery?.mediaId &&
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(message.delivery.mediaId)
              ? `/api/media/${message.delivery.mediaId}`
              : null;
            const canReact = !creatorPreview &&
              mediaReactionsReady &&
              Boolean(onMediaReactionChange) &&
              isReactableDeliveredMedia(message);
            const reactionMediaId = canReact ? message.delivery?.mediaId : undefined;
            const reactionMediaType = message.delivery?.modality === "SHORT_VIDEO" ? "video" : "photo";

            return (
              <Fragment key={message.id}>
                {startsNewDay && timestamp && (
                  <time className="chatDateSeparator" dateTime={message.createdAt}>
                    {timestamp.dayLabel}
                  </time>
                )}
                <div className={`messageItem ${message.sender} ${clusterClassName}`.trim()}>
                  <div className={`bubble ${message.sender}`}>
                    {message.text}
                    {message.delivery && message.delivery.modality !== "TEXT" && (
                      <div
                        className="deliveryCard"
                        aria-label={`Attached ${message.delivery.modality.toLowerCase().replace("_", " ")}`}
                      >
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
                        {message.delivery.fixture &&
                          <small>Development preview only — no audio or media file attached.</small>}
                        {deliveredMediaReference && message.delivery.modality === "PHOTO" && (
                          <div className="routedMedia available">
                            <img src={deliveredMediaReference} alt={message.text || "Creator-shared photo"} />
                          </div>
                        )}
                        {deliveredMediaReference && message.delivery.modality === "SHORT_VIDEO" && (
                          <div className="routedMedia available">
                            <video
                              src={deliveredMediaReference}
                              controls
                              preload="metadata"
                              aria-label={message.text || "Creator-shared video"}
                            />
                          </div>
                        )}
                      </div>
                    )}
                    {message.routedMedia && (
                      <div className={`routedMedia ${message.routedMedia.locked ? "locked" : "available"}`}>
                        {message.routedMedia.locked ? (
                          <div className="routedMediaLocked" aria-label="Private Creator media">
                            <span aria-hidden="true">◇</span>
                            <strong>{message.routedMedia.mediaType === "VIDEO" ? "Private video" : "Private photo"}</strong>
                          </div>
                        ) : message.routedMedia.mediaType === "VIDEO" ? (
                          <video
                            src={message.routedMedia.mediaReference}
                            controls
                            preload="metadata"
                            aria-label={message.routedMedia.caption || "Creator-shared video"}
                          />
                        ) : (
                          <img
                            src={message.routedMedia.mediaReference}
                            alt={message.routedMedia.caption || "Creator-shared photo"}
                          />
                        )}
                        {message.routedMedia.locked && (
                          <small>
                            {message.routedMedia.teaser || "This moment is private."}
                            {(message.routedMedia.accessMode === "PPV" || message.routedMedia.accessMode === "SUBSCRIBER_PPV") &&
                              message.routedMedia.ppvPriceCents !== null
                              ? ` · $${((message.routedMedia.ppvPriceCents ?? 0) / 100).toFixed(2)}`
                              : ""}
                          </small>
                        )}
                      </div>
                    )}
                    {canReact && reactionMediaId && onMediaReactionChange && (
                      <MediaReactionControl
                        messageId={message.id}
                        mediaId={reactionMediaId}
                        mediaType={reactionMediaType}
                        liked={likedMediaIds.has(reactionMediaId)}
                        onChange={onMediaReactionChange}
                      />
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
          {contentRoutingPrompt}
          {isTyping && (
            <div className="bubble them typing" role="status" aria-label={`${creatorName} is composing a reply`}>
              <span className="typingDots" aria-hidden="true"><i /><i /><i /></span>
            </div>
          )}
        </div>
        <div className="chatComposer">
          <form className="chatInput" onSubmit={onSubmit}>
            <textarea
              rows={1}
              value={draft}
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={onDraftKeyDown}
              placeholder={creatorPreview ? "Write a development Subscriber message…" : `Write to ${creatorName}…`}
              aria-label={creatorPreview ? "Write a simulated Subscriber message" : `Message ${creatorName}`}
              disabled={composerDisabled}
            />
            <button
              type="submit"
              disabled={disableSendButton || composerDisabled || !draft.trim()}
            >
              Send <span aria-hidden="true">↗</span>
            </button>
          </form>
          {chatError && (
            <p className="chatError" role="alert">
              {chatError}{" "}
              {onRetryLoading && (
                <button type="button" onClick={onRetryLoading}>Retry loading</button>
              )}
            </p>
          )}
          <p className="chatDisclosure">{creatorName} and her authorised Twin may both be here.</p>
        </div>
      </section>
    </div>
  );
}

function MediaReactionControl({
  messageId,
  mediaId,
  mediaType,
  liked,
  onChange,
}: {
  messageId: string;
  mediaId: string;
  mediaType: "photo" | "video";
  liked: boolean;
  onChange: (messageId: string, mediaId: string, liked: boolean) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setSaving(true);
    setError(null);
    try {
      await onChange(messageId, mediaId, !liked);
    } catch {
      setError("Could not save your like. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mediaReactionControl">
      <button
        type="button"
        className="mediaReactionButton"
        aria-label={liked ? `Remove like from this ${mediaType}` : `Like this ${mediaType}`}
        aria-pressed={liked}
        disabled={saving}
        onClick={() => void handleClick()}
      >
        <span aria-hidden="true">{liked ? "♥" : "♡"}</span>
      </button>
      {saving && <span className="mediaReactionMessage" role="status">Saving…</span>}
      {error && <span className="mediaReactionMessage error" role="alert">{error}</span>}
    </div>
  );
}
