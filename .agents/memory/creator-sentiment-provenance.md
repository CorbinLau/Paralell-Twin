---
name: Creator sentiment provenance
description: Preserve the distinction between relationship familiarity and human-authored evidence for emotional authority.
---

Relationship sentiment statuses should be derived from clear, human-authored Creator evidence linked to the relationship. Keep dimensions independent; stage, Subscriber activity, and Twin-generated replies never create or strengthen sentiment authority.

**Why:** Existing Creator replies are already stored transactionally as human-confirmed relationship memories. Deriving authority from those records avoids duplicate state and a schema change while keeping the evidence source auditable.

**How to apply:** When adding a sentiment dimension, require explicit Creator-authored evidence for that dimension, preserve its source, and make unsupported generated claims pass through the post-generation gate. If future product needs require editable/revocable sentiment snapshots, establish a supported schema workflow first.