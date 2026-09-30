"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { CreatorContentVisibility, CreatorTwinPermission } from "@/lib/creatorPlatform";
import {
  creatorMediaAccessModeRequiresFutureRouting,
  creatorMediaAccessModeUsesPrice,
  isCreatorMediaRoutingPermissionValid,
  type CreatorMediaAccessMode,
  type CreatorMediaRoutingStatus,
} from "@/lib/creatorMediaLibrary";
import styles from "./platform.module.css";

type ContentItem = {
  id: string;
  mediaType: "PHOTO" | "VIDEO";
  mediaReference: string;
  caption: string;
  teaser: string;
  visibility: CreatorContentVisibility;
  twinPermission: CreatorTwinPermission;
  publicationState: "DRAFT" | "PUBLISHED";
  specificRelationshipId: string | null;
  sortOrder: number;
  theme: string;
  accessMode: CreatorMediaAccessMode;
  ppvPriceCents: number | null;
  routingStatus: CreatorMediaRoutingStatus;
  routable?: boolean;
  deletionRequested?: boolean;
};
type RelationshipOption = { id: string; subscriberName: string; slug: string };
const sampleArt = [
  { label: "Warm sample artwork", reference: "/demo-media/review-public-sample.svg" },
  { label: "Lavender sample artwork", reference: "/demo-media/review-subscriber-sample.svg" },
];
const blank: Omit<ContentItem, "id"> = {
  mediaType: "PHOTO",
  mediaReference: sampleArt[0].reference,
  caption: "",
  teaser: "",
  visibility: "SUBSCRIBER",
  twinPermission: "HUMAN_ONLY",
  publicationState: "DRAFT",
  specificRelationshipId: null,
  sortOrder: 0,
  theme: "lifestyle",
  accessMode: "SUBSCRIBER",
  ppvPriceCents: null,
  routingStatus: "INACTIVE",
};
const visibilityLabels: Record<CreatorContentVisibility, string> = {
  PUBLIC: "Everyone",
  SUBSCRIBER: "Subscribers",
  APP_ELIGIBLE: "App eligibility not available",
  SPECIFIC_RELATIONSHIP: "One relationship",
  CREATOR_ONLY: "Only me",
};
const accessModeLabels: Record<CreatorMediaAccessMode, string> = {
  PUBLIC: "Public",
  FOLLOWER: "Followers · future routing",
  SUBSCRIBER: "Subscribers",
  PPV: "PPV · future routing",
  SUBSCRIBER_PPV: "Subscriber PPV · future routing",
};

function ppvPriceLabel(cents: number | null) {
  return cents === null ? null : new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export default function CreatorContentLibrary() {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [relationships, setRelationships] = useState<RelationshipOption[]>([]);
  const [form, setForm] = useState(blank);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftStarted, setDraftStarted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    const response = await fetch("/api/creator-platform/content", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Content library unavailable.");
    setItems(data.items);
    setRelationships(data.relationships);
  }

  useEffect(() => {
    void refresh()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Content library unavailable."))
      .finally(() => setLoading(false));
  }, []);

  function beginNew(mediaType: ContentItem["mediaType"]) {
    setEditingId(null);
    setDraftStarted(true);
    setForm({
      ...blank,
      mediaType,
      mediaReference: sampleArt[mediaType === "PHOTO" ? 0 : 1].reference,
    });
    setUploadFile(null);
    setError("");
    setNotice("");
  }

  function beginEdit(item: ContentItem) {
    setEditingId(item.id);
    setDraftStarted(true);
    setForm({
      mediaType: item.mediaType,
      mediaReference: item.mediaReference,
      caption: item.caption,
      teaser: item.teaser,
      visibility: item.visibility,
      twinPermission: item.twinPermission,
      publicationState: item.publicationState,
      specificRelationshipId: item.specificRelationshipId,
      sortOrder: item.sortOrder,
      theme: item.theme,
      accessMode: item.accessMode,
      ppvPriceCents: item.ppvPriceCents,
      routingStatus: item.routingStatus,
    });
    setUploadFile(null);
    setError("");
    setNotice("");
  }

  function closeEditor() {
    setEditingId(null);
    setDraftStarted(false);
    setForm(blank);
    setUploadFile(null);
    setError("");
    setNotice("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isCreatorMediaRoutingPermissionValid(form)) {
      setError("Choose “Allow my JUME to share this” or turn routing off before saving.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      let response: Response;
      if (uploadFile && !editingId) {
        const payload = new FormData();
        payload.append("file", uploadFile);
        payload.append("mediaType", form.mediaType);
        payload.append("caption", form.caption);
        payload.append("teaser", form.teaser);
        payload.append("visibility", form.visibility);
        payload.append("twinPermission", form.twinPermission);
        payload.append("publicationState", form.publicationState);
        payload.append("specificRelationshipId", form.specificRelationshipId ?? "");
        payload.append("sortOrder", String(form.sortOrder));
        payload.append("theme", form.theme);
        payload.append("accessMode", form.accessMode);
        payload.append("ppvPriceCents", form.ppvPriceCents === null ? "" : String(form.ppvPriceCents));
        payload.append("routingStatus", form.routingStatus);
        response = await fetch("/api/creator-platform/content/upload", {
          method: "POST",
          body: payload,
        });
      } else {
        response = await fetch(
          editingId ? `/api/creator-platform/content/${editingId}` : "/api/creator-platform/content",
          {
            method: editingId ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(form),
          },
        );
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "This moment could not be saved.");
      await refresh();
      closeEditor();
      setNotice("Your moment is saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "This moment could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: ContentItem) {
    if (!window.confirm("Remove this moment from your library?")) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/creator-platform/content/${item.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "This moment could not be removed.");
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      if (editingId === item.id) closeEditor();
      setNotice("The moment was removed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "This moment could not be removed.");
    }
  }

  if (loading) return <div className={styles.panel}>Loading your moments…</div>;

  return (
    <div className={styles.stack}>
      <section className={styles.panel}>
        <div className="kicker">Creator moments · pilot</div>
        <h2>Moments for your relationships</h2>
        <p className={styles.warning}>
          Real photos and short videos are stored privately. Ready for routing means a future approved routing system may consider the item; it does not send, unlock, sell, or recommend anything today. Existing audience and Twin-permission checks remain separate.
        </p>
        {!draftStarted && (
          <div className={styles.actions}>
            <button className="button primary" type="button" onClick={() => beginNew("PHOTO")}>Add a photo</button>
            <button className="button secondary" type="button" onClick={() => beginNew("VIDEO")}>Add a video</button>
          </div>
        )}
      </section>

      {draftStarted && (
        <section className={styles.panel}>
          <h2>{editingId ? "Edit media" : form.mediaType === "PHOTO" ? "Add a photo" : "Add a video"}</h2>
          <form className={styles.form} onSubmit={save}>
            <label>
              Moment type
              <select
                value={form.mediaType}
                onChange={(event) => {
                  const mediaType = event.target.value as ContentItem["mediaType"];
                  setUploadFile(null);
                  setForm((current) => ({
                    ...current,
                    mediaType,
                    mediaReference: sampleArt[mediaType === "PHOTO" ? 0 : 1].reference,
                    routingStatus: "INACTIVE",
                  }));
                }}
              >
                <option value="PHOTO">Photo</option>
                <option value="VIDEO">Video</option>
              </select>
            </label>

            <fieldset className={styles.photoPicker}>
              <legend>{form.mediaType === "PHOTO" ? "Choose sample artwork or upload a photo" : "Choose a placeholder or upload a video"}</legend>
              <p className={styles.muted}>
                Sample artwork is abstract illustration, not a photo or playable video. A selected upload replaces the sample artwork for this item.
              </p>
              <div className={styles.mediaChoiceGrid}>
                {sampleArt.map((sample) => (
                  <button
                    type="button"
                    className={`${styles.mediaChoice} ${form.mediaReference === sample.reference ? styles.selectedChoice : ""}`}
                    aria-pressed={form.mediaReference === sample.reference}
                    key={sample.reference}
                    onClick={() => {
                      setUploadFile(null);
                      setForm((current) => ({
                        ...current,
                        mediaReference: sample.reference,
                        routingStatus: "INACTIVE",
                      }));
                    }}
                  >
                    <img src={sample.reference} alt="" />
                    <span>{sample.label}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            {!editingId && (
              <label>
                Upload a private {form.mediaType === "PHOTO" ? "photo" : "video"} <span className={styles.muted}>(optional)</span>
                <input
                  key={uploadFile?.name ?? "no-file-selected"}
                  type="file"
                  accept={form.mediaType === "PHOTO"
                    ? "image/jpeg,image/png,image/webp"
                    : "video/mp4,video/webm"}
                  onChange={(event) => setUploadFile(event.currentTarget.files?.[0] ?? null)}
                />
                <span className={styles.fieldNote}>
                  {form.mediaType === "PHOTO" ? "JPEG, PNG, or WebP" : "MP4 or WebM"}; maximum 10 MB. The file is stored privately and is not placed under public assets.
                </span>
                {uploadFile && (
                  <span className={styles.fieldNote} role="status">
                    Selected: {uploadFile.name}
                  </span>
                )}
              </label>
            )}
            {editingId && form.mediaReference.startsWith("/api/media/") && (
              <p className={styles.fieldNote}>
                This private file cannot be replaced in this editor yet. Remove the item and upload it again to use a different file.
              </p>
            )}

            <label>
              Theme
              <input
                required
                maxLength={80}
                value={form.theme}
                onChange={(event) => setForm({ ...form, theme: event.target.value })}
                placeholder="lifestyle, studio, pool…"
              />
              <span className={styles.fieldNote}>Free-form pilot metadata. Themes are not a fixed taxonomy.</span>
            </label>
            <label>
              Access mode
              <select
                value={form.accessMode}
                onChange={(event) => {
                  const accessMode = event.target.value as CreatorMediaAccessMode;
                  const futureOnly = creatorMediaAccessModeRequiresFutureRouting(accessMode);
                  setForm({
                    ...form,
                    accessMode,
                    ppvPriceCents: creatorMediaAccessModeUsesPrice(accessMode) ? form.ppvPriceCents : null,
                    visibility: futureOnly
                      ? "CREATOR_ONLY"
                      : accessMode === "PUBLIC"
                        ? "PUBLIC"
                        : "SUBSCRIBER",
                    publicationState: futureOnly ? "DRAFT" : form.publicationState,
                    specificRelationshipId: futureOnly ? null : form.specificRelationshipId,
                  });
                }}
              >
                {Object.entries(accessModeLabels).map(([value, label]) => (
                  <option value={value} key={value}>{label}</option>
                ))}
              </select>
              {creatorMediaAccessModeRequiresFutureRouting(form.accessMode) && (
                <span className={styles.fieldNote}>This mode is metadata only and remains Creator-only until a later entitlement and Content Routing slice.</span>
              )}
            </label>
            {creatorMediaAccessModeUsesPrice(form.accessMode) && (
              <label>
                PPV price (USD)
                <input
                  required
                  type="number"
                  min="1"
                  max="1000"
                  step="0.01"
                  value={form.ppvPriceCents === null ? "" : (form.ppvPriceCents / 100).toFixed(2)}
                  onChange={(event) => setForm({
                    ...form,
                    ppvPriceCents: event.target.value === "" ? null : Math.round(Number(event.target.value) * 100),
                  })}
                />
                <span className={styles.fieldNote}>Recorded for future routing only. No charge, payment, entitlement, or payout is created.</span>
              </label>
            )}
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={form.routingStatus === "READY_FOR_ROUTING"}
                disabled={!uploadFile && !form.mediaReference.startsWith("/api/media/")}
                onChange={(event) => {
                  const ready = event.target.checked;
                  setForm({
                    ...form,
                    routingStatus: ready ? "READY_FOR_ROUTING" : "INACTIVE",
                    twinPermission: ready ? "TWIN_ALLOWED" : form.twinPermission,
                  });
                }}
              />
              <span>
                <strong>Allow my JUME to share this</strong>
                <small>Marks this ready for routing and permits your authorized Twin to surface it in eligible private relationships. Audience and entitlement checks still apply. For “One relationship,” the selected Subscriber must also have an active subscription to view or receive this media.</small>
              </span>
            </label>
            {!isCreatorMediaRoutingPermissionValid(form) && (
              <span className={styles.fieldNote} role="alert">
                Ready-for-routing media cannot remain Human only. Allow your JUME to share it, or turn routing off.
              </span>
            )}

            <label>
              Audience
              {creatorMediaAccessModeRequiresFutureRouting(form.accessMode) ? (
                <div className={styles.fieldNote}>
                  Creator only. Follower and PPV delivery require a later approved entitlement and Content Routing slice.
                </div>
              ) : form.visibility === "APP_ELIGIBLE" ? (
                <div className={styles.fieldNote}>
                  App eligibility is not available in this prototype. This existing setting will stay unchanged when you save.
                </div>
              ) : (
                <select
                  value={form.visibility}
                  onChange={(event) => setForm({
                    ...form,
                    visibility: event.target.value as CreatorContentVisibility,
                    specificRelationshipId: event.target.value === "SPECIFIC_RELATIONSHIP" ? (form.specificRelationshipId ?? "") : null,
                  })}
                >
                  <option value="PUBLIC">Everyone</option>
                  <option value="SUBSCRIBER">My subscribers</option>
                  <option value="SPECIFIC_RELATIONSHIP">One relationship</option>
                  <option value="CREATOR_ONLY">Only me</option>
                </select>
              )}
            </label>
            <label>
              JUME sharing permission
              <select
                value={form.twinPermission}
                onChange={(event) => {
                  const twinPermission = event.target.value as CreatorTwinPermission;
                  setForm({
                    ...form,
                    twinPermission,
                    routingStatus: twinPermission === "HUMAN_ONLY" ? "INACTIVE" : form.routingStatus,
                  });
                }}
              >
                <option value="TWIN_ALLOWED">Allow my JUME to share this</option>
                <option value="HUMAN_ONLY">Human only — do not route</option>
              </select>
              <span className={styles.fieldNote}>
                Human only lets you share this personally with your selected audience, but prevents the Twin and proactive Presence from autonomously selecting or sending this moment.
              </span>
            </label>
            {form.visibility === "SPECIFIC_RELATIONSHIP" && (
              <label>
                Choose the relationship
                <select
                  required
                  value={form.specificRelationshipId ?? ""}
                  onChange={(event) => setForm({ ...form, specificRelationshipId: event.target.value })}
                >
                  <option value="">Choose a relationship</option>
                  {relationships.map((relationship) => (
                    <option value={relationship.id} key={relationship.id}>{relationship.subscriberName}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Add a caption
              <input maxLength={500} value={form.caption} onChange={(event) => setForm({ ...form, caption: event.target.value })} placeholder="What’s happening in this moment?" />
            </label>
            {form.visibility !== "PUBLIC" && form.visibility !== "CREATOR_ONLY" && (
              <label>
                A true preview for subscribers <span className={styles.muted}>(optional)</span>
                <input maxLength={500} value={form.teaser} onChange={(event) => setForm({ ...form, teaser: event.target.value })} placeholder="Describe the actual moment, without giving it all away." />
              </label>
            )}
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={form.publicationState === "PUBLISHED"}
                disabled={creatorMediaAccessModeRequiresFutureRouting(form.accessMode)}
                onChange={(event) => setForm({
                  ...form,
                  publicationState: event.target.checked ? "PUBLISHED" : "DRAFT",
                })}
              />
              <span>
                <strong>Share this now</strong>
                <small>Leave this off to keep it as a draft.</small>
              </span>
            </label>
            {error && <p className={styles.error} role="alert">{error}</p>}
            {notice && <p className={styles.notice} role="status">{notice}</p>}
            <div className={styles.actions}>
              <button className="button primary" type="submit" disabled={saving}>
                {saving ? (uploadFile ? "Uploading…" : "Saving…") : uploadFile ? "Upload and save" : editingId ? "Save changes" : "Save this moment"}
              </button>
              <button className="button secondary" type="button" onClick={closeEditor}>Cancel</button>
            </div>
          </form>
        </section>
      )}

      <section className={styles.panel}>
        <h2>Media Library</h2>
        {items.length === 0
          ? <div className={styles.empty}>No moments added yet. Add a photo or video, then choose when it is published, who may see it, and whether your Twin may use it.</div>
          : <div className={styles.itemList}>{items.map((item) => (
            <article className={styles.item} key={item.id}>
              <div className={styles.thumb}>
                {item.mediaType === "PHOTO" ? <img src={item.mediaReference} alt="" /> : "VIDEO"}
              </div>
              <div>
                <h3>{item.caption || (item.mediaType === "PHOTO" ? "Photo moment" : "Video moment")}</h3>
                <p className={styles.muted}>{item.teaser || "No preview added."}</p>
                <div className={styles.pills}>
                  <span>{item.mediaType}</span>
                  <span>Theme: {item.theme || "Not set"}</span>
                  <span>{accessModeLabels[item.accessMode]}</span>
                  {ppvPriceLabel(item.ppvPriceCents) && <span>{ppvPriceLabel(item.ppvPriceCents)}</span>}
                  <span>{item.routable ? "Ready for routing" : item.deletionRequested ? "Removal pending" : "Not routable"}</span>
                  <span>{visibilityLabels[item.visibility]}</span>
                  <span>{item.twinPermission === "HUMAN_ONLY" ? "Human only" : "Twin may use"}</span>
                  <span>{item.publicationState === "PUBLISHED" ? "Shared" : "Draft"}</span>
                </div>
              </div>
              <div className={styles.actions}>
                <button type="button" className="button secondary" onClick={() => beginEdit(item)}>Edit</button>
                <button type="button" className="button secondary" onClick={() => void remove(item)}>Remove</button>
              </div>
            </article>
          ))}</div>}
        {error && !draftStarted && <p className={styles.error} role="alert">{error}</p>}
        {notice && !draftStarted && <p className={styles.notice} role="status">{notice}</p>}
      </section>
    </div>
  );
}
