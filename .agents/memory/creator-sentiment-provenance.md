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