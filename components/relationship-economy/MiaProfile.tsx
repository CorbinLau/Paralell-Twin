"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import {
  formatMiaMoney,
  getRelationshipTenure,
  getMiaMediaVisibility,
  MIA_GIFTS,
  MIA_HERO_IMAGE,
  MIA_MONTHLY_PRICE_CENTS,
  MIA_PROFILE_COPY,
  MIA_PUBLIC_MEDIA,
  MIA_SUBSCRIBER_MEDIA,
  shouldOpenMiaSubscriptionSheet,
} from "@/lib/miaRelationshipEconomy";
import { useMiaDemoEconomy } from "./useMiaDemoEconomy";
import styles from "./MiaProfile.module.css";

export default function MiaProfile() {
  const economy = useMiaDemoEconomy();
  const [subscriptionSheetOpen, setSubscriptionSheetOpen] = useState(false);
  const [giftChoicesOpen, setGiftChoicesOpen] = useState(false);
  const [giftNotice, setGiftNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!subscriptionSheetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSubscriptionSheetOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [subscriptionSheetOpen]);

  function openForSubscriberMedia(media: (typeof MIA_SUBSCRIBER_MEDIA)[number]) {
    if (shouldOpenMiaSubscriptionSheet(media, economy.state.subscribed)) {
      setSubscriptionSheetOpen(true);
    }
  }

  function sendGift(giftId: (typeof MIA_GIFTS)[number]["id"]) {
    try {
      economy.addGift(giftId);
      const gift = MIA_GIFTS.find((item) => item.id === giftId);
      setGiftNotice(gift ? `${gift.emoji} ${gift.receipt}` : "Your little something is on its way in this demo.");
      setGiftChoicesOpen(false);
    } catch {
      setGiftNotice("That little something couldn’t be saved just now.");
    }
  }

  function resetDemo() {
    if (!window.confirm("Reset Mia’s local demo? This clears the mock subscription and Gifts in this browser.")) return;
    economy.reset();
    setGiftNotice("Local demo reset. Mia’s profile is now free.");
  }

  return (
    <>
      <Nav />
      <main className={styles.page}>
        {!economy.ready && (
          <p className={styles.loading} role="status">Loading Mia’s local demo…</p>
        )}
        {economy.error && <p className={styles.error} role="alert">{economy.error}</p>}

        <section className={styles.hero} aria-labelledby="mia-name">
          <div className={styles.heroImageWrap}>
            <img className={styles.heroImage} src={MIA_HERO_IMAGE.src} alt={MIA_HERO_IMAGE.alt} />
            <span className={styles.imageCaption}>A little corner of Sydney</span>
          </div>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Creator relationship · demo</span>
            <h1 id="mia-name">Mia <span className={styles.verified} aria-label="Verified-style demo profile">✓</span></h1>
            <p className={styles.location}>{MIA_PROFILE_COPY.locationLine}</p>
            <p className={styles.bio}>{MIA_PROFILE_COPY.bio}</p>
            <p className={styles.presence}><span aria-hidden="true" />{MIA_PROFILE_COPY.presence}</p>
            <div className={styles.heroActions}>
              <Link className={styles.primaryButton} href="/creator/mia/chat">
                {economy.state.subscribed ? "Continue our conversation" : "Talk to me"}
                <span aria-hidden="true">↗</span>
              </Link>
              {economy.state.subscribed && economy.ready && (
                <span className={styles.tenure}>Together here {getRelationshipTenure(economy.state.subscribedAt).toLowerCase()}</span>
              )}
            </div>
            {economy.state.subscribed && (
              <p className={styles.relationshipNote}>We can start wherever we left off.</p>
            )}
          </div>
        </section>

        <section className={styles.mediaSection} aria-labelledby="public-media-title">
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.eyebrow}>The little things</span>
              <h2 id="public-media-title">{MIA_PROFILE_COPY.publicMediaHeading}</h2>
            </div>
            <p>Coffee runs, fresh air, and the occasional attempt to have a plan.</p>
          </div>
          <div className={styles.publicGrid}>
            {MIA_PUBLIC_MEDIA.map((media) => (
              <article className={styles.publicCard} key={media.id}>
                <img src={media.src} alt={media.alt} />
                <div className={styles.mediaCaption}>
                  <h3>{media.title}</h3>
                  <p>{media.caption}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.mediaSection} aria-labelledby="subscriber-media-title">
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.eyebrow}>{economy.state.subscribed ? "Your relationship home" : "For the closer circle"}</span>
              <h2 id="subscriber-media-title">{MIA_PROFILE_COPY.subscriberMediaHeading}</h2>
            </div>
            <p>{MIA_PROFILE_COPY.subscriberMediaSubheading}</p>
          </div>
          <div className={styles.privateGrid}>
            {MIA_SUBSCRIBER_MEDIA.map((media) => {
              const visible = getMiaMediaVisibility(media, economy.state.subscribed) === "VISIBLE";
              const content = (
                <>
                  <img className={!visible ? styles.blurredImage : ""} src={media.src} alt={media.alt} />
                  {!visible && (
                    <span className={styles.lockOverlay}>
                      <span className={styles.lockIcon} aria-hidden="true">✦</span>
                      <strong>{media.previewTeaser}</strong>
                    </span>
                  )}
                  {media.kind === "SHORT_VIDEO" && (
                    <span className={styles.duration}>▶ {media.duration}</span>
                  )}
                  <span className={styles.mediaCaption}>
                    <strong>{media.title}</strong>
                    <span>{media.caption}</span>
                  </span>
                </>
              );

              return visible ? (
                <article className={styles.privateCard} key={media.id}>{content}</article>
              ) : (
                <button
                  className={`${styles.privateCard} ${styles.lockedCard}`}
                  key={media.id}
                  type="button"
                  aria-label={`Preview ${media.title}: ${media.previewTeaser}. Opens Mia’s relationship details.`}
                  onClick={() => openForSubscriberMedia(media)}
                >
                  {content}
                </button>
              );
            })}
          </div>
          {!economy.state.subscribed && (
            <p className={styles.privateFootnote}>The same everyday moments are shown after joining. No individual photo unlocks.</p>
          )}
        </section>

        {economy.state.subscribed && (
          <section className={styles.giftSection} aria-labelledby="gift-title">
            <div className={styles.giftIntro}>
              <span className={styles.eyebrow}>If you feel like it</span>
              <h2 id="gift-title">{MIA_PROFILE_COPY.giftHeading}</h2>
              <p>{MIA_PROFILE_COPY.giftSupportNote}</p>
            </div>
            <div className={styles.giftAction}>
              <button
                type="button"
                className={styles.giftToggle}
                aria-expanded={giftChoicesOpen}
                aria-controls="mia-gift-options"
                onClick={() => setGiftChoicesOpen((open) => !open)}
              >
                <span aria-hidden="true">🎁</span>
                {giftChoicesOpen ? "Maybe later" : MIA_PROFILE_COPY.giftCta}
              </button>
              <div className={styles.giftGrid} id="mia-gift-options" hidden={!giftChoicesOpen}>
                {MIA_GIFTS.map((gift) => (
                  <button type="button" className={styles.giftButton} key={gift.id} onClick={() => sendGift(gift.id)}>
                    <span aria-hidden="true">{gift.emoji}</span>
                    <strong>{gift.label}</strong>
                    <span>{formatMiaMoney(gift.amountCents)}</span>
                  </button>
                ))}
              </div>
              {giftNotice && <p className={styles.giftNotice} role="status">{giftNotice}</p>}
            </div>
          </section>
        )}

        <section className={styles.relationshipStory} aria-labelledby="relationship-story-title">
          <span className={styles.eyebrow}>A little closer, over time</span>
          <h2 id="relationship-story-title">What staying close feels like</h2>
          <p>{MIA_PROFILE_COPY.relationshipHomePassage}</p>
          <p className={styles.storyAside}>Our conversations can carry shared context forward, and sometimes I might pop in myself.</p>
          <span className={styles.appearanceDisclosure}>{MIA_PROFILE_COPY.appearanceDisclosure}</span>
        </section>

        <section className={styles.demoControls} aria-label="Local demo controls">
          <div>
            <span className={styles.eyebrow}>Manual review controls</span>
            <strong>Local-only demo state</strong>
            <p>{economy.state.subscribed ? "Subscribed preview is active." : "Free preview is active."} No payment or renewal is processed.</p>
          </div>
          <div className={styles.controlButtons}>
            <button type="button" onClick={() => economy.setMockSubscription(false)} disabled={!economy.ready || economy.error !== null || !economy.state.subscribed}>Switch to free</button>
            <button type="button" onClick={() => economy.setMockSubscription(true)} disabled={!economy.ready || economy.error !== null || economy.state.subscribed}>Switch to subscribed</button>
            <button type="button" className={styles.resetButton} onClick={resetDemo} disabled={!economy.ready}>Reset demo</button>
          </div>
        </section>
      </main>
      <Footer />

      {subscriptionSheetOpen && (
        <div className={styles.modalBackdrop} onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSubscriptionSheetOpen(false);
        }}>
          <section className={styles.subscriptionSheet} role="dialog" aria-modal="true" aria-labelledby="subscription-title">
            <button type="button" className={styles.closeButton} aria-label="Close subscription details" onClick={() => setSubscriptionSheetOpen(false)}>×</button>
            <span className={styles.eyebrow}>A closer circle with Mia</span>
            <h2 id="subscription-title">{MIA_PROFILE_COPY.invitation}</h2>
            <p className={styles.sheetIntro}>{MIA_PROFILE_COPY.privateMediaIntro}</p>
            <p className={styles.relationshipPassage}>{MIA_PROFILE_COPY.relationshipPassage}</p>
            <p className={styles.treat}>{MIA_PROFILE_COPY.creatorTreat}</p>
            <div className={styles.priceBlock}>
              <strong>{formatMiaMoney(MIA_MONTHLY_PRICE_CENTS)}<span>/month</span></strong>
            </div>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={!economy.ready || economy.error !== null}
              onClick={() => {
                try {
                  economy.subscribe();
                  setSubscriptionSheetOpen(false);
                } catch {
                  // The hook exposes the local storage error in the page notice.
                }
              }}
            >
              {MIA_PROFILE_COPY.subscriptionCta}
              <span aria-hidden="true">↗</span>
            </button>
            <p className={styles.renewalDisclosure}>{MIA_PROFILE_COPY.renewalDisclosure}</p>
            <p className={styles.appearanceDisclosure}>{MIA_PROFILE_COPY.appearanceDisclosure}</p>
            {economy.error && <p className={styles.error} role="alert">{economy.error}</p>}
            <p className={styles.mockNotice}>Demo only · No payment or renewal is processed.</p>
          </section>
        </div>
      )}
    </>
  );
}