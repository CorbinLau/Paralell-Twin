# Parallel Twin MVP Architecture v0.1

## Current build
Front-end prototype only.

## Planned stack
- Next.js / TypeScript
- Supabase: Auth, Postgres, Storage
- Stripe: subscriber billing; later Connect for creator payouts after processor approval
- LLM API: Twin conversation generation
- Voice provider: creator-authorised Twin voice

## Core domain model (planned)
- users
- creators
- creator_consents
- creator_canon
- personas
- subscribers
- relationships
- conversations
- messages
- relationship_memory
- handoff_state
- pending_human_replies
- subscriptions
- creator_ledger

## Hard product rules
1. Creator canon = truth layer.
2. Persona = expression layer, not an alternate fact layer.
3. Sensitive / reality commitments can defer to the human.
4. Mystery handoff may soften presentation, but consent is never hidden.
5. Voice authorisation does not expand semantic permission.
6. Human and Twin share one relationship state.
