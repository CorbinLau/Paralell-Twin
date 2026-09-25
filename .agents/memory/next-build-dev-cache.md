---
name: Next build and dev cache collision
description: Why production builds and a live development workflow should not share the Next.js output directory concurrently.
---

In this project, a production Next.js build can overwrite generated files that the running development workflow is using. Do not assume a successful build leaves the live preview healthy.

A failed managed restart can also leave an older `next dev` process holding port 5000 after the workflow is marked finished. `EADDRINUSE` in that state is a stale-listener problem, not a reason to change the app's port configuration.

**Why:** Running the production build while the development server was active removed a webpack chunk from the live page bundle; subsequent routes returned 500 even though the build itself passed.

**How to apply:** Schedule the final production build before restarting the development workflow, clear only generated build output if a missing-chunk error occurs, and inspect the port owner if restart reports `EADDRINUSE`. Stop only the stale project dev process, restart once, and smoke-test the preview.