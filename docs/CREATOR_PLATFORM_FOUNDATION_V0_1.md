# Creator Platform Foundation v0.1

This is the generalized Creator path alongside the frozen Mia reference.

## Development review

The Development database includes three clearly labeled synthetic profiles:

- `/c/sample-mira` — published; public and subscriber-only sample artwork; $14.99 mock Treat
- `/c/sample-owen` — published; a second, independent Creator and $9.99 mock Treat
- `/c/sample-draft` — draft; must return not found to subscribers and stay out of `/discover`

`/discover` lists only published profiles. Development sample artwork is abstract
SVG, not Creator media. It exists only to exercise the access path and is not a
production asset or a claim about a real Creator.

Manual Subscriber review from a tablet:

1. Open `/discover` and confirm Mira and Owen appear, but Draft Sample does not.
2. Open Mira. Confirm the public sample is visible and the subscriber-only tile
   shows teaser copy without returning its media reference.
3. Sign in through `/sign-in` if testing mock subscription. In Development, an
   authenticated account without a Subscriber link gets its own synthetic,
   development-only Subscriber identity.
4. Select Mira's monthly Treat. The page refreshes and reveals the subscriber
   reference; a matching subscription to Owen should not appear.
5. Open Owen and confirm the sample remains locked. The mock subscription does
   not process a payment.
6. Send a mock Gift from an entitled profile and open the Creator-only commercial
   summary when signed in with an already verified Creator account.
7. Visit `/c/sample-draft` directly and confirm it is not discoverable.

Creator profile/content/Treat editors require an account already linked by the
operator to a Creator record. To apply, sign in and open `/creator/apply`.
After identity verification and linking, the Creator can use:

- `/creator/platform` — private dashboard and commercial summary
- `/creator/profile` — identity, slug, presence, preview and publication status
- `/creator/content` — photo/video metadata and visibility
- `/creator/treat` — monthly price and invitation copy
- `/creator/preview` — private subscriber-facing preview
- `/creator/twin/calibrate` — existing Creator calibration

The platform intentionally does not self-claim existing Creator records. Review
accounts should be linked before the tablet walkthrough; no terminal commands
are needed during the walkthrough itself.

## Creator Platform UX refinement v0.1

- `/creator/mia` and `/c/[slug]` use the same subscriber-facing relationship
  profile renderer. Mia's reference subscription and Gift state remains local to
  that demo; Creator Platform records stay on the API-backed path.
- A relationship can exist without an active entitlement. Starting or continuing
  a conversation does not unlock `SUBSCRIBER` media. The public profile uses the
  server's entitlement result, and the API omits references to locked content.
- `/creator/preview` can simulate a free visitor, a started relationship, or an
  entitled Subscriber. These are view-only states: they do not create or update
  relationship, subscription, or Gift records.
- Creator media and profile editing use the existing supported fields and
  visibility rules. Example copy is static product-authored starting text, not
  content inferred from a Creator's identity or private data.
- `APP_ELIGIBLE` stays unavailable. Human-only and relationship-specific content
  remain excluded from general subscriber delivery unless the existing domain
  authorization permits that exact relationship.
- Protected-media upload and access-checked streaming code paths are implemented:
  uploads use the private-storage client, and `/api/media` rechecks current access
  before streaming. This does not prove the configured Development bucket exists,
  is private, or is reachable. Verify actual Development upload, download, and
  deletion behavior and bucket privacy before using real private media. Status
  flags and repository configuration are not proof of storage readiness.

Manual UX review:

1. Open `/creator/mia` in Free mode. Confirm public moments show, private demo
   moments are teased, and opening a locked item shows the $14.99 AUD monthly
   Treat and renewal disclosure.
2. Use Mia's local controls to switch to Subscribed. Confirm the relationship
   home, private demo moments, and low-key Gift options appear; Gifts do not
   change relationship status. Reset the local demo afterward if desired.
3. Open `/discover`. Confirm each published Creator card opens that Creator's
   profile. Open Mira and Owen to confirm their names, profile copy, media, and
   Treat prices come from their own records.
4. On a Creator account, open `/creator/preview`. Switch among Free visitor,
   Relationship started, and Subscriber. Confirm the middle state does not
   unlock subscriber-only content and that none of the controls create records.
5. Visit `/creator/profile`, `/creator/content`, and `/creator/treat` to check
   sample artwork selection, human-readable visibility choices, static copy
   suggestions, and the invitation preview.

## Prototype limits

- Applications are saved as `SUBMITTED`, but review/provisioning is not automated;
  they still require human identity verification and the existing operator-controlled
  account link.
- Protected-media upload and authorized streaming have repository code paths, but
  actual Development App Storage connectivity and privacy still require environment
  verification. No video playback/transcoding is provided, and a public
  static/third-party URL is not protected delivery.
- Mock subscriptions and Gifts only write development commercial events; they
  do not charge money, create payouts, or modify relationship sentiment.
- `APP_ELIGIBLE` remains closed until the platform has an app eligibility model.