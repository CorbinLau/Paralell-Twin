"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

type PendingReply = { message: string; createdAt: string };

export default function CreatorDashboardPage() {
  const [pending, setPending] = useState<PendingReply[] | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [openReply, setOpenReply] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const refreshPending = useCallback(async () => {
    setPendingError(null);
    try {
      const response = await fetch("/api/creator/pending-replies", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(response.status === 404
          ? "Live pending replies are available in the development prototype only."
          : "Could not load pending replies. Please try again.");
      }
      const data = await response.json() as { replies?: PendingReply[] };
      if (!Array.isArray(data.replies) || !data.replies.every(
        (item) => typeof item.message === "string" && typeof item.createdAt === "string",
      )) throw new Error("Could not load pending replies. Please try again.");
      setPending(data.replies);
    } catch (error) {
      setPendingError(error instanceof Error ? error.message : "Could not load pending replies. Please try again.");
    }
  }, []);

  useEffect(() => { void refreshPending(); }, [refreshPending]);

  function toggleReply(key: string) {
    setDraft("");
    setOpenReply((current) => current === key ? null : key);
  }

  return (
    <>
      <Nav />
      <main className="container creatorHome">
        <div className="creatorHomeTop">
          <div>
            <div className="kicker">Emma’s space · creator view</div>
            <h1>While you were away.</h1>
            <p>A quiet place to catch up on what matters, and pick up where you’re needed.</p>
          </div>
          <span className="creatorHomeBadge">Emma’s space · prototype</span>
        </div>

        <nav className="creatorHomeNav" aria-label="Creator pages">
          <Link href="/creator/dashboard" aria-current="page">Dashboard</Link>
          <Link href="/chat/emma">Emma’s space <span>↗</span></Link>
          <Link href="/creator/brain">Relationship Brain <small>internal prototype</small></Link>
        </nav>

        <section className="creatorSummary" aria-label="At a glance">
          <div className="creatorSummaryCard">
            <span>Conversations continued</span>
            <strong>Alex’s story</strong>
            <p>One seeded conversation to explore. Not a live count.</p>
          </div>
          <div className="creatorSummaryCard creatorSummaryPriority">
            <span>Pending for you</span>
            <strong>{pendingError ? "Unavailable" : pending === null ? "Checking…" : pending.length}</strong>
            <p>{pendingError ? "Live queue could not be shown." : "Questions waiting for you in this session."}</p>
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
          {pendingError && <p className="creatorEmpty" role="alert">{pendingError}</p>}
          {!pendingError && pending === null && <p className="creatorEmpty" role="status">Checking for questions waiting for you…</p>}
          {!pendingError && pending?.length === 0 && (
            <p className="creatorEmpty">Nothing needs your answer right now. New questions will appear here while this prototype is running.</p>
          )}
          {!pendingError && pending && pending.length > 0 && (
            <div className="creatorPendingList">
              {[...pending].reverse().map((item, index) => {
                const key = `${item.createdAt}-${index}`;
                const isOpen = openReply === key;
                return (
                  <article className="creatorPendingItem" key={key}>
                    <div className="creatorPendingMeta">
                      <span className="creatorPendingAvatar" aria-hidden="true">?</span>
                      <div><strong>Subscriber</strong><small>Name not recorded in this prototype</small></div>
                      <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
                    </div>
                    <blockquote>“{item.message}”</blockquote>
                    <p><strong>Needs your answer.</strong> The Twin kept the conversation open without answering this for you.</p>
                    <button
                      type="button"
                      className="creatorReplyButton"
                      aria-expanded={isOpen}
                      aria-controls={`reply-draft-${index}`}
                      onClick={() => toggleReply(key)}
                    >
                      {isOpen ? "Close draft" : "Reply as Emma"} <span aria-hidden="true">↗</span>
                    </button>
                    {isOpen && (
                      <div className="creatorReplyDraft" id={`reply-draft-${index}`}>
                        <label htmlFor={`reply-text-${index}`}>Your reply to this question</label>
                        <textarea
                          id={`reply-text-${index}`}
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          placeholder="Write what you’d like to say…"
                        />
                        <p>Draft only. Nothing here is saved or sent to the subscriber.</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="creatorLower">
          <section className="creatorDetailCard" aria-labelledby="relationship-title">
            <div className="creatorDetailTop"><span className="kicker">Sample relationship</span><span>Seeded example</span></div>
            <h2 id="relationship-title">Alex, lately.</h2>
            <p className="creatorDetailLead">Familiar. A warm, easy conversation that picked up after his job interview went well.</p>
            <dl className="creatorFacts">
              <div><dt>Where things are</dt><dd>Getting to know each other, with space for Emma to step in personally.</dd></div>
              <div><dt>Recent context</dt><dd>Alex’s job interview went well.</dd></div>
              <div><dt>Things he enjoys</dt><dd>Travel · photography · music</dd></div>
            </dl>
            <Link className="creatorTextLink" href="/chat/emma">Preview Emma’s space <span aria-hidden="true">↗</span></Link>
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