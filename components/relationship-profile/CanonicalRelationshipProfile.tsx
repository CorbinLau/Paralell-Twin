"use client";

import { useEffect, useState } from "react";
import {
  formatRelationshipProfilePrice,
  formatRelationshipTenure,
  getRelationshipProfileState,
  shouldOfferCreatorTreat,
  type RelationshipProfileGift,
  type RelationshipProfileViewModel,
} from "@/lib/relationshipProfile";
import styles from "@/components/relationship-economy/MiaProfile.module.css";

type Action = () => void | string | Promise<void | string>;

export type RelationshipProfileActions = {
  startRelationship: Action;
  subscribe: (promotionId?: string) => void | string | Promise<void | string>;
  continueConversation: Action;
  sendGift: (giftId: string) => void | string | Promise<void | string>;
};

export type RelationshipProfileDemoControls = {
  ready: boolean;
  error: string | null;
  subscribed: boolean;
  onSetSubscribed: (subscribed: boolean) => void;
  onReset: () => void;
};

export default function CanonicalRelationshipProfile({
  model,
  actions,
  previewOnly = false,
  demoControls,
}: {
  model: RelationshipProfileViewModel;
  actions: RelationshipProfileActions;
  previewOnly?: boolean;
  demoControls?: RelationshipProfileDemoControls;
}) {
  const [subscriptionSheetOpen, setSubscriptionSheetOpen] = useState(false);
  const [giftChoicesOpen, setGiftChoicesOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const state = getRelationshipProfileState(model.relationship);
  const treat = model.treat;
  const promotion = model.promotion;
  const canOfferTreat = shouldOfferCreatorTreat(treat?.active, model.relationship.entitled);

  useEffect(() => {
    if (!subscriptionSheetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSubscriptionSheetOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [subscriptionSheetOpen]);

  async function runAction(key: string, callback: Action | (() => void | string | Promise<void | string>), success: string) {
    setActionError("");
    setNotice("");
    if (previewOnly) {
      setNotice("Preview only. No relationship, subscription, or Gift has been created.");
      return;
    }
    setBusy(key);
    try {
      const result = await callback();
      setNotice(typeof result === "string" ? result : success);
      if (key === "subscribe") setSubscriptionSheetOpen(false);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "That action could not be completed.");
    } finally {
      setBusy("");
    }
  }

  function openTreat() {
    setActionError("");
    setNotice("");
    if (!canOfferTreat) {
      setNotice("This Creator Treat is not currently available.");
      return;
    }
    setSubscriptionSheetOpen(true);
  }

  function openLockedMedia() {
    if (model.relationship.entitled) return;
    if (canOfferTreat) openTreat();
    else setNotice("This private moment is not available right now.");
  }

  function sendGift(gift: RelationshipProfileGift) {
    void runAction(`gift:${gift.id}`, () => actions.sendGift(gift.id), "Your mock Gift was recorded. No payment was processed.");
  }

  const primaryAction = model.relationship.relationshipStarted
    ? actions.continueConversation
    : actions.startRelationship;
  const primaryActionLabel = model.relationship.relationshipStarted
    ? "Continue conversation"
    : "Start a conversation";

  return (
    <div className={`${styles.page} ${styles.productionPage}`}>
      {model.relationship.developmentPreview && (
        <p className={styles.loading} role="status">
          Development Subscriber preview. Actions are separate from a linked Subscriber account.
        </p>
      )}
      {actionError && <p className={styles.error} role="alert">{actionError}</p>}
      {notice && <p className={styles.giftNotice} role="status">{notice}</p>}

      <section className={styles.hero} aria-labelledby="relationship-profile-name">
        <div className={styles.heroImageWrap}>
          {model.creator.heroSrc
            ? <img className={styles.heroImage} src={model.creator.heroSrc} alt={model.creator.heroAlt} />
            : <div className={styles.heroPlaceholder} role="img" aria-label="No profile photo has been added yet"><span>A little corner of your world</span></div>}
          {model.creator.locationLine && <span className={styles.imageCaption}>{model.creator.locationLine}</span>}
        </div>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>
            {model.relationship.entitled ? "Your relationship home" : "A Creator relationship"}
          </span>
          <h1 id="relationship-profile-name">
            {model.creator.displayName}
            {model.creator.verifiedStyleLabel && <span className={styles.verified} aria-label={model.creator.verifiedStyleLabel}>✓</span>}
          </h1>
          {model.creator.personalityLine && <p className={styles.personality}>{model.creator.personalityLine}</p>}
          <p className={styles.bio}>{model.creator.bio}</p>
          <p className={styles.presence}><span aria-hidden="true" />{model.creator.presenceLine}</p>
          <div className={styles.heroActions}>
            <button
              className={styles.primaryButton}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => void runAction("conversation", primaryAction, "Your conversation is ready.")}
            >
              {busy === "conversation" ? "Opening…" : primaryActionLabel}
              <span aria-hidden="true">↗</span>
            </button>
            {model.relationship.entitled && model.relationship.subscribedAt && (
              <span className={styles.tenure}>Together here {formatRelationshipTenure(model.relationship.subscribedAt).toLowerCase()}</span>
            )}
          </div>
          {model.relationship.entitled && <p className={styles.relationshipNote}>{model.copy.relationshipHomeCopy}</p>}
        </div>
      </section>

      {model.publicMedia.length > 0 && (
        <section className={styles.mediaSection} aria-labelledby="public-media-heading">
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.eyebrow}>The little things</span>
              <h2 id="public-media-heading">{model.copy.publicMediaHeading}</h2>
            </div>
            <p>{model.copy.publicMediaSubheading}</p>
          </div>
          <div className={styles.publicGrid}>
            {model.publicMedia.map((media) => (
              <article className={styles.publicCard} key={media.id}>
                {media.src
                  ? <img src={media.src} alt={media.alt} />
                  : <div className={styles.previewArt}><span>Moment shared</span></div>}
                <div className={styles.mediaCaption}>
                  <h3>{media.title}</h3>
                  {media.caption && <p>{media.caption}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {model.subscriberMedia.length > 0 && (
        <section className={styles.mediaSection} aria-labelledby="subscriber-media-heading">
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.eyebrow}>{model.relationship.entitled ? "Your relationship home" : "For the closer circle"}</span>
              <h2 id="subscriber-media-heading">{model.copy.subscriberMediaHeading}</h2>
            </div>
            <p>{model.copy.subscriberMediaSubheading}</p>
          </div>
          <div className={styles.privateGrid}>
            {model.subscriberMedia.map((media, index) => {
              const visual = media.src ?? media.previewSrc;
              const content = (
                <>
                  {visual
                    ? <img className={media.locked ? styles.blurredImage : undefined} src={visual} alt={media.locked ? "" : media.alt} />
                    : <div className={`${styles.previewArt} ${index % 2 ? styles.previewArtAlt : ""}`} aria-hidden="true"><span>Private moment</span></div>}
                  {media.locked && (
                    <span className={styles.lockOverlay}>
                      <strong>{media.teaser || "A moment shared with subscribers"}</strong>
                    </span>
                  )}
                  {media.kind === "SHORT_VIDEO" && <span className={styles.duration}>▶ {media.duration || "Video"}</span>}
                  <span className={styles.mediaCaption}>
                    <strong>{media.title}</strong>
                    {media.caption && <span>{media.caption}</span>}
                  </span>
                </>
              );
              return media.locked ? (
                <button
                  className={`${styles.privateCard} ${styles.lockedCard}`}
                  key={media.id}
                  type="button"
                  aria-label={`${media.title}: ${media.teaser || "Private Creator content"}. View the Creator Treat.`}
                  onClick={openLockedMedia}
                >
                  {content}
                </button>
              ) : (
                <article className={styles.privateCard} key={media.id}>{content}</article>
              );
            })}
          </div>
          {!model.relationship.entitled && (
            <p className={styles.privateFootnote}>The preview describes real shared content; individual moments are not sold separately.</p>
          )}
        </section>
      )}

      {!model.relationship.entitled && model.publicMedia.length === 0 && model.subscriberMedia.length === 0 && (
        <section className={styles.emptyMediaState} aria-label="Creator moments">
          <span className={styles.eyebrow}>A little more to discover</span>
          <p>No moments have been shared here yet.</p>
        </section>
      )}

      {model.relationship.relationshipStarted && !model.relationship.entitled && (
        <section className={styles.relationshipStarted} aria-live="polite">
          <span className={styles.eyebrow}>
            {state === "ENTITLEMENT_ENDED" ? "A relationship already started" : "Your relationship has started"}
          </span>
          <h2>{state === "ENTITLEMENT_ENDED" ? "Welcome back" : model.copy.relationshipStartedHeading}</h2>
          <p>{state === "ENTITLEMENT_ENDED"
            ? "Your previous subscription has ended. Public moments remain available; the Creator Treat is here if you want to stay closer again."
            : model.copy.relationshipStartedCopy}</p>
        </section>
      )}

      {canOfferTreat && (
        <section className={styles.treatOffer} aria-labelledby="creator-treat-heading">
          <div>
            <span className={styles.eyebrow}>
              {promotion
                ? `${model.copy.treatEyebrow} · ${promotion.type === "COME_BACK" ? "Come-back offer" : "First-month offer"}`
                : model.copy.treatEyebrow}
            </span>
            <h2 id="creator-treat-heading">{promotion?.invitationCopy || model.copy.treatHeading}</h2>
            {!promotion && treat?.invitationCopy && <p className={styles.treatQuote}>{treat.invitationCopy}</p>}
            {promotion ? (
              <>
                <p className={styles.treatPrice}>
                  {formatRelationshipProfilePrice(promotion.promotionalPriceCents, promotion.currency)}
                  <span>{promotion.type === "COME_BACK" ? " for your first month back" : " for your first month"}</span>
                </p>
                <p className={styles.renewalDisclosure}>
                  Then {formatRelationshipProfilePrice(promotion.normalMonthlyPriceCents, promotion.currency)}/month · Renews monthly · Cancel anytime
                </p>
              </>
            ) : (
              <>
                <p className={styles.treatPrice}>{formatRelationshipProfilePrice(treat!.monthlyPriceCents, treat!.currency)} <span>/ month</span></p>
                <p className={styles.renewalDisclosure}>{model.copy.renewalDisclosure}</p>
              </>
            )}
          </div>
          <button className={styles.primaryButton} type="button" onClick={openTreat}>
            {promotion?.ctaCopy || treat?.ctaCopy || "Stay a little closer"} <span aria-hidden="true">↗</span>
          </button>
        </section>
      )}
      {treat && !treat.active && (
        <p className={styles.unavailableTreat} role="status">This Creator Treat is paused for now.</p>
      )}

      {(model.copy.relationshipStory || model.relationship.entitled) && (
        <section className={styles.relationshipStory} aria-labelledby="relationship-story-heading">
          <span className={styles.eyebrow}>A little closer, over time</span>
          <h2 id="relationship-story-heading">{model.copy.relationshipStoryHeading || model.copy.relationshipHomeHeading}</h2>
          <p>{model.copy.relationshipStory || model.copy.relationshipHomeCopy}</p>
          {model.copy.relationshipStoryAside && <p className={styles.storyAside}>{model.copy.relationshipStoryAside}</p>}
          {model.copy.appearanceDisclosure && <span className={styles.appearanceDisclosure}>{model.copy.appearanceDisclosure}</span>}
        </section>
      )}

      {model.relationship.entitled && model.gifts.length > 0 && (
        <section className={styles.giftSection} aria-labelledby="relationship-gift-heading">
          <div className={styles.giftIntro}>
            <div>
              <span className={styles.eyebrow}>If you feel like it</span>
              <h2 id="relationship-gift-heading">{model.copy.giftHeading}</h2>
              {model.copy.giftSupportNote && <p>{model.copy.giftSupportNote}</p>}
            </div>
          </div>
          <div className={styles.giftAction}>
            <button
              type="button"
              className={styles.giftToggle}
              aria-expanded={giftChoicesOpen}
              aria-controls="relationship-gift-options"
              onClick={() => setGiftChoicesOpen((open) => !open)}
            >
              {giftChoicesOpen ? "Maybe later" : model.copy.giftCta}
            </button>
            <div className={styles.giftGrid} id="relationship-gift-options" hidden={!giftChoicesOpen}>
              {model.gifts.map((gift) => (
                <button
                  type="button"
                  className={styles.giftButton}
                  key={gift.id}
                  disabled={Boolean(busy)}
                  onClick={() => sendGift(gift)}
                >
                  <span aria-hidden="true">{gift.emoji}</span>
                  <strong>{gift.label}</strong>
                  <span>{formatRelationshipProfilePrice(gift.amountCents, gift.currency)}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {demoControls && (
        <section className={styles.demoControls} aria-label="Local Mia reference controls">
          <div>
            <span className={styles.eyebrow}>Manual review controls</span>
            <strong>Local-only demo state</strong>
            <p>{demoControls.subscribed ? "Subscribed preview is active." : "Free preview is active."} No payment or renewal is processed.</p>
            {demoControls.error && <p className={styles.error} role="alert">{demoControls.error}</p>}
          </div>
          <div className={styles.controlButtons}>
            <button type="button" onClick={() => demoControls.onSetSubscribed(false)} disabled={!demoControls.ready || !demoControls.subscribed}>Switch to free</button>
            <button type="button" onClick={() => demoControls.onSetSubscribed(true)} disabled={!demoControls.ready || demoControls.subscribed}>Switch to subscribed</button>
            <button
              type="button"
              className={styles.resetButton}
              disabled={!demoControls.ready}
              onClick={demoControls.onReset}
            >
              Reset demo
            </button>
          </div>
        </section>
      )}

      {subscriptionSheetOpen && treat && (
        <div
          className={styles.modalBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSubscriptionSheetOpen(false);
          }}
        >
          <section className={styles.subscriptionSheet} role="dialog" aria-modal="true" aria-labelledby="relationship-treat-title">
            <button type="button" className={styles.closeButton} aria-label="Close Creator Treat details" onClick={() => setSubscriptionSheetOpen(false)}>×</button>
            <span className={styles.eyebrow}>A closer circle with {model.creator.displayName}</span>
            <h2 id="relationship-treat-title">{promotion?.invitationCopy || model.copy.treatIntro || treat.invitationCopy || "Stay a little closer."}</h2>
            {!promotion && treat.invitationCopy && model.copy.treatIntro && <p className={styles.sheetIntro}>{treat.invitationCopy}</p>}
            <p className={styles.relationshipPassage}>{model.copy.relationshipHomeCopy}</p>
            <div className={styles.priceBlock}>
              {promotion ? (
                <strong>
                  {formatRelationshipProfilePrice(promotion.promotionalPriceCents, promotion.currency)}
                  <span>{promotion.type === "COME_BACK" ? " for your first month back" : " for your first month"}</span>
                </strong>
              ) : (
                <strong>{formatRelationshipProfilePrice(treat.monthlyPriceCents, treat.currency)}<span>/month</span></strong>
              )}
            </div>
            {promotion && (
              <p className={styles.renewalDisclosure}>
                Then {formatRelationshipProfilePrice(promotion.normalMonthlyPriceCents, promotion.currency)}/month · Renews monthly · Cancel anytime
              </p>
            )}
            <button
              type="button"
              className={styles.primaryButton}
              disabled={Boolean(busy) || !treat.active}
              onClick={() => void runAction(
                "subscribe",
                () => actions.subscribe(promotion?.id),
                "Your mock subscription is active. No payment was processed.",
              )}
            >
              {busy === "subscribe" ? "Saving…" : promotion?.ctaCopy || treat.ctaCopy || "Stay a little closer"}
              <span aria-hidden="true">↗</span>
            </button>
            <p className={styles.renewalDisclosure}>{model.copy.renewalDisclosure}</p>
            {model.copy.appearanceDisclosure && <p className={styles.appearanceDisclosure}>{model.copy.appearanceDisclosure}</p>}
            <p className={styles.mockNotice}>{model.copy.paymentDisclosure}</p>
            {actionError && <p className={styles.error} role="alert">{actionError}</p>}
            {notice && <p className={styles.giftNotice} role="status">{notice}</p>}
          </section>
        </div>
      )}
    </div>
  );
}