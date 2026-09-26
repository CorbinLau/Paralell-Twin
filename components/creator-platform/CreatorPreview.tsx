"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CanonicalRelationshipProfile from "@/components/relationship-profile/CanonicalRelationshipProfile";
import {
  mapCreatorPreview,
  type CreatorPreviewPayload,
  type RelationshipProfilePreviewMode,
} from "@/lib/relationshipProfile";
import styles from "./platform.module.css";

const modes: Array<{ id: RelationshipProfilePreviewMode; label: string }> = [
  { id: "FREE", label: "Free visitor" },
  { id: "RELATIONSHIP_STARTED", label: "Relationship started" },
  { id: "SUBSCRIBER", label: "Subscriber" },
];

export default function CreatorPreview() {
  const [data, setData] = useState<CreatorPreviewPayload | null>(null);
  const [mode, setMode] = useState<RelationshipProfilePreviewMode>("FREE");
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/creator-platform/preview", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Preview unavailable.");
        setData(result as CreatorPreviewPayload);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Preview unavailable."));
  }, []);

  if (error) return <section className={styles.panel}><p className={styles.error} role="alert">{error}</p></section>;
  if (!data) return <div className={styles.panel}>Loading your preview…</div>;

  const model = mapCreatorPreview(data, mode);
  return (
    <div className={styles.stack}>
      <section className={styles.panel}>
        <div className={styles.previewControls}>
          <div>
            <h2>Preview as</h2>
            <p className={styles.muted}>Switching views changes this preview only. It does not create a relationship, subscription, or Gift.</p>
          </div>
          <div className={styles.previewModes} role="group" aria-label="Subscriber preview state">
            {modes.map((item) => (
              <button
                className={mode === item.id ? styles.previewModeActive : styles.previewMode}
                type="button"
                aria-pressed={mode === item.id}
                key={item.id}
                onClick={() => setMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className={styles.actions}>
            <Link className="button secondary" href="/creator/profile">Edit profile</Link>
            <Link className="button secondary" href="/creator/content">Edit content</Link>
            <Link className="button secondary" href="/creator/treat">Edit Creator Treat</Link>
          </div>
        </div>
      </section>
      <aside className={styles.panel}>
        <strong>Private preview</strong>
        <p className={styles.muted}>Only you can see this preview. Draft profiles stay out of Discover, and each content item keeps its own visibility.</p>
        <p className={styles.error}>Pre-production blocker: private media is currently stored as a reference, not securely uploaded and delivered. Do not use real subscriber-only media until protected storage and access checks are in place.</p>
      </aside>
      <CanonicalRelationshipProfile
        model={model}
        previewOnly
        actions={{
          startRelationship: () => undefined,
          subscribe: () => undefined,
          continueConversation: () => undefined,
          sendGift: () => undefined,
        }}
      />
    </div>
  );
}