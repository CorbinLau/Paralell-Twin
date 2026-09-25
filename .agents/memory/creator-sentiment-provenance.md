---
name: Creator sentiment provenance
description: Preserve the distinction between relationship familiarity and human-authored evidence for emotional authority.
---

Relationship sentiment statuses should be derived from clear, human-authored Creator evidence linked to the relationship. Keep dimensions independent; stage, Subscriber activity, and Twin-generated replies never create or strengthen sentiment authority. Classify offline intent semantically: gate actual intent questions, invitations, and plans, but allow imagined scenarios, general preferences, and playful hypotheticals to remain conversational.

**Why:** Existing Creator replies are already stored transactionally as human-confirmed relationship memories. Deriving authority from those records avoids duplicate state and a schema change while keeping the evidence source auditable. Blocking by travel or meeting keywords alone incorrectly treats harmless fantasy as a real-world commitment.

**How to apply:** When adding a sentiment dimension, require explicit Creator-authored evidence for that dimension, preserve its source, and make unsupported generated claims pass through the post-generation gate. Keep pre-generation classification, post-generation claim checks, and A/B authority outcomes aligned. If future product needs require editable/revocable sentiment snapshots, establish a supported schema workflow first.

Interaction-tendency fingerprints are expression evidence, not authority. They may guide optional generation choices; on YELLOW/RED turns, final realization may only reshape already-safe wording or omit a clearly optional follow-up. It must not add claims or change gate or pending-human outcomes. Explicit Creator preferences outrank inferred tendencies.

**Why:** Applying identity-specific style after authority checks can otherwise change the semantic meaning or make paired A/B authority metadata diverge.

**How to apply:** Gate the reply first, then limit bounded-turn realization to meaning-preserving structure and removable optional prompts. Test normalized wording and exact classification/pending equivalence across paired fingerprints.

Conversation history may guide a response move, but it never establishes Creator authority. Classify real-world invitations from the current request consistently in isolated and sequential turns; repeated pressure can create a human handoff while the unsupported sentiment remains unknown.

**Why:** Earlier Subscriber messages and Twin replies are context, not human Creator evidence. Letting them change authority can turn a non-authoritative travel update into permission or a prior deflection into an affirmative feeling.

**How to apply:** Keep `evaluateMessage` and its authority evidence inputs consistent across modes. Use history only for safe surface escalation, and assert that sentiment values and authority outcomes remain unchanged in paired tests.

Calibration/onboarding samples can shape expression, but they must not count as real-world Creator behavior when measuring evidence sufficiency or identity confidence. Synthetic fixtures are also not real-world evidence.

**Why:** Simulated responses and test fixtures do not establish behavior across actual conversations; counting them as established evidence would overstate confidence.

**How to apply:** Track calibration, synthetic, and real-world Creator-authored evidence separately in confidence and summaries. Keep calibration expression-only and preserve real-world evidence thresholds.

History-aware loop prevention must inspect both the raw generated reply and the final post-gate reply. A safety rewrite can replace an unsupported claim with generic boilerplate and accidentally restart the same deflection loop.

**Why:** Preventing repetition before the authority gate is insufficient when the gate itself rewrites an unsafe draft to an older generic fallback.

**How to apply:** For stateful dialogue paths, run duplicate/reflex checks after the final claim gate too, and repair only the surface while retaining the gate's authority and pending-human result.