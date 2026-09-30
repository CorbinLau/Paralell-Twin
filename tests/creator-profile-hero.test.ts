import assert from "node:assert/strict";
import test from "node:test";
import {
  isPublicProtectedMediaHero,
  projectPublicHeroMediaReference,
  type ProtectedMediaHeroAccessRecord,
} from "../lib/protectedMedia";

const creatorId = "creator-a";
const mediaId = "11111111-1111-4111-8111-111111111111";
const reference = `/api/media/${mediaId}`;

function accessRecord(
  overrides: Partial<ProtectedMediaHeroAccessRecord> = {},
): ProtectedMediaHeroAccessRecord {
  return {
    id: mediaId,
    creatorId,
    visibility: "PUBLIC",
    publicationState: "PUBLISHED",
    deletionRequestedAt: null,
    creatorPublicationStatus: "PUBLISHED",
    specificRelationshipId: null,
    ...overrides,
  };
}

test("public hero projection preserves legacy references and allows owned public media", () => {
  assert.equal(
    projectPublicHeroMediaReference("/demo-media/creator.svg", creatorId, null),
    "/demo-media/creator.svg",
  );
  assert.equal(
    isPublicProtectedMediaHero(reference, creatorId, accessRecord()),
    true,
  );
  assert.equal(
    projectPublicHeroMediaReference(reference, creatorId, accessRecord()),
    reference,
  );
});

test("public hero projection hides protected media unless it is currently public", () => {
  const privateOrUnavailable = [
    accessRecord({ visibility: "SUBSCRIBER" }),
    accessRecord({ visibility: "SPECIFIC_RELATIONSHIP", specificRelationshipId: "relationship-a" }),
    accessRecord({ visibility: "CREATOR_ONLY" }),
    accessRecord({ visibility: "APP_ELIGIBLE" }),
    accessRecord({ publicationState: "DRAFT" }),
    accessRecord({ deletionRequestedAt: new Date() }),
    accessRecord({ creatorPublicationStatus: "DRAFT" }),
    accessRecord({ creatorId: "creator-b" }),
    accessRecord({ id: "22222222-2222-4222-8222-222222222222" }),
  ];
  for (const record of privateOrUnavailable) {
    assert.equal(isPublicProtectedMediaHero(reference, creatorId, record), false);
    assert.equal(projectPublicHeroMediaReference(reference, creatorId, record), null);
  }
  assert.equal(projectPublicHeroMediaReference(reference, creatorId, null), null);
});