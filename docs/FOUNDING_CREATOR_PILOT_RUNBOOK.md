# Founding Creator Pilot Runbook

This is a controlled, manual checklist for a 3–5 Creator Development pilot. It
documents repository-supported steps and names prerequisites that require an
operator process outside this repository. It is not production provisioning
guidance.

## 1. Collect and review applications

1. Ask each applicant to submit `/creator/apply` while signed in.
2. The application route stores the submission with status `SUBMITTED`.
3. Review the saved application manually and record the decision through the
   pilot's approved operator process. There is no in-app review or approval
   workflow, and an application does not create a Creator account or claim an
   identity.

## 2. Provision the Creator and first Persona

Use `scripts/provision-pilot.ts` for **new records only**, after recording the
application decision. It creates a Creator, empty **DRAFT** profile and one
**inactive** Persona atomically. It does not approve/update the application,
link Clerk identities, publish, or create relationships, subscriptions, content
or media. The Creator must review and activate the Persona before publishing.
Do not substitute fixture seeds, copied Personas, or undocumented database commands.

### Environment and private plan

Run only from the intended Replit Development workspace with its existing
Development database binding. The command requires a `.replit.dev` workspace
domain, rejects deployment signals and rejects any set `NODE_ENV` other than
`development`. An unset `NODE_ENV` is allowed only with the workspace domain
and no deployment signals. Do not override environment flags to bypass a refusal.
These signals do not establish that an operator selected the right database:
independently verify the Development binding before even preflight. Never print
or paste database credentials.

Generate fresh UUID v4 IDs (this command generates identifiers only):

```sh
node -e 'const {randomUUID}=require("node:crypto"); for(const role of ["creator","persona","subscriber"]) console.log(role+": pilot-"+role+"-"+randomUUID())'
```

Create a private plan file outside the repo, e.g.
`/tmp/pilot-creator-plan.json`, with permissions `0600`. Replace both example
`<new-UUID-v4>` placeholders with different newly generated values; choose a new
slug. Every field below is required, and extra fields are refused. Persona
content and settings must be supplied for this Creator, not copied from fixtures
or another Creator. This is a shape example, not a plan to run unchanged:

```json
{
  "kind": "creator",
  "id": "pilot-creator-<new-UUID-v4>",
  "slug": "<new-lowercase-slug>",
  "displayName": "<Creator-approved-display-name>",
  "persona": {
    "id": "pilot-persona-<new-UUID-v4>",
    "key": "real_me",
    "name": "<Creator-approved-Persona-name>",
    "tagline": "",
    "description": "<Creator-approved-description>",
    "warmth": 50,
    "playfulness": 0,
    "flirtation": 0,
    "directness": 50,
    "humour": 0,
    "emojiLevel": "low"
  }
}
```

`key` accepts `real_me`, `midnight_me`, or `parallel_me`; each numeric setting is
an integer from 0 to 100; `emojiLevel` is `low`, `medium`, or `high`. There is no
`active`, publication, auth-ID, content, or payment field. Initial Persona is
always inactive and profile always draft.

### Preflight, confirm, write, record

```sh
npx tsx scripts/provision-pilot.ts --file /tmp/pilot-creator-plan.json
# Expect PREFLIGHT_ONLY, id, kind and confirmation. No rows were inserted.
# Inspect the exact private plan and target before approving the write.
npx tsx scripts/provision-pilot.ts --file /tmp/pilot-creator-plan.json --write --confirm '<confirmation-from-preflight>'
# Expect CREATED with the exact intended id and kind.
```

Preflight uses a read-only transaction. Confirmation is bound to the normalized
plan, workspace domain and database/schema target. The write repeats conflict
checks in a serializable transaction; unique constraints handle concurrent races.
An existing ID, slug, Persona ID or matching account link is refused, never
updated or adopted. A changed plan or target needs a fresh preflight.

Record the decision, operator, intended IDs, preflight and final outcome in the
approved private operator ledger, not the repo. A successful rerun refuses
existing records; do not generate new IDs to bypass that refusal. No silent
idempotent adoption is supported.

`COMMIT_OUTCOME_UNKNOWN_STOP` means the connection may have failed after commit:
**STOP**, reconcile these exact IDs through the approved Development operator
process, and do not retry blindly or delete possibly committed records.
`ROLLBACK_UNCONFIRMED_STOP` also requires reconciliation. Other transaction
failures roll back; raw SQL errors and input text are not printed. Remove the
temporary plan safely after recording the necessary approved onboarding details.

## 3. Verify and link the Creator identity

Use a distinct Clerk account for each Creator. Verify the account owner and the
Clerk user ID independently before linking. Run the command only in the intended
Development environment:

```sh
npx tsx scripts/link-account.ts "$VERIFIED_CREATOR_CLERK_USER_ID" creator "$EXISTING_CREATOR_ID"
```

The script links a verified Clerk user ID to one **existing** Creator record. It
does not create a Creator, verify ownership for the operator, or replace an
existing account role/link; a conflicting link fails without changing it.

The linked Creator should complete and save their profile at `/creator/profile`,
review/edit and activate the provisioned Persona through the existing Persona
controls, and add Creator-approved facts/boundaries through the existing canon
controls. Configure an active Treat, then explicitly publish the profile.
Publishing requires an active Persona. Verify `/discover` and `/c/<new-slug>`
before inviting Subscribers. Do not assume provisioning activated or published anything.

## 4. Provision and link each Subscriber separately

For every pilot Subscriber, generate a separate new `pilot-subscriber-<UUID-v4>`
and create a private `/tmp/pilot-subscriber-plan.json`:

```json
{
  "kind": "subscriber",
  "id": "pilot-subscriber-<new-UUID-v4>",
  "displayName": "<Subscriber-approved-display-name>"
}
```

Run the same preflight/confirmation sequence (Subscriber write inserts just one
Subscriber record):

```sh
npx tsx scripts/provision-pilot.ts --file /tmp/pilot-subscriber-plan.json
npx tsx scripts/provision-pilot.ts --file /tmp/pilot-subscriber-plan.json --write --confirm '<confirmation-from-this-preflight>'
```

Use a separate, independently verified Clerk identity—not a Creator's account—
and link the newly provisioned record in Development:

```sh
npx tsx scripts/link-account.ts "$VERIFIED_SUBSCRIBER_CLERK_USER_ID" subscriber "$EXISTING_SUBSCRIBER_ID"
```

`account_links` supports one role link per Clerk account. Confirm each Subscriber
is linked to their own intended record before continuing. Linking remains the
existing separate command: it does not verify ownership or enforce Development
for you. Perform the environment/identity checks above before running it.
Never use `/account`'s Subscriber B reassignment tool for general pilot enrollment.
Unlinked Development preview actions can create synthetic entitlement/relationship
state, but normal chat/history still require a verified account link.

## 5. Create the relationship and Development entitlement

With the Creator profile published and Treat active, sign in as the linked
Subscriber and use that Creator's public profile to start the relationship.
The supported `/api/creator-platform/subscribe` path creates the relationship
when needed and records an `ACTIVE` mock subscription in **Development only**.
The endpoint fails closed outside Development.

This is a mock entitlement, not a payment, billing, or production subscription
process. It does not charge money. Do not use it to represent a paid production
Subscriber; no production payment/subscription provisioning flow is provided by
this repository.

Relationship-only creation is also supported by the existing
`/api/creator-platform/relationship` endpoint for linked Subscribers and
published, conversation-ready Creators; chat does not require a mock payment.
Use the existing public-profile flow. Add mock entitlement only when testing
Subscriber-gated content, and never describe dashboard/mock subscription amounts
as collected revenue. Do not take real payments in this pilot.

## 6. Maintain pilot isolation and verify media prerequisites

- Keep each Creator, Subscriber, Clerk identity, and relationship distinct. Do
  not share accounts or treat an application as account ownership.
- Confirm each Creator can manage only their own Creator profile and content,
  and each Subscriber is testing the intended Creator relationship.
- `scripts/seed-isolation-fixtures.ts` is test-only and must never be used for
  real onboarding.
- Never copy Development Clerk user IDs or account links into Production.
- Protected-media upload and access-checked stream code paths exist, but code and
  configuration do not prove that the Development App Storage bucket exists, is
  private, or is reachable. Verify the actual Development bucket before using
  real private media.

## 7. Manual acceptance before the first real Creator

The coding batch validates only session-local synthetic records; it does not
create a persistent Development cohort. Real enrollment is a separate approved
operator action after these checks.

- [ ] Confirm intended Development database, Clerk identities and private storage;
  required runtime schema exists. Missing schema is a STOP, not permission to
  run a migration during enrollment.
- [ ] In an approved private review environment, first use one synthetic Creator
  and two distinct verified synthetic Subscriber accounts, not shared beta/demo
  records. Generate non-sensitive test media; do not copy real material.
- [ ] Preflight leaves records unchanged; Creator write produces draft profile and
  inactive Persona; Subscriber writes produce no links/relationships/entitlements.
- [ ] Duplicate/rerun, wrong confirmation and existing-slug attempts refuse.
- [ ] Verify linked Creator can edit only their Persona/canon/profile/library;
  profile remains absent from public Discover/Profile until explicit publish.
- [ ] Activate reviewed Persona, configure Treat, publish, open Discover/Profile.
- [ ] Separately link both Subscribers; create the intended relationship; send
  chat, refresh history and retry a request without duplicating the exchange.
  Confirm unrelated accounts cannot read that conversation or Creator controls.
- [ ] Verify expected model-backed behavior, or explicitly accept local fallback
  for this free trial. A response alone is not proof of an OpenAI call.
- [ ] Exercise Creator pending-reply inbox/send without changing Presence.
- [ ] Before any real private upload, verify bucket privacy and actual authenticated
  upload/stream/delete, using a generated photo. Verify owner access, intended
  entitled Subscriber access, unentitled/other-Creator denial and post-delete denial.
  Use an approved entitlement lifecycle review to verify ended entitlement denial;
  this enrollment command never changes subscriptions.
- [ ] Configure photo theme, published state, Twin permission and routing readiness;
  verify ordinary chat media delivery survives history reload and remains reauthorized.
  Do not depend on the separate Find-a-moment path.
- [ ] Open library/dashboard and exercise a no-match request/demand summary; do not
  treat mock totals as real income. Record evidence, limitations and support owner.
- [ ] Review free/mock notice, public-profile consent, data handling and exit plan
  with each real Creator before onboarding; start with one before expanding to 3–5.

## 8. Support, access stop and recovery

- **Wrong target/conflict before write:** STOP. Check the application decision,
  plan, environment and independently verified identities. Do not overwrite,
  reassign, adopt an existing record or generate another cohort to bypass a conflict.
- **Wrong provisioning/linking discovered after write:** record exact intended and
  observed IDs privately, pause invitations, and use the approved Development
  recovery process. Neither provisioner nor existing link command provides
  arbitrary unlink/delete/repair. Do not use the fixed Subscriber B fixture tool.
  Do not send credentials or raw user data through logs/support screenshots.
- **Pilot exit/access stop:** record the request and retention decision; hide public
  profile and revoke/delete relevant media through existing Creator controls as
  appropriate. Hiding a profile does **not** revoke existing chat access. An
  authorized operator must use the separately approved verified account-access
  revocation process and confirm private endpoints deny the exited identity.
  This repo does not supply a general real-user unlink command; obtain that
  approved process before real onboarding, and do not improvise broad SQL deletes.
- **Media deletion retry:** deletion first revokes routing/view access. If object
  deletion fails, keep the item revoked and retry through the existing deletion
  control/API; do not republish to fix storage. Verify stream denial while cleanup
  is pending and eventual removal through the approved storage review.
- **Upload failure/orphan cleanup:** failed upload transaction attempts object
  cleanup, but cleanup can fail; there is no durable orphan reconciler. Stop
  further real private uploads until the operator checks the exact failed upload
  using the approved private storage procedure. Never delete by bucket-wide/prefix
  guesses or expose storage keys to Subscribers.
- **Recovery boundary:** a code checkpoint does not restore database rows, access
  links or media objects. Agree the private retention/recovery procedure before
  collecting real data. No automatic real-user data cleanup, account transfer,
  production recovery or payment/refund flow is introduced by this batch.

## 9. Safe validation commands

```sh
# Unit/contract tests: no database needed.
env -u DATABASE_URL npx tsx --test tests/pilot-provisioning.test.ts
# Explicit opt-in: independent pool, only session-local temporary tables.
PILOT_ISOLATED_DB_TEST=1 npx tsx --test tests/pilot-provisioning-db.test.ts
npx tsc --noEmit
# Keep legacy database suites away from shared records.
env -u DATABASE_URL -u PGHOST -u PGPORT -u PGUSER -u PGPASSWORD -u PGDATABASE npm test
```

The isolated test builds a new synthetic 1-Creator/2-Subscriber cohort in temporary
tables, verifies relation resolution and a finite SQL allowlist, drops the tables
and discards its connection. It neither seeds a persistent cohort nor proves
authenticated UI/HTTP/storage readiness. Do not weaken its environment guard to run.