"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { distributeCreatorCards } from "@/lib/creatorDiscoveryMasonry";
import styles from "./platform.module.css";
import type { DiscoverVisualTestFixture } from "./discoverVisualTestFixtures";

type CreatorProfileCard = {
  displayName: string;
  slug: string;
  shortLine: string;
  presenceLine: string;
  heroMediaReference: string | null;
  testOnly?: false;
};

type CreatorCard = CreatorProfileCard | DiscoverVisualTestFixture;

function CreatorDiscoveryCard({ creator, variant }: { creator: CreatorCard; variant?: number }) {
  const cardContent = (
    <>
      <div className={styles.discoveryImage}>
        {creator.testOnly ? (
          <div
            className={`${styles.discoveryFallback} ${styles.discoveryTestVisual}`}
            style={{ "--discover-test-tone": creator.visualTone } as CSSProperties}
            data-visual-pattern={creator.visualPattern}
            aria-hidden="true"
          >
            <span className={styles.discoveryTestIdentity}>{creator.identityMark}</span>
          </div>
        ) : creator.heroMediaReference ? (
          <img src={creator.heroMediaReference} alt="" />
        ) : (
          <div className={styles.discoveryFallback} aria-hidden="true" />
        )}
        <span className={styles.discoveryImageLabel}>Creator</span>
      </div>
      <div className={styles.discoveryCopy}>
        <h2>{creator.displayName}</h2>
        <p>{creator.shortLine || `A little about ${creator.displayName}, shared on their terms.`}</p>
        {creator.presenceLine && <span className={styles.discoveryPresence}>{creator.presenceLine}</span>}
        {!creator.testOnly && (
          <span className={styles.discoveryOpen}>
            Get to know {creator.displayName} <span aria-hidden="true">↗</span>
          </span>
        )}
      </div>
    </>
  );

  const card = creator.testOnly ? (
    <div className={`${styles.discoveryCard} ${styles.discoveryTestCard}`}>
      {cardContent}
    </div>
  ) : (
    <Link className={styles.discoveryCard} href={`/c/${creator.slug}`}>
      {cardContent}
    </Link>
  );

  return (
    <div
      className={styles.discoveryItem}
      role="listitem"
      data-variant={variant}
      data-test-only={creator.testOnly ? "true" : undefined}
      style={
        creator.testOnly
          ? { "--discover-test-aspect-ratio": creator.visualAspectRatio } as CSSProperties
          : undefined
      }
    >
      {card}
    </div>
  );
}

export default function CreatorDiscovery() {
  const [creators, setCreators] = useState<CreatorCard[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [mobileMasonry, setMobileMasonry] = useState(false);

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 680px)");
    const updateLayout = () => setMobileMasonry(mobile.matches);
    updateLayout();
    mobile.addEventListener("change", updateLayout);
    return () => {
      mobile.removeEventListener("change", updateLayout);
    };
  }, []);

  useEffect(() => {
    const testOnlyMode = process.env.NODE_ENV === "development"
      && new URLSearchParams(window.location.search).get("discover-test-only") === "1";

    if (testOnlyMode) {
      void import("./discoverVisualTestFixtures")
        .then(({ DISCOVER_VISUAL_TEST_FIXTURES }) => setCreators(DISCOVER_VISUAL_TEST_FIXTURES))
        .catch(() => setError("Development visual fixtures are unavailable."))
        .finally(() => setLoading(false));
      return;
    }

    void fetch("/api/creator-platform/discover", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Discovery is unavailable.");
        setCreators(data.creators);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Discovery is unavailable."))
      .finally(() => setLoading(false));
  }, []);

  const columns = useMemo(
    () => distributeCreatorCards(creators, 2),
    [creators],
  );

  if (loading) return <div className={styles.panel} role="status" aria-live="polite">Finding Creators…</div>;
  if (error) return <div className={styles.panel}><p className={styles.error} role="alert">{error}</p></div>;
  if (!creators.length) {
    return (
      <section className={styles.panel}>
        <div className={styles.empty}>No Creators have published a profile yet.</div>
        <p className={styles.muted}>Creators can apply to be part of the founding group.</p>
        <Link className={styles.quietLink} href="/creator/apply">For Creators: apply</Link>
      </section>
    );
  }

  const creatorListLabel = creators.some((creator) => creator.testOnly)
    ? "Development-only Creator visual fixtures"
    : "Creator profiles";

  return (
    <>
      {creators.some((creator) => creator.testOnly) && (
        <p className={styles.visualTestNotice} role="status">
          TEST ONLY · Development visual fixtures · {creators.length} synthetic Creators · no real Creator data
        </p>
      )}
      {mobileMasonry ? (
        <div className={styles.discoveryMasonry} role="list" aria-label={creatorListLabel}>
          {columns.map((column, columnIndex) => (
            <div className={styles.discoveryColumn} key={columnIndex} role="presentation">
              {column.map(({ creator, variant }) => (
                <CreatorDiscoveryCard
                  key={creator.testOnly ? `visual-test-${creator.fixtureNumber}` : creator.slug}
                  creator={creator}
                  variant={variant}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div
          className={styles.discoveryGrid}
          role="list"
          aria-label={creatorListLabel}
          data-card-count={creators.length}
        >
          {creators.map((creator) => (
            <CreatorDiscoveryCard
              key={creator.testOnly ? `visual-test-${creator.fixtureNumber}` : creator.slug}
              creator={creator}
            />
          ))}
        </div>
      )}
    </>
  );
}