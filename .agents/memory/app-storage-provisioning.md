---
name: App Storage provisioning
description: Project setup required before Replit's object-storage SDK can access private files.
---

Installing `@replit/object-storage` does not create or configure an App Storage bucket. Confirm that a private bucket is provisioned before relying on it. When Replit has configured a default bucket, the SDK's default client resolves that bucket; do not substitute the App Storage display name for a bucket ID.

**Why:** A package dependency is not proof that private object storage is available. Proceeding with static files or guessed public URLs would give false protection.

**How to apply:** Before implementing protected media, confirm the project's App Storage bucket exists, is private, and is reachable through the SDK. Use the configured default client or a verified bucket ID; if storage is unavailable, report the blocker rather than creating a public-files fallback.