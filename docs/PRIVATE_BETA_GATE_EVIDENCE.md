# Private beta gate: manual verification evidence

## 2026-09-24 — Development Clerk and unlinked chat

Source: project owner's manual browser test, reported in the project conversation.
This is reported evidence, not an agent-run HTTP test.

- The owner created and signed in with a brand-new test email through the
  **Development** Clerk email-code flow. The new account was not linked to a
  Creator or Subscriber. **Finding:** public email registration is currently
  possible in Development; the Clerk registration gate is **VERIFIED OPEN** for
  that method and environment.
- While signed in as that unlinked user, the owner selected **View prototype
  chat**. The chat shell rendered, but persisted conversation data did not load,
  the composer was disabled, and the UI displayed:
  “Conversation could not be loaded. Please try again.”
- No Emma/Alex persisted conversation was exposed in that observed path. This
  supports the unlinked-account authorization gate for this one browser flow.
  It does **not** establish that every protected Creator/Subscriber route has
  been tested with a real signed-in unlinked account.

The overall **Private Beta Security Gate remains NOT CLOSED**. This observation
does not verify social provider settings, other environments, linked Creator or
Subscriber isolation, or authenticated concurrent-generation behavior.