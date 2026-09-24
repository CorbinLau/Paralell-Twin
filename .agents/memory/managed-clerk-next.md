---
name: Managed Clerk in Next.js
description: Integration quirks when using Replit-managed Clerk with the Next.js App Router.
---

Replit-managed Clerk provisioning supplies a server-readable publishable key but not
the public-prefixed key name automatically expected by the Next.js Clerk SDK.
Pass the existing managed publishable key explicitly to the Next middleware and
root provider; do not copy secret values into files or expose the secret key.

**Why:** A valid provisioned tenant and a successful production build can still
yield a completely broken development preview with `Missing publishableKey`.
Passing `secretKey` explicitly in middleware instead caused an encryption-key
requirement; the SDK already reads its normal server-side secret implicitly.
New Clerk Core 3 also removes the old `SignedIn`/`SignedOut` components.

**How to apply:** When changing this authentication integration, confirm the
managed secret *exists* without reading its value, use `Show` for auth-aware UI,
and smoke-test both public pages and unauthenticated protected endpoints after
restarting the app. A build alone does not exercise the middleware key path.