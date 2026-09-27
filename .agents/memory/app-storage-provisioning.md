---
name: App Storage provisioning
description: Project setup required before Replit's object-storage SDK can access private files.
---

Installing `@replit/object-storage` does not create or configure an App Storage bucket. In this Repl, the SDK client could be constructed but listing failed because no bucket was configured; Replit's documentation directs the project owner to create a bucket through the App Storage tool in the Replit editor.

**Why:** A package dependency is not proof that private object storage is available. Proceeding with static files or guessed public URLs would give false protection.

**How to apply:** Before implementing protected media, confirm the project's App Storage bucket exists and is private. If no bucket can be provisioned through the available Replit controls, stop and report the blocker rather than creating a public-files fallback.