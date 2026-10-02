---
name: Replit deployment signals
description: Avoid mistaking the agent workspace runtime environment label for a published deployment.
---

Do not use `REPLIT_ENVIRONMENT === "production"` alone to identify a published app.

**Why:** It was set that way in a Development agent workspace, causing an isolated test's deployment guard to reject safe execution. Official documentation identifies `REPLIT_DEPLOYMENT` as the published-app signal and `REPLIT_DEV_DOMAIN` as Development-only.

**How to apply:** For Development-only test guards, reject published runtime signals and require the Development domain. Do not print connection strings or weaken temporary-table isolation to work around an environment label.