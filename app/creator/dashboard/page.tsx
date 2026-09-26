"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import MiaCommercialPanel from "@/components/relationship-economy/MiaCommercialPanel";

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
type ActivitySummary = {
  recentMessages: Array<{ role: "creator"; source: "human" | "twin"; content: string; created_at: string }>;
  openLoops: Array<{ content: string; due_at: string | null }>;
  pendingHumanReplies: Array<{ original_question: string; created_at: string }>;
  conversationsContinued: number;
  whileAway: Array<{
    relationshipId: string;
    slug: string;
    subscriberName: string;
    whatHappened: string[];
    whatChanged: string[];
    needsCreator: string[];
    lastPresenceText: string;
    latestSubscriberReply: string | null;
    resolutionSummary: string | null;
    humanAppearanceAt: string | null;
    subscriberReplyAfterAppearance: string | null;
    rhythm: {
      lastSubscriberMessageAt: string | null;
      lastTwinMessageAt: string | null;
      lastHumanCreatorMessageAt: string | null;
      lastProactivePresenceAt: string | null;
      lastHumanAppearanceAt: string | null;
      recentProactiveCount: number;
      unresolvedOpenLoopCount: number;
    };
    messagesSincePresence: number;
    twinMessagesSincePresence: number;
    openLoopsResolved: number;
    relatedLoopStatus: "active" | "resolved" | null;
  }>;
};

export default function CreatorDashboardPage() {
  const [pending, setPending] = useState<PendingReply[] | null>(null);
  const [resolved, setResolved] = useState<ResolvedReply[]>([]);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [creatorName, setCreatorName] = useState("Creator");
  const [openReply, setOpenReply] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [sendNotice, setSendNotice] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);
  const [awayActivity, setAwayActivity] = useState<string[]>([]);
  const [continuitySummaries, setContinuitySummaries] = useState<ActivitySummary["whileAway"]>([]);
  const [conversationsContinued, setConversationsContinued] = useState<number | null>(null);
  const [creatorAccess, setCreatorAccess] = useState<"checking" | "linked" | "unlinked" | "unavailable">("checking");
  const [creatorBPreviewAvailable, setCreatorBPreviewAvailable] = useState(false);

  const refreshPending = useCallback(async () => {
    setPendingError(null);
    setPending(null);
    setConversationsContinued(null);
    setCreatorAccess("checking");
    try {
      const response = await fetch("/api/creator/pending-replies", { cache: "no-store" });
      if (!response.ok) {
        const accessDenied = response.status === 401 || response.status === 403;
        setCreatorAccess(accessDenied ? "unlinked" : "unavailable");
        if (accessDenied) {
          setCreatorName("Creator");
          setResolved([]);
          setAwayActivity([]);
          setContinuitySummaries([]);
        }
        throw new Error(response.status === 404
          ? "Live pending replies are available in the development prototype only."
          : "Could not load pending replies. Please try again.");
      }
      const data = await response.json() as { replies?: PendingReply[]; resolved?: ResolvedReply[]; creatorDisplayName?: string; activity?: ActivitySummary };
      if (!Array.isArray(data.replies) || !Array.isArray(data.resolved) || !data.activity ||
          typeof data.activity.conversationsContinued !== "number" || !Number.isFinite(data.activity.conversationsContinued) ||
          !Array.isArray(data.activity.recentMessages) || !Array.isArray(data.activity.openLoops) ||
          !Array.isArray(data.activity.pendingHumanReplies) || !Array.isArray(data.activity.whileAway) ||
          !data.activity.whileAway.every((item) =>
            typeof item.relationshipId === "string" && typeof item.slug === "string" &&
            typeof item.subscriberName === "string" && Array.isArray(item.whatHappened) &&
            Array.isArray(item.whatChanged) && Array.isArray(item.needsCreator) &&
            typeof item.lastPresenceText === "string" &&
            (item.latestSubscriberReply === null || typeof item.latestSubscriberReply === "string") &&
            (item.resolutionSummary === null || typeof item.resolutionSummary === "string") &&
            (item.humanAppearanceAt === null || typeof item.humanAppearanceAt === "string") &&
            (item.subscriberReplyAfterAppearance === null || typeof item.subscriberReplyAfterAppearance === "string") &&
            typeof item.rhythm === "object" && item.rhythm !== null &&
            ["lastSubscriberMessageAt", "lastTwinMessageAt", "lastHumanCreatorMessageAt", "lastProactivePresenceAt", "lastHumanAppearanceAt"]
              .every((key) => item.rhythm[key as keyof typeof item.rhythm] === null ||
                typeof item.rhythm[key as keyof typeof item.rhythm] === "string") &&
            Number.isFinite(item.rhythm.recentProactiveCount) &&
            Number.isFinite(item.rhythm.unresolvedOpenLoopCount) &&
            typeof item.messagesSincePresence === "number" &&
            typeof item.twinMessagesSincePresence === "number" &&
            (item.relatedLoopStatus === null || item.relatedLoopStatus === "active" || item.relatedLoopStatus === "resolved") &&
            typeof item.openLoopsResolved === "number") ||
          !data.replies.every(
        (item) => typeof item.id === "string" && typeof item.subscriberName === "string" &&
          typeof item.message === "string" && typeof item.createdAt === "string" &&
          (item.status === "pending" || item.status === "drafted") &&
          (item.draftReply === null || typeof item.draftReply === "string"),
      ) || !data.resolved.every((item) => typeof item.id === "string" &&
        typeof item.message === "string" && typeof item.humanReply === "string" &&
        typeof item.resolvedAt === "string" && typeof item.needsReview === "boolean")) throw new Error("Could not load pending replies. Please try again.");
      if (typeof data.creatorDisplayName !== "string" || !data.creatorDisplayName) throw new Error("Could not load creator details.");
      setCreatorName(data.creatorDisplayName);
      setCreatorAccess("linked");
      setPending(data.replies);
      setResolved(data.resolved);
      setConversationsContinued(data.activity.conversationsContinued);
      setContinuitySummaries(data.activity.whileAway);
      setAwayActivity([
        ...data.activity.pendingHumanReplies.slice(0, 3).map(() => "A subscriber is waiting for your reply."),
        ...data.activity.openLoops.slice(0, 3).map((item) => item.content),
        ...data.activity.recentMessages.slice(0, 3).map((item) => item.content),
      ].slice(0, 5));
    } catch (error) {
      setCreatorAccess((current) => current === "unlinked" ? current : "unavailable");
      setPendingError(error instanceof Error ? error.message : "Could not load pending replies. Please try again.");
    }
  }, []);

  useEffect(() => { void refreshPending(); }, [refreshPending]);
  useEffect(() => {
    let active = true;
    void fetch("/api/dev/subscriber-experience", { cache: "no-store" })
      .then((response) => {
        if (active) setCreatorBPreviewAvailable(response.ok);
      })
      .catch(() => {
        if (active) setCreatorBPreviewAvailable(false);
      });
    return () => { active = false; };
  }, []);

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
        : `Sent as ${creatorName}. ${item.subscriberName} will see your reply when they refresh.`);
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
          <Link href="/creator/canon">What my Twin knows</Link>
          <Link href="/creator/personas">How my Twin sounds</Link>
          <Link href="/creator/twin/calibrate">Calibrate my Twin</Link>
          <Link href="/creator/brain">Relationship Brain <small>internal prototype</small></Link>
        </nav>
        {creatorAccess === "unlinked" && (
          <p className="creatorSafetyNote">Sign in with a linked Creator account to manage subscriber details.</p>
        )}
        {creatorAccess === "linked" && <MiaCommercialPanel />}

        <section className="creatorSummary" aria-label="At a glance">
           <div className="creatorSummaryCard">
            <span>Conversations continued</span>
            <strong>{conversationsContinued === null ? (pendingError ? "—" : "Checking…") : conversationsContinued}</strong>
            <p>{pendingError
              ? "Saved relationship activity could not be loaded."
              : conversationsContinued === null
                ? "Checking saved relationship activity."
                : "Relationships with a Twin reply after a delivered check-in."}</p>
          </div>
          <div className="creatorSummaryCard creatorSummaryPriority">
            <span>Pending for you</span>
            <strong>{pendingError ? "Unavailable" : pending === null ? "Checking…" : pending.length}</strong>
            <p>{pendingError ? "Live queue could not be shown." : "Questions waiting in your creator inbox."}</p>
          </div>
           <div className="creatorSummaryCard">
            <span>Recent relationship activity</span>
             <strong>{awayActivity.length}</strong>
             <p>Recent conversation activity.</p>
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
                  <p><strong>Subscriber asked:</strong> {item.message}</p>
                  <p><strong>Your answer:</strong> {item.humanReply}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="creatorNeeds" aria-labelledby="while-away-title">
          <div className="creatorNeedsHeader">
            <div>
              <span className="kicker">Relationship continuity</span>
              <h2 id="while-away-title">While you were away</h2>
            </div>
            {creatorBPreviewAvailable && (
              <Link className="creatorReplyButton" href="/chat/beta-b?creatorPreview=1">
                Open Creator B development scenario
              </Link>
            )}
          </div>
          {creatorAccess === "checking" ? (
            <p className="creatorActivityNote">Checking saved relationship activity…</p>
          ) : pendingError ? (
            <p className="creatorActivityNote">Saved relationship activity could not be loaded.</p>
          ) : continuitySummaries.length === 0 ? (
            <p className="creatorActivityNote">No proactive check-ins have been delivered yet.</p>
          ) : (
            <div className="creatorPendingList">
              {continuitySummaries.map((summary) => (
                <article className="creatorPendingItem" key={summary.relationshipId}>
                  <div className="creatorPendingTop">
                    <h3>{summary.subscriberName}</h3>
                    <span>{summary.messagesSincePresence} messages since check-in</span>
                  </div>
                  <div className="creatorAwaySummary">
                    <p>{summary.whatHappened[0] ?? "Twin check-in recorded."}</p>
                    <p>
                      <strong>Subscriber outcome </strong>
                      {summary.resolutionSummary ?? summary.latestSubscriberReply ?? "No Subscriber outcome is recorded after the check-in."}
                    </p>
                    <p>
                      <strong>Follow-up</strong>
                      {summary.relatedLoopStatus === "resolved" ? "Resolved."
                        : summary.relatedLoopStatus === "active" ? "Still open."
                          : "Status is not available in saved relationship data."}
                    </p>
                    {summary.humanAppearanceAt && (
                      <p>
                        <strong>Creator appeared </strong>
                        <time dateTime={summary.humanAppearanceAt}>
                          {new Date(summary.humanAppearanceAt).toLocaleString()}
                        </time>
                      </p>
                    )}
                    {summary.subscriberReplyAfterAppearance && (
                      <p>
                        <strong>Subscriber response after appearance </strong>
                        {summary.subscriberReplyAfterAppearance}
                      </p>
                    )}
                    <p>
                      <strong>Relationship rhythm </strong>
                      Last Subscriber message: {summary.rhythm.lastSubscriberMessageAt
                        ? new Date(summary.rhythm.lastSubscriberMessageAt).toLocaleString() : "not recorded"};{" "}
                      last Twin message: {summary.rhythm.lastTwinMessageAt
                        ? new Date(summary.rhythm.lastTwinMessageAt).toLocaleString() : "not recorded"};{" "}
                      recent delivered check-ins: {summary.rhythm.recentProactiveCount};{" "}
                      active Open Loops: {summary.rhythm.unresolvedOpenLoopCount}.
                    </p>
                  </div>
                  <Link
                    className="creatorReplyButton"
                    href={`/creator/relationships/${encodeURIComponent(summary.relationshipId)}`}
                    aria-label={`Open ${summary.subscriberName}'s relationship and reply as yourself`}
                  >
                    Open relationship
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="creatorLower">
          <section className="creatorDetailCard" aria-labelledby="relationship-title">
            <div className="creatorDetailTop"><span className="kicker">Relationship details</span><span>Live data only</span></div>
            <h2 id="relationship-title">No relationship selected.</h2>
            <p className="creatorDetailLead">Relationship details will appear when an authorized subscriber relationship is available.</p>
            <dl className="creatorFacts">
              <div><dt>Where things are</dt><dd>Unavailable until a linked relationship is selected.</dd></div>
              <div><dt>Recent context</dt><dd>No live relationship context is available.</dd></div>
              <div><dt>Subscriber preferences</dt><dd>No live subscriber details are available.</dd></div>
            </dl>
          </section>
          <section className="creatorDetailCard" aria-labelledby="activity-title">
            <div className="creatorDetailTop"><span className="kicker">Twin activity</span><span>Live data only</span></div>
            <h2 id="activity-title">{awayActivity.length ? "Recent activity." : "No recent activity."}</h2>
            {awayActivity.length ? <ul>{awayActivity.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul> : (
              <p className="creatorActivityNote">Live relationship activity will appear here when it is available.</p>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}