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

## Prototype limits

- Applications are stored but still require human identity verification and the
  existing operator-controlled account link.
- There is no file upload, protected media storage, video playback/transcoding,
  or production-grade media authorization. The API omits locked media references,
  but a public static/third-party URL is not protected delivery.
- Mock subscriptions and Gifts only write development commercial events; they
  do not charge money, create payouts, or modify relationship sentiment.
- `APP_ELIGIBLE` remains closed until the platform has an app eligibility model.