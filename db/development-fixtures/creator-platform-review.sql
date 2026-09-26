-- Development-only sample Creators for reviewing discovery and
-- Subscriber × Creator entitlements. Uses new IDs and does not alter Emma,
-- Alex, beta-a, beta-b, or any existing account links.
BEGIN;

INSERT INTO creators (id, display_name, slug)
VALUES
  ('platform-review-creator-a', 'Mira Sample', 'sample-mira'),
  ('platform-review-creator-b', 'Owen Sample', 'sample-owen'),
  ('platform-review-creator-draft', 'Draft Sample', 'sample-draft')
ON CONFLICT DO NOTHING;

INSERT INTO creator_profiles
  (creator_id, bio, short_line, presence_line, hero_media_reference, publication_status)
VALUES
  ('platform-review-creator-a', 'A clearly labeled development-only sample Creator profile.', 'A sample profile for testing the Creator platform.', 'Here, when I can be.', NULL, 'PUBLISHED'),
  ('platform-review-creator-b', 'A second clearly labeled development-only sample Creator profile.', 'A separate sample profile for testing account-by-Creator access.', 'Here, when I can be.', NULL, 'PUBLISHED'),
  ('platform-review-creator-draft', 'A development-only draft profile.', 'This draft should not appear in Discover.', 'Here, when I can be.', NULL, 'DRAFT')
ON CONFLICT (creator_id) DO NOTHING;

INSERT INTO creator_personas
  (id, creator_id, key, name, tagline, description, warmth, playfulness,
   flirtation, directness, humour, emoji_level, active)
VALUES
  ('platform-review-mira-real-me', 'platform-review-creator-a', 'real_me',
   'Mira Sample', 'A sample profile for testing the Creator platform.',
   'Default persona for the clearly labeled development-only Mira Sample Creator.',
   50, 50, 0, 50, 50, 'low', true)
ON CONFLICT (creator_id, key) DO UPDATE SET active = true, updated_at = now();

INSERT INTO creator_treats
  (creator_id, monthly_price_cents, currency, invitation_copy, cta_copy, active)
VALUES
  ('platform-review-creator-a', 1499, 'USD', 'Development sample: keep the conversation going and see a more private side.', 'Join Mira’s relationship', true),
  ('platform-review-creator-b', 999, 'USD', 'Development sample: stay close to the conversation.', 'Join Owen’s relationship', true)
ON CONFLICT (creator_id) DO NOTHING;

INSERT INTO creator_content_items
  (id, creator_id, media_type, media_reference, caption, teaser, visibility, publication_state, sort_order)
VALUES
  ('e0100000-0000-4000-8000-000000000001', 'platform-review-creator-a', 'PHOTO', '/demo-media/review-public-sample.svg', 'Development sample artwork — public', 'A sample public media card.', 'PUBLIC', 'PUBLISHED', 10),
  ('e0100000-0000-4000-8000-000000000002', 'platform-review-creator-a', 'PHOTO', '/demo-media/review-subscriber-sample.svg', 'Development sample artwork — subscriber', 'A sample private-access media card. No real photo is included.', 'SUBSCRIBER', 'PUBLISHED', 20),
  ('e0100000-0000-4000-8000-000000000003', 'platform-review-creator-b', 'PHOTO', '/demo-media/review-public-sample.svg', 'Development sample artwork — public', 'A separate sample public media card.', 'PUBLIC', 'PUBLISHED', 10),
  ('e0100000-0000-4000-8000-000000000004', 'platform-review-creator-b', 'PHOTO', '/demo-media/review-subscriber-sample.svg', 'Development sample artwork — subscriber', 'A sample private-access media card for Creator B.', 'SUBSCRIBER', 'PUBLISHED', 20),
  ('e0100000-0000-4000-8000-000000000005', 'platform-review-creator-draft', 'PHOTO', '/demo-media/review-public-sample.svg', 'Draft sample artwork', 'This must not be publicly discoverable.', 'PUBLIC', 'PUBLISHED', 10)
ON CONFLICT (id) DO NOTHING;

COMMIT;