"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { CreatorContentVisibility, CreatorTwinPermission } from "@/lib/creatorPlatform";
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
};
const visibilityLabels: Record<CreatorContentVisibility, string> = {
  PUBLIC: "Everyone",
  SUBSCRIBER: "Subscribers",
  APP_ELIGIBLE: "App eligibility not available",
  SPECIFIC_RELATIONSHIP: "One relationship",
  CREATOR_ONLY: "Only me",
};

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
    setSaving(true);
    setError("");
    setNotice("");
    try {
      let response: Response;
      if (uploadFile && !editingId) {
        const payload = new FormData();
        payload.append("file", uploadFile);
        payload.append("caption", form.caption);
        payload.append("teaser", form.teaser);
        payload.append("visibility", form.visibility);
        payload.append("twinPermission", form.twinPermission);
        payload.append("publicationState", form.publicationState);
        payload.append("specificRelationshipId", form.specificRelationshipId ?? "");
        payload.append("sortOrder", String(form.sortOrder));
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
        <div className="kicker">Your moments</div>
        <h2>Choose what you want to share</h2>
        <p className={styles.warning}>
          Real photos can be uploaded to private storage and are delivered only after the audience check. Sample artwork remains public demo art. Twin permission is recorded separately; this prototype does not autonomously select or send Creator Platform media.
        </p>
        {!draftStarted && (
          <div className={styles.actions}>
            <button className="button primary" type="button" onClick={() => beginNew("PHOTO")}>Add a photo</button>
            <button className="button secondary" type="button" onClick={() => beginNew("VIDEO")}>Add a video placeholder</button>
          </div>
        )}
      </section>

      {draftStarted && (
        <section className={styles.panel}>
          <h2>{editingId ? "Edit this moment" : form.mediaType === "PHOTO" ? "Add a photo" : "Add a video placeholder"}</h2>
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
                  }));
                }}
              >
                <option value="PHOTO">Photo</option>
                <option value="VIDEO">Video placeholder</option>
              </select>
            </label>

            <fieldset className={styles.photoPicker}>
              <legend>{form.mediaType === "PHOTO" ? "Choose sample artwork or upload a photo" : "Choose a video placeholder image"}</legend>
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
                      setForm((current) => ({ ...current, mediaReference: sample.reference }));
                    }}
                  >
                    <img src={sample.reference} alt="" />
                    <span>{sample.label}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            {form.mediaType === "PHOTO" && !editingId && (
              <label>
                Upload a private photo <span className={styles.muted}>(optional)</span>
                <input
                  key={uploadFile?.name ?? "no-file-selected"}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => setUploadFile(event.currentTarget.files?.[0] ?? null)}
                />
                <span className={styles.fieldNote}>
                  JPEG, PNG, or WebP; maximum 10 MB. The file is stored privately and is not placed under public assets.
                </span>
                {uploadFile && (
                  <span className={styles.fieldNote} role="status">
                    Selected: {uploadFile.name}
                  </span>
                )}
              </label>
            )}
            {form.mediaType === "PHOTO" && editingId && form.mediaReference.startsWith("/api/media/") && (
              <p className={styles.fieldNote}>
                This private photo cannot be replaced in this editor yet. Remove the moment and upload it again to use a different image.
              </p>
            )}

            <label>
              Audience
              {form.visibility === "APP_ELIGIBLE" ? (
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
              Can your Twin use this?
              <select
                value={form.twinPermission}
                onChange={(event) => setForm({ ...form, twinPermission: event.target.value as CreatorTwinPermission })}
              >
                <option value="TWIN_ALLOWED">Twin may use this</option>
                <option value="HUMAN_ONLY">Human only</option>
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
        <h2>Your library</h2>
        {items.length === 0
          ? <div className={styles.empty}>Your library is empty. Add a sample moment or upload a private photo to preview the sharing controls.</div>
          : <div className={styles.itemList}>{items.map((item) => (
            <article className={styles.item} key={item.id}>
              <div className={styles.thumb}>
                {item.mediaType === "PHOTO" ? <img src={item.mediaReference} alt="" /> : "Video placeholder"}
              </div>
              <div>
                <h3>{item.caption || (item.mediaType === "PHOTO" ? "Photo moment" : "Video moment")}</h3>
                <p className={styles.muted}>{item.teaser || "No preview added."}</p>
                <div className={styles.pills}>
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