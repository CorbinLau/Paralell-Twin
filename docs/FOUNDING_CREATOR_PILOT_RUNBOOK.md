# Founding Creator Pilot Runbook

This is the operator package for **Founding Creator #1 only**, in Development.
Do not expand to 3–5 Creators until Creator #1 is validated and the pilot owner
explicitly approves expansion. This document describes future approved actions;
editing it authorizes no enrollment, account linking, publication or upload.
It is not production provisioning guidance.

**Baseline:** audited pilot commit `6de0277`. Before execution, check the intended
branch/commit and any later changes; do not assume an unreviewed revision inherits
acceptance. Implementation acceptance is not real-user rollout approval.

### Owners and decision record

Assign these roles before enrollment; Operator and Support may be the same named
person, but both responsibilities must be explicit:

| Role | Responsibility |
|---|---|
| Pilot owner | Approves candidate, target, scope, risk disposition and GO/STOP; approves any expansion. |
| Operator | Verifies environment and identities; performs approved provisioning/linking; records evidence and reconciles failures. |
| Support owner | Gives participants a contact route; coordinates pause, access stop, retention and storage recovery; reports unresolved incidents. |
| Creator #1 | Reviews Persona/Canon/Profile, chooses publication and media permissions, gives feedback and may request pause/exit. |

Keep a restricted operator ledger **outside the repo**, with step, owner, timestamp,
approved target, expected/observed result and evidence reference. Record HOLD for
missing evidence, not PASS. Do not put personal details, raw chat/media, Clerk IDs,
credentials, cookies, storage keys or private screenshots in commits or public logs.

### Candidate approval criteria

- [ ] Candidate fits a narrow, one-Creator pilot and can attend assisted setup and
  day-0/day-1/week-1 review; choose a small, named Subscriber roster.
- [ ] Candidate can independently verify their own Clerk identity; no shared login,
  fixture account or existing beta/demo record is used as their identity.
- [ ] Candidate has permission to supply their facts/material and understands the
  Twin is AI-assisted, can be wrong and does not guarantee workload reduction.
- [ ] Candidate accepts free/mock scope, publication boundaries and the agreed
  data/exit process below. Record decision, scope and approver; unresolved issues
  mean HOLD, not automatic approval.

### Creator #1 pre-onboarding information and consent

Review together and record acknowledgment in the private ledger:

- [ ] **Free/mock:** no pilot participation charge and no real payments, earnings
  or payout promise. Treat/subscription amounts and dashboard totals are mock,
  not collected revenue. This does not promise the operator's infrastructure is free.
- [ ] **Public profile:** approving publish makes approved profile fields visible
  through Discover and `/c/<slug>` to people who can access the pilot app.
  Explain the actual app visibility; a private workspace alone is not proof of
  the audience for every served route.
- [ ] **Private relationships/media:** conversations are relationship-scoped;
  media has separate publication, audience, entitlement and Twin-permission
  controls. Canon/Profile/media settings are not interchangeable. Explain what
  the Twin may use and send; do not use real sensitive material for acceptance.
- [ ] **Data handling:** identify the actual app/database, storage, auth and model
  services used, who can access pilot/support evidence, and what information goes
  to model-backed generation. State observed model behavior or accepted fallback;
  do not promise data never leaves the app or invent provider retention guarantees.
- [ ] **Retention:** agree which profiles, chat, links, media and operator evidence
  will be retained or removed, for what purpose, by whom and on what schedule.
  If provider backup retention or deletion timing is unknown, say so and resolve
  the policy before collecting real data; do not promise instant universal erasure.
- [ ] **Creator control/exit:** Creator reviews Persona and Canon, explicitly
  publishes and selects media permissions, can hide profile/delete media through
  existing controls, and has a named contact for pause/access stop.
  Unpublish alone does not revoke chat. Deletion cannot recall copies already
  received by recipients. This checklist is not a legal guarantee or legal advice.
- [ ] Confirm support contact, handling of unsafe/wrong Twin replies, planned
  feedback sessions and any unresolved concerns before proceeding.

### Stop/go gates

| Gate | GO requires | Otherwise |
|---|---|---|
| G0 — preparation | Named owners, candidate criteria and draft participant information. No account/data writes. | Resolve decisions; do not start users. |
| G1 — real enrollment | Section 7 isolated synthetic acceptance complete; approved actual Development pilot target/bindings/schema; consent, security-risk disposition, retention and access-stop/recovery process approved. | HOLD. Do not test by publishing synthetic records into shared Discover. |
| G2 — linking | Exact intended new record and independently verified signed-in Clerk identity; no conflicting role/link; operator rechecks Development target. | STOP; section 8. |
| G3 — publish/invite | Creator-approved Persona/Canon/Profile, active Persona and Treat, explicit public-profile consent; own-account checks pass. | Keep DRAFT; no Subscriber invitations. |
| G4 — real private media | Synthetic upload/stream/denial/delete evidence, actual bucket privacy, media audience/Twin settings and cleanup procedure verified. | No real private upload. |
| G5 — continue/expand | Feedback, access checks and incident review complete; Creator agrees to continue; separate owner approval for expansion. | Pause or remain at one Creator. |

On identity, authorization, target or privacy uncertainty, stop the affected flow,
pause invitations and inform Support. Never bypass a gate with fixtures, copied
records, a new ID after a conflict, or environment overrides.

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
review/edit and activate the provisioned Persona at `/creator/personas`,
and add Creator-approved facts/boundaries at `/creator/canon`.
Configure an active Treat at `/creator/treat`, review `/creator/preview`, then
explicitly publish the profile through its existing controls.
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
operator action after these checks. Review and pilot targets are separate
decisions: passing review does not authorize real enrollment in that target.
Use one fresh synthetic Creator and two independently verified synthetic
Subscribers in a private isolated review target; do not reuse shared records.
Any cross-Creator denial test needs a separately approved fresh synthetic actor,
not an existing beta/demo Creator. Reactions are not required.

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
  with Creator #1 before onboarding; no expansion before validation and approval.

### Execution and evidence ledger — follow in order after G1

Commands in sections 2–5 are operator instructions, not actions to run while
preparing this document. Use only the approved participant roster. Evidence may
be a restricted, redacted UI/HTTP check or approved narrow record verification;
absence of an error or a successful-looking screen is not sufficient.

| Step | Action / responsible person | Evidence required before next step |
|---|---|---|
| 1 — approval | Owner records candidate decision; after G1, Creator submits `/creator/apply`; Operator reviews it manually. | Acknowledgments, approved scope/target and saved `SUBMITTED` application; application is not a Creator or role link. |
| 2 — provision Creator | Operator supplies new IDs, slug and Creator-approved first Persona; runs section 2 preflight, checks exact plan/target, then confirmed write. | `PREFLIGHT_ONLY`, unchanged records, matching confirmation, then `CREATED`; exactly Creator + DRAFT profile + inactive Persona, no links/relationships/media. |
| 3 — verify/link Creator | Creator signs in using their own browser; Operator independently verifies identity and runs section 3 link command once. | Intended Clerk identity maps only to intended Creator; `/account` and Creator controls agree; any conflict stops. |
| 4 — configure | Creator reviews/saves Persona and Canon, activates Persona, saves Profile and active Treat; checks preview. | Saved approved settings survive reload; own-account access; profile still DRAFT and absent from public discovery/profile until publish. |
| 5 — publish | After G3, Creator explicitly publishes. Operator checks `/discover` and `/c/<slug>` in approved pilot target. | Only intended approved fields/media exposed; expected profile and conversation readiness; no unrelated record was changed. |
| 6 — each Subscriber | Operator provisions each approved new Subscriber using section 4, verifies their distinct Clerk sign-in and links independently. | Each `CREATED` adds one Subscriber only; each link resolves to its intended role; no fixture reassignment or automatic entitlement. |
| 7 — relationship | Linked Subscriber uses Creator profile flow; add Development mock entitlement only when Subscriber-gated content is in scope. | Intended Creator × Subscriber relationship, independent chat/history, retry without duplicate exchange; mock ACTIVE state/no charge disclosed; unrelated access denied. |
| 8 — media | After G4, Creator chooses content audience/publication, theme, Twin permission and routing readiness through `/creator/content`. | Owner/intended entitled access; unentitled/anonymous/other-Creator denial from isolated acceptance; ordinary-chat delivery survives history reload and reauthorization; no public storage URL/key exposure. |
| 9 — support/continue | Creator checks pending Human replies, library/dashboard and no-match behavior; Support reviews feedback and incidents. | Durable replies/history, known model/fallback mode, mock totals labeled, issues assigned and G5 decision recorded. No Presence changes. |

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

### Pilot exit/access-stop verification

The approved process must exist before G1. No general unlink, subscription-ended
or storage-cleanup command is invented here.

1. Support records the Creator's pause/exit request and agreed retention decision;
   Owner authorizes scope, Operator pauses new invitations and non-recovery writes.
2. Creator hides public profile and revokes/deletes selected media through existing
   controls as agreed. Operator verifies public exclusion and revoked Subscriber
   media access; hiding alone must not be recorded as chat access stopped.
3. Operator follows the separately approved account-access revocation procedure.
   With a prior participant session and a fresh sign-in attempt, verify exited
   identity cannot use protected Creator/Subscriber endpoints, conversation
   history/send or protected media. Ending entitlement alone does not revoke chat.
   If only a narrower relationship is being stopped, require that specifically
   approved scope and demonstrate its denial; do not claim a full account exit.
4. Operator verifies intended entitled access becomes denied when its entitlement
   is ended through the approved lifecycle process. Never claim full exit from
   a single successful denial; check all affected identities/sessions.
5. Record media revocation separately from physical object cleanup. On cleanup
   failure keep access revoked, record pending cleanup and retry only the exact
   approved object/item operation. Do not broaden deletion or republish.
6. Support reports verified access-stop scope, completed/pending deletion, agreed
   retained data and unresolved provider/backup limitations to the Creator.
   Close only after evidence and remaining retention responsibilities are accepted;
   an unresolved access or cleanup incident blocks expansion.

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

## 10. Creator #1 feedback — day 0, day 1, week 1

Support records short answers privately; compare against the Creator's own usual
workload, not promised ROI. Prefer counts/time estimates and redacted examples,
not copied private conversations. No analytics instrumentation is required.

| Checkpoint | Questions and evidence |
|---|---|
| Day 0 | What replies/tasks normally cost time? Which may Twin handle and which require Human replies? Can Creator explain Persona/Canon, media permissions, mock scope and pause/exit? Record baseline minutes, expected review effort and boundaries. |
| Day 1 | How many replies were usable without editing, corrected or escalated? How much time went into setup/review/support versus work avoided? Did history/continuity help a Subscriber resume, or introduce wrong/repeated facts? Assign each issue and owner. |
| Week 1 | Compare net workload with baseline, including corrections and support. Is relationship continuity useful to Creator and consenting Subscribers? Any unwanted disclosure, identity confusion, boundary violation or access issue? Creator chooses continue/pause/exit; Owner records validation outcome. |

**Creator #1 validation:** GO requires the Creator to confirm useful workload
reduction and relationship continuity; boundary/access checks pass, support/exit
is workable, and blocking incidents are closed. Record missing value as HOLD,
not validation. No automatic PASS from engagement or mock revenue. If value is not
demonstrated, revise the operating approach within approved scope or pause;
do not expand to 3–5. Expansion requires a separate recorded approval after validation.