# Running Parallel Twin on Replit

This is the imported Next.js prototype. Keep its existing structure and stack.

- Dependencies: `npm install` (Node.js 20 or newer).
- Preview: use the **Start application** workflow, which runs `npm run dev -- --hostname 0.0.0.0 --port 5000`.
- Build check: `npm run build`.
- Routes: `/`, `/sign-in`, `/account`, `/creator/apply`, `/creator/dashboard`, and `/chat/<creator-slug>`.

Clerk manages authentication. Creator/Subscriber access requires an operator-verified
`account_links` record; signing in alone grants no access to private data.
See `db/README.md` for explicit prototype seeding and account-linking steps.
The server uses the managed Clerk secrets; do not put keys into source files.
Chat generation uses OpenAI only when its server-side key is available and
falls back to local responses otherwise.