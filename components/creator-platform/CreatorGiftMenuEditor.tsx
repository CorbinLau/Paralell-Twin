"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CREATOR_GIFT_MENU_MAX_ACTIVE_ITEMS,
  CREATOR_GIFT_MENU_MAX_ITEMS,
  validateCreatorGiftMenuItems,
  type CreatorGiftMenuItem,
  type CreatorGiftMenuInputItem,
} from "@/lib/creatorGiftMenuModel";
import { formatRelationshipProfilePrice } from "@/lib/relationshipProfile";
import styles from "./platform.module.css";
import menuStyles from "./CreatorGiftMenuEditor.module.css";

type GiftMenuDraft = CreatorGiftMenuItem & { priceText: string; contextTagsText: string };
type GiftMenuResponse = { items: CreatorGiftMenuItem[]; hasCustomMenu: boolean };

function toDraft(item: CreatorGiftMenuItem): GiftMenuDraft {
  return {
    ...item,
    contextTags: item.contextTags ?? [],
    priceText: (item.amountCents / 100).toFixed(2),
    contextTagsText: (item.contextTags ?? []).join(", "),
  };
}

function draftInput(items: readonly GiftMenuDraft[]): CreatorGiftMenuInputItem[] {
  return items.map(({ id, label, emoji, active, priceText, contextTagsText }) => ({
    id,
    label,
    emoji,
    active,
    contextTags: contextTagsText.split(",").map((tag) => tag.trim()).filter(Boolean),
    amountCents: /^\d+(?:\.\d{1,2})?$/.test(priceText)
      ? Math.round(Number(priceText) * 100)
      : Number.NaN,
  }));
}

function withDisplayOrder(items: GiftMenuDraft[]): GiftMenuDraft[] {
  return items.map((item, displayOrder) => ({ ...item, displayOrder }));
}

export default function CreatorGiftMenuEditor() {
  const [items, setItems] = useState<GiftMenuDraft[]>([]);
  const [hasCustomMenu, setHasCustomMenu] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/creator-platform/gifts", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Gift menu unavailable.");
        return data as GiftMenuResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setItems([...data.items].sort((a, b) => a.displayOrder - b.displayOrder).map(toDraft));
        setHasCustomMenu(data.hasCustomMenu);
        setReady(true);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Gift menu unavailable.");
      });
    return () => { cancelled = true; };
  }, []);

  function updateItem(id: string, patch: Partial<GiftMenuDraft>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
    setNotice("");
  }

  function moveItem(index: number, direction: -1 | 1) {
    setItems((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
      return withDisplayOrder(reordered);
    });
    setNotice("");
  }

  function addItem() {
    if (items.length >= CREATOR_GIFT_MENU_MAX_ITEMS) return;
    const active = items.filter((item) => item.active).length < CREATOR_GIFT_MENU_MAX_ACTIVE_ITEMS;
    const next: GiftMenuDraft = {
      id: crypto.randomUUID(),
      label: "A little something",
      emoji: "✨",
      amountCents: 500,
      currency: "USD",
      active,
      contextTags: [],
      displayOrder: items.length,
      priceText: "5.00",
      contextTagsText: "",
    };
    setItems((current) => withDisplayOrder([...current, next]));
    setError("");
    setNotice("");
  }

  function removeItem(id: string) {
    setItems((current) => withDisplayOrder(current.filter((item) => item.id !== id)));
    setNotice("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const validated = validateCreatorGiftMenuItems(draftInput(items));
    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/creator-platform/gifts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: validated.items }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Gift menu could not be saved.");
      const menu = data as GiftMenuResponse;
      setItems([...menu.items].sort((a, b) => a.displayOrder - b.displayOrder).map(toDraft));
      setHasCustomMenu(menu.hasCustomMenu);
      setNotice("Your Gift menu is saved for your profile and Preview.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gift menu could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  if (!ready) {
    return (
      <section className={styles.panel}>
        {error
          ? <p className={styles.error} role="alert">{error}</p>
          : <p className={styles.muted}>Loading your Gift menu…</p>}
      </section>
    );
  }

  return (
    <div className={styles.stack}>
      <section className={styles.panel}>
        <p className={styles.muted}>
          Keep up to twenty saved options, with at least one and no more than five active. Gifts are optional, separate from your monthly Creator Treat, and do not change relationship status or sentiment. This prototype records mock Gifts only; it does not process payments or fulfill orders.
        </p>
        <p className={styles.fieldNote}>
          {hasCustomMenu
            ? "Your saved menu is used on your public profile, subscriber Relationship Home, and Creator Preview."
            : "These are fallback defaults until you save: Coffee for $5.00 and Flowers for $10.00."}
          {" "}Gift prices must be between $1.00 and $100.00 USD, and at least one option must stay active.
        </p>

        <form className={styles.form} onSubmit={save}>
          <div className={menuStyles.items}>
            {items.map((item, index) => (
              <fieldset className={menuStyles.item} key={item.id}>
                <legend className={menuStyles.legend}>
                  {item.emoji || "Gift"} {item.label || `Gift ${index + 1}`}
                </legend>
                <div className={menuStyles.fields}>
                  <label>
                    Emoji or icon
                    <input
                      maxLength={32}
                      required
                      value={item.emoji}
                      onChange={(event) => updateItem(item.id, { emoji: event.target.value })}
                    />
                  </label>
                  <label>
                    Gift name
                    <input
                      maxLength={80}
                      required
                      value={item.label}
                      onChange={(event) => updateItem(item.id, { label: event.target.value })}
                    />
                  </label>
                  <label>
                    Price (USD)
                    <input
                      type="number"
                      min="1"
                      max="100"
                      step="0.01"
                      required
                      value={item.priceText}
                      onChange={(event) => updateItem(item.id, { priceText: event.target.value })}
                    />
                  </label>
                  <label className={menuStyles.contextTagsField}>
                    Context tags (optional)
                    <input
                      maxLength={400}
                      value={item.contextTagsText}
                      placeholder="coffee, late-night, just-because"
                      onChange={(event) => updateItem(item.id, { contextTagsText: event.target.value })}
                    />
                    <small>Up to five short tags. Tags are metadata only and never trigger automatic recommendations.</small>
                  </label>
                </div>
                <div className={menuStyles.footer}>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={item.active}
                      disabled={!item.active && items.filter((option) => option.active).length >= CREATOR_GIFT_MENU_MAX_ACTIVE_ITEMS}
                      onChange={(event) => updateItem(item.id, { active: event.target.checked })}
                    />
                    <span>
                      <strong>Available to subscribers</strong>
                      <small>Inactive Gifts stay in your editor but are hidden from subscribers. Up to five can be active.</small>
                    </span>
                  </label>
                  <div className={menuStyles.controls} aria-label={`Actions for ${item.label || "Gift"}`}>
                    <button
                      type="button"
                      className="button secondary"
                      aria-label={`Move ${item.label || "Gift"} up`}
                      disabled={index === 0}
                      onClick={() => moveItem(index, -1)}
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      aria-label={`Move ${item.label || "Gift"} down`}
                      disabled={index === items.length - 1}
                      onClick={() => moveItem(index, 1)}
                    >
                      Move down
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      aria-label={`Remove ${item.label || "Gift"}`}
                      onClick={() => removeItem(item.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </fieldset>
            ))}
          </div>

          {error && <p className={styles.error} role="alert">{error}</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          <div className={styles.actions}>
            <button
              type="button"
              className="button secondary"
              disabled={items.length >= CREATOR_GIFT_MENU_MAX_ITEMS || saving}
              onClick={addItem}
            >
              Add Gift option
            </button>
            <button type="submit" className="button primary" disabled={saving}>
              {saving ? "Saving…" : "Save Gift menu"}
            </button>
          </div>
        </form>
      </section>

      <aside className={styles.treatPreview} aria-label="Subscriber-facing Gift preview">
        <div className="kicker">Subscriber preview</div>
        <h2>Your available Gifts</h2>
        {items.filter((item) => item.active).length === 0
          ? <p className={styles.muted}>Activate at least one Gift to show it here.</p>
          : <div className={menuStyles.previewItems}>
              {items.filter((item) => item.active).map((item) => (
                <div className={menuStyles.previewItem} key={item.id}>
                  <span aria-hidden="true">{item.emoji}</span>
                  <strong>{item.label}</strong>
                  <span>{formatRelationshipProfilePrice(
                    /^\d+(?:\.\d{1,2})?$/.test(item.priceText)
                      ? Math.round(Number(item.priceText) * 100)
                      : item.amountCents,
                    "USD",
                  )}</span>
                </div>
              ))}
            </div>}
        <p className={styles.muted}>Only active options appear on subscriber-facing profiles. Gifts are optional and do not affect relationship status or sentiment.</p>
      </aside>
    </div>
  );
}