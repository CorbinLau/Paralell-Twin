"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "./platform.module.css";

type Visibility = "PUBLIC" | "SUBSCRIBER" | "APP_ELIGIBLE" | "SPECIFIC_RELATIONSHIP" | "HUMAN_ONLY";
type ContentItem = {
  id: string; mediaType: "PHOTO" | "VIDEO"; mediaReference: string; caption: string; teaser: string;
  visibility: Visibility; publicationState: "DRAFT" | "PUBLISHED";
  specificRelationshipId: string | null; sortOrder: number;
};
type RelationshipOption = { id: string; subscriberName: string; slug: string };
const blank: Omit<ContentItem, "id"> = {
  mediaType: "PHOTO", mediaReference: "", caption: "", teaser: "",
  visibility: "SUBSCRIBER", publicationState: "DRAFT", specificRelationshipId: null, sortOrder: 0,
};
const visibilityLabels: Record<Visibility, string> = {
  PUBLIC: "Public", SUBSCRIBER: "Subscribers", APP_ELIGIBLE: "App-eligible",
  SPECIFIC_RELATIONSHIP: "Specific relationship", HUMAN_ONLY: "Only me / human-controlled",
};

export default function CreatorContentLibrary() {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [relationships, setRelationships] = useState<RelationshipOption[]>([]);
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function refresh() {
    const response = await fetch("/api/creator-platform/content", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Content library unavailable.");
    setItems(data.items); setRelationships(data.relationships);
  }
  useEffect(() => { void refresh().catch((reason) => setError(reason instanceof Error ? reason.message : "Content library unavailable.")).finally(() => setLoading(false)); }, []);
  function beginEdit(item: ContentItem) {
    setEditingId(item.id);
    setForm({
      mediaType: item.mediaType, mediaReference: item.mediaReference, caption: item.caption, teaser: item.teaser,
      visibility: item.visibility, publicationState: item.publicationState,
      specificRelationshipId: item.specificRelationshipId, sortOrder: item.sortOrder,
    });
    setError(""); setNotice("");
  }
  function newItem() { setEditingId(null); setForm(blank); setError(""); setNotice(""); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(editingId ? `/api/creator-platform/content/${editingId}` : "/api/creator-platform/content", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Content item could not be saved.");
      await refresh(); newItem(); setNotice("Content saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Content item could not be saved."); }
    finally { setSaving(false); }
  }
  async function remove(item: ContentItem) {
    if (!window.confirm("Remove this content item from your library?")) return;
    const response = await fetch(`/api/creator-platform/content/${item.id}`, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Content item could not be removed."); return; }
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    if (editingId === item.id) newItem();
  }
  if (loading) return <div className={styles.panel}>Loading your library…</div>;
  return <div className={styles.stack}>
    <section className={styles.panel}>
      <h2>{editingId ? "Edit a content item" : "Add to your library"}</h2>
      <p className={styles.muted}>Describe real, Creator-authorized media. This v0.1 library stores references and metadata; it does not upload files or transcode video. HUMAN_ONLY media never appears to subscribers or the Twin.</p>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.twoCol}>
          <label>Type<select value={form.mediaType} onChange={(e) => setForm({ ...form, mediaType: e.target.value as ContentItem["mediaType"] })}><option value="PHOTO">Photo</option><option value="VIDEO">Video placeholder</option></select></label>
          <label>Who can see it?<select value={form.visibility} onChange={(e) => setForm({
            ...form, visibility: e.target.value as Visibility,
            specificRelationshipId: e.target.value === "SPECIFIC_RELATIONSHIP" ? (form.specificRelationshipId ?? "") : null,
          })}>
            {Object.entries(visibilityLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>
        </div>
        {form.visibility === "SPECIFIC_RELATIONSHIP" && <label>Choose a relationship<select required value={form.specificRelationshipId ?? ""} onChange={(e) => setForm({ ...form, specificRelationshipId: e.target.value })}>
          <option value="">Select one</option>{relationships.map((relationship) => <option value={relationship.id} key={relationship.id}>{relationship.subscriberName} · {relationship.slug}</option>)}
        </select></label>}
        <label>Media reference<input required maxLength={500} value={form.mediaReference} onChange={(e) => setForm({ ...form, mediaReference: e.target.value })} placeholder="https://… or /demo-media/…" /></label>
        <div className={styles.twoCol}>
          <label>Caption<input maxLength={500} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} placeholder="What is actually in this photo or video?" /></label>
          <label>Teaser<input maxLength={500} value={form.teaser} onChange={(e) => setForm({ ...form, teaser: e.target.value })} placeholder="Describe the real content, not an imagined version." /></label>
        </div>
        <div className={styles.twoCol}>
          <label>Publication<select value={form.publicationState} onChange={(e) => setForm({ ...form, publicationState: e.target.value as ContentItem["publicationState"] })}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option></select></label>
          <label>Display order<input type="number" min="0" max="10000" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} /></label>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p className={styles.notice} role="status">{notice}</p>
        <div className={styles.actions}><button className="button primary" disabled={saving}>{saving ? "Saving…" : editingId ? "Save changes" : "Add content"}</button>{editingId && <button type="button" className="button secondary" onClick={newItem}>Cancel edit</button>}</div>
      </form>
    </section>
    <section className={styles.panel}>
      <h2>Your content</h2>
      {items.length === 0 ? <div className={styles.empty}>Your library is empty. Add a real photo or video reference above.</div> :
        <div className={styles.itemList}>{items.map((item) => <article className={styles.item} key={item.id}>
          <div className={styles.thumb}>{item.mediaType === "PHOTO" ? <img src={item.mediaReference} alt="" /> : "Video details"}</div>
          <div><h3>{item.caption || (item.mediaType === "PHOTO" ? "Photo" : "Video")}</h3><p className={styles.muted}>{item.teaser || "No teaser added."}</p><div className={styles.pills}><span>{visibilityLabels[item.visibility]}</span><span>{item.publicationState === "PUBLISHED" ? "Published" : "Draft"}</span></div></div>
          <div className={styles.actions}><button type="button" className="button secondary" onClick={() => beginEdit(item)}>Edit</button><button type="button" className="button secondary" onClick={() => void remove(item)}>Remove</button></div>
        </article>)}</div>}
    </section>
  </div>;
}