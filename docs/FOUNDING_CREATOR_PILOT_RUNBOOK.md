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

Before account linking, an operator must arrange an **existing Creator record**
and at least one **active Persona** through a separately approved process outside
this repository. The application does not create either record. The current
Persona edit API cannot create a Creator's first Persona; the profile editor
requires an active Persona before publishing. Do not substitute undocumented
database commands or the Development fixture seed.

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
configure an active Treat, and publish the profile. Publishing requires an active
Persona. Complete the profile before inviting Subscribers.

## 4. Provision and link each Subscriber separately

For every pilot Subscriber, an operator must arrange a separate **existing
Subscriber record** through the approved process; the repository does not provide
general Subscriber creation or pilot enrollment automation. Use a separate,
verified Clerk identity—not a Creator's account—and link it in Development:

```sh
npx tsx scripts/link-account.ts "$VERIFIED_SUBSCRIBER_CLERK_USER_ID" subscriber "$EXISTING_SUBSCRIBER_ID"
```

`account_links` supports one role link per Clerk account. Confirm each Subscriber
is linked to their own intended record before continuing.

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