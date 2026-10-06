---
name: JUME Voice operator identity
description: Identity boundary for the Development-only JUME Voice review harness.
---

The human operator must be a dedicated real Clerk user in this Replit project's current Development identity store. Never reuse a historical Creator or a user from another Clerk instance. Synthetic `voice_creator` and `voice_subscriber` targets remain separate.

**Why:** Direct human verification established that Preview's managed Development store and a separately viewed Clerk Dashboard record are different instances; a shared email does not establish account identity.

**How to apply:** Before changing the harness pin, verify a new operator's Clerk user ID belongs to this Repl's Development store; hash that ID and update only the operator fingerprint.
