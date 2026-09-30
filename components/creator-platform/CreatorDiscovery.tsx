"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

type CreatorCard = {
  displayName: string;
  slug: string;
  shortLine: string;
  presenceLine: string;
  heroMediaReference: string | null;
};

export default function CreatorDiscovery() {
  const [creators, setCreators] = useState<CreatorCard[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void fetch("/api/creator-platform/discover", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Discovery is unavailable.");
        setCreators(data.creators);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Discovery is unavailable."))
      .finally(() => setLoading(false));
  }, []);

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

  return (
    <ul className={styles.discoveryGrid} aria-label="Creator profiles">
      {creators.map((creator) => (
        <li className={styles.discoveryItem} key={creator.slug}>
          <Link className={styles.discoveryCard} href={`/c/${creator.slug}`}>
            <div className={styles.discoveryCopy}>
              <h2>{creator.displayName}</h2>
              <p>{creator.shortLine || `A little about ${creator.displayName}, shared on their terms.`}</p>
              {creator.presenceLine && <span className={styles.discoveryPresence}>{creator.presenceLine}</span>}
              <span className={styles.discoveryOpen}>Get to know {creator.displayName} <span aria-hidden="true">↗</span></span>
            </div>
            <div className={styles.discoveryImage}>
              {creator.heroMediaReference
                ? <img src={creator.heroMediaReference} alt="" />
                : <div className={styles.discoveryFallback} aria-hidden="true" />}
              <span className={styles.discoveryImageLabel}>Creator</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}