---
name: Next build and dev cache collision
description: Why production builds and a live development workflow should not share the Next.js output directory concurrently.
---

In this project, a production Next.js build can overwrite generated files that the running development workflow is using. Do not assume a successful build leaves the live preview healthy.

**Why:** Running the production build while the development server was active removed a webpack chunk from the live page bundle; subsequent routes returned 500 even though the build itself passed.

**How to apply:** Schedule the final production build before restarting the development workflow, clear only generated build output if a missing-chunk error occurs, then restart and smoke-test the preview.