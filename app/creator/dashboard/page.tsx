"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

type PendingReply = {
  id: string;
  subscriberName: string;
  message: string;
  createdAt: string;
  status: "pending" | "drafted" | "resolved";
  draftReply: string | null;
  draftUpdatedAt: string | null;
};

type SavedDraft = Pick<PendingReply, "id" | "status" | "draftReply" | "draftUpdatedAt">;
type ResolvedReply = { id: string; message: string; humanReply: string; resolvedAt: string; needsReview: boolean };

export default function CreatorDashboardPage() {
  const [pending, setPending] = useState<PendingReply[] | null>(null);
  const [resolved, setResolved] = useState<ResolvedReply[]>([]);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [creatorName, setCreatorName] = useState("Emma");
  const [openReply, setOpenReply] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [sendNotice, setSendNotice] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);

  const refreshPending = useCallback(async () => {
    setPendingError(null);
    setPending(null);
    try {
      const response = await fetch("/api/creator/pending-replies", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(response.status === 404
          ? "Live pending replies are available in the development prototype only."
          : "Could not load pending replies. Please try again.");
      }
      const data = await response.json() as { replies?: PendingReply[]; resolved?: ResolvedReply[]; creatorDisplayName?: string };
      if (!Array.isArray(data.replies) || !Array.isArray(data.resolved) || !data.replies.every(
        (item) => typeof item.id === "string" && typeof item.subscriberName === "string" &&
          typeof item.message === "string" && typeof item.createdAt === "string" &&
          (item.status === "pending" || item.status === "drafted") &&
          (item.draftReply === null || typeof item.draftReply === "string"),
      ) || !data.resolved.every((item) => typeof item.id === "string" &&
        typeof item.message === "string" && typeof item.humanReply === "string" &&
        typeof item.resolvedAt === "string" && typeof item.needsReview === "boolean")) throw new Error("Could not load pending replies. Please try again.");
      if (typeof data.creatorDisplayName !== "string" || !data.creatorDisplayName) throw new Error("Could not load creator details.");
      setCreatorName(data.creatorDisplayName);
      setPending(data.replies);
      setResolved(data.resolved);
    } catch (error) {
      setPendingError(error instanceof Error ? error.message : "Could not load pending replies. Please try again.");
    }
  }, []);

  useEffect(() => { void refreshPending(); }, [refreshPending]);

  function toggleReply(item: PendingReply) {
    setDraft(item.draftReply ?? "");
    setDraftError(null);
    setDraftSaved(false);
    setOpenReply((current) => current === item.id ? null : item.id);
  }

  async function saveDraft(item: PendingReply) {
    setSavingDraft(true);
    setDraftError(null);
    setDraftSaved(false);
    try {
      const response = await fetch(`/api/creator/pending-replies/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftReply: draft }),
      });
      if (!response.ok) throw new Error("Draft could not be saved. Please try again.");
      const data = await response.json() as { reply?: SavedDraft };
      if (!data.reply || data.reply.id !== item.id || data.reply.status !== "drafted" ||
          typeof data.reply.draftReply !== "string" || typeof data.reply.draftUpdatedAt !== "string") {
        throw new Error("Could not confirm that the draft was saved.");
      }
      setPending((current) => current?.map((reply) => reply.id === item.id ? { ...reply, ...data.reply } : reply) ?? null);
      setDraft(data.reply.draftReply);
      setDraftSaved(true);
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : "Draft could not be saved.");
    } finally {
      setSavingDraft(false);
    }
  }

  async function sendReply(item: PendingReply) {
    setSendingReply(true);
    setDraftError(null);
    setSendNotice(null);
    try {
      const response = await fetch(`/api/creator/pending-replies/${item.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reply: draft }),
      });
      if (!response.ok) {
        throw new Error(response.status === 409
          ? "This reply was already sent or is no longer available. Refresh replies."
          : "Reply could not be sent. Please try again.");
      }
      const result = await response.json() as { id?: string; status?: string; resolvedAt?: string; needsReview?: boolean };
      if (result.id !== item.id || result.status !== "resolved" || typeof result.resolvedAt !== "string") {
        throw new Error("Could not confirm delivery. Refresh replies before trying again.");
      }
      setPending((current) => current?.filter((reply) => reply.id !== item.id) ?? null);
      setResolved((current) => [
        { id: item.id, message: item.message, humanReply: draft, resolvedAt: result.resolvedAt!, needsReview: result.needsReview === true },
        ...current.filter((reply) => reply.id !== item.id),
      ].slice(0, 5));
      setOpenReply(null);
      setSendNotice(result.needsReview
        ? `Sent as ${creatorName}. This answer may conflict with Creator boundaries, so it will not guide the Twin until reviewed.`
        : `Sent as ${creatorName}. Alex will see your reply when he refreshes.`);
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : "Reply could not be sent.");
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <>
      <Nav />
      <main className="container creatorHome">
        <div className="creatorHomeTop">
          <div>
            <div className="kicker">{creatorName}’s space · creator view</div>
            <h1>While you were away.</h1>
            <p>A quiet place to catch up on what matters, and pick up where you’re needed.</p>
          </div>
          <span className="creatorHomeBadge">{creatorName}’s space · prototype</span>
        </div>

        <nav className="creatorHomeNav" aria-label="Creator pages">
          <Link href="/creator/dashboard" aria-current="page">Dashboard</Link>
          <Link href="/chat/emma">{creatorName}’s space <span>↗</span></Link>
          <Link href="/creator/canon">What my Twin knows</Link>
          <Link href="/creator/personas">How my Twin sounds</Link>
          <Link href="/creator/brain">Relationship Brain <small>internal prototype</small></Link>
        </nav>
        <p className="creatorSafetyNote">Prototype only · No creator sign-in yet. Use test information, not real subscriber details.</p>

        <section className="creatorSummary" aria-label="At a glance">
          <div className="creatorSummaryCard">
            <span>Conversations continued</span>
            <strong>Alex’s story</strong>
            <p>One seeded conversation to explore. Not a live count.</p>
          </div>
          <div className="creatorSummaryCard creatorSummaryPriority">
            <span>Pending for you</span>
            <strong>{pendingError ? "Unavailable" : pending === null ? "Checking…" : pending.length}</strong>
            <p>{pendingError ? "Live queue could not be shown." : "Questions waiting in your creator inbox."}</p>
          </div>
          <div className="creatorSummaryCard">
            <span>Recent relationship activity</span>
            <strong>Interview update</strong>
            <p>From Alex’s sample conversation, not a live history.</p>
          </div>
        </section>

        <section className="creatorNeeds" aria-labelledby="needs-title">
          <div className="creatorSectionHeading">
            <div>
              <div className="kicker">Your attention</div>
              <h2 id="needs-title">Needs you</h2>
              <p>Some questions are yours alone to answer. The Twin leaves room for you here.</p>
            </div>
            <button type="button" className="creatorRefresh" onClick={() => void refreshPending()}>Refresh replies</button>
          </div>
          {sendNotice && <p className="creatorSendNotice" role="status">{sendNotice}</p>}
          {pendingError && <p className="creatorEmpty" role="alert">{pendingError}</p>}
          {!pendingError && pending === null && <p className="creatorEmpty" role="status">Checking for questions waiting for you…</p>}
          {!pendingError && pending?.length === 0 && (
            <p className="creatorEmpty">Nothing needs your answer right now. New questions will appear here when they are deferred to you.</p>
          )}
          {!pendingError && pending && pending.length > 0 && (
            <div className="creatorPendingList">
              {pending.map((item) => {
                const isOpen = openReply === item.id;
                return (
                  <article className="creatorPendingItem" key={item.id}>
                    <div className="creatorPendingMeta">
                      <span className="creatorPendingAvatar" aria-hidden="true">{item.subscriberName.charAt(0)}</span>
                      <div><strong>{item.subscriberName}</strong><small>{item.status === "drafted" ? "Saved draft · not sent" : "Needs your answer"}</small></div>
                      <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
                    </div>
                    <blockquote>“{item.message}”</blockquote>
                    <p><strong>{item.status === "drafted" ? "Your draft is waiting." : "Needs your answer."}</strong> The Twin kept the conversation open without answering this for you.</p>
                    <button
                      type="button"
                      className="creatorReplyButton"
                      aria-expanded={isOpen}
                      aria-controls={`reply-draft-${item.id}`}
                      onClick={() => toggleReply(item)}
                      disabled={savingDraft || sendingReply}
                    >
                      {isOpen ? "Close draft" : item.status === "drafted" ? "Continue draft" : `Reply as ${creatorName}`} <span aria-hidden="true">↗</span>
                    </button>
                    {isOpen && (
                      <div className="creatorReplyDraft" id={`reply-draft-${item.id}`}>
                        <label htmlFor={`reply-text-${item.id}`}>Your reply to {item.subscriberName}</label>
                        <textarea
                          id={`reply-text-${item.id}`}
                          value={draft}
                          onChange={(event) => { setDraft(event.target.value); setDraftSaved(false); }}
                          placeholder="Write what you’d like to say…"
                          maxLength={5000}
                          disabled={savingDraft || sendingReply}
                        />
                        <div className="creatorDraftActions">
                          <button
                            type="button"
                            className="creatorReplyButton"
                            onClick={() => void saveDraft(item)}
                            disabled={savingDraft || sendingReply || !draft.trim() || draft.trim() === item.draftReply}
                          >{savingDraft ? "Saving…" : "Save draft"}</button>
                          <button
                            type="button"
                            className="creatorReplyButton creatorSendButton"
                            onClick={() => void sendReply(item)}
                            disabled={savingDraft || sendingReply || !draft.trim()}
                          >{sendingReply ? "Sending…" : `Send as ${creatorName}`}</button>
                          <span>{draftSaved ? "Saved. Not sent." : item.status === "drafted" && draft === item.draftReply ? "Saved draft · not sent" : item.status === "drafted" ? "Unsaved changes · not sent" : "Draft only · not sent"}</span>
                        </div>
                        {draftError && <p role="alert">{draftError}</p>}
                        {item.draftUpdatedAt && <p>Last saved <time dateTime={item.draftUpdatedAt}>{new Date(item.draftUpdatedAt).toLocaleString()}</time>.</p>}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          {!pendingError && resolved.length > 0 && (
            <div className="creatorResolved">
              <h3>Recently answered</h3>
              {resolved.map((item) => (
                <article key={item.id}>
                  <small>Sent as {creatorName} · <time dateTime={item.resolvedAt}>{new Date(item.resolvedAt).toLocaleString()}</time>{item.needsReview ? " · Needs Canon review" : ""}</small>
                  <p><strong>Alex asked:</strong> {item.message}</p>
                  <p><strong>Your answer:</strong> {item.humanReply}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="creatorLower">
          <section className="creatorDetailCard" aria-labelledby="relationship-title">
            <div className="creatorDetailTop"><span className="kicker">Sample relationship</span><span>Seeded example</span></div>
            <h2 id="relationship-title">Alex, lately.</h2>
            <p className="creatorDetailLead">Familiar. A warm, easy conversation that picked up after his job interview went well.</p>
            <dl className="creatorFacts">
              <div><dt>Where things are</dt><dd>Getting to know each other, with space for {creatorName} to step in personally.</dd></div>
              <div><dt>Recent context</dt><dd>Alex’s job interview went well.</dd></div>
              <div><dt>Things he enjoys</dt><dd>Travel · photography · music</dd></div>
            </dl>
            <Link className="creatorTextLink" href="/chat/emma">Preview {creatorName}’s space <span aria-hidden="true">↗</span></Link>
          </section>
          <section className="creatorDetailCard" aria-labelledby="activity-title">
            <div className="creatorDetailTop"><span className="kicker">Twin activity</span><span>Seeded example · not live history</span></div>
            <h2 id="activity-title">A few moments.</h2>
            <ol className="creatorActivity">
              <li><span aria-hidden="true">✦</span><div><strong>Followed up on Alex’s interview</strong><p>Picked up on something he had mentioned earlier.</p></div></li>
              <li><span aria-hidden="true">✦</span><div><strong>Stayed with his good news</strong><p>He shared that it went well; the conversation continued warmly.</p></div></li>
            </ol>
            <p className="creatorActivityNote">These moments come from the sample conversation. Live conversation history isn’t stored here yet.</p>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}