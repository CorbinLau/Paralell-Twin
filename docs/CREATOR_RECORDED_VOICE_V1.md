# Creator-Recorded Voice Delivery V1

Isolated additive implementation on top of canonical `ea393499632f533a934b5821657e7a01edcfcf3b`.
Ready for review; no acceptance/freeze or deployment is implied. Relationship
Snapshot V1 and Creator Attention V1 are unchanged.

## Schema extension

`db/migrations/20261005130000_creator_recorded_voice.sql` extends existing
`creator_content_items` and `creator_protected_media` checks to permit
`RECORDED_VOICE` and initial MIME `audio/wav`. Audio-only checks require
`SPECIFIC_RELATIONSHIP`, a non-null relationship target, `HUMAN_ONLY` Twin
permission, and `INACTIVE` routing. Protected Voice must have the audio MIME;
PHOTO/VIDEO cannot use that MIME. All prior PHOTO/VIDEO MIME choices and
constraints remain valid. No new tables, columns, backfills or pricing changes.
`db/schema.sql` reflects the same fresh-database constraints.

The migration was executed only in disposable embedded PostgreSQL (PGlite) tests,
not in Development/Production or a managed database. Apply it explicitly through
the existing Development migration process before enabling this endpoint. Do not
replay the full schema against an existing database or apply DDL at app startup.

## Canonical delivery entry point

`POST /api/creator/relationships/{relationshipId}/voice` accepts multipart fields:

| Field | Contract |
|---|---|
| file | One validated audio/wav recording, 1 byte–10 MiB; V1 validator accepts structurally valid PCM WAV. |
| requestId | UUID, scoped to the existing relationship/request unique index. |
| voiceProvenance | Exactly `CREATOR_PERSONALLY_RECORDED`; this is the authenticated Creator's explicit recording attestation. |
| transcript | Optional Creator-provided text, up to 10,000 characters. Empty/missing is unknown. |

Unknown/duplicate fields are rejected. Server identity comes from existing
trusted authentication; the server resolves Creator ownership again inside the
transaction. No Creator/subscriber identity is accepted from multipart fields.
There is no Subscriber send operation and no UI in this slice.

The route caps the complete multipart body at **10 MiB + 64 KiB**. The extra
64 KiB is the documented allowance for multipart boundaries, field headers, the
request UUID, provenance, and the optional bounded transcript. It validates a
present `Content-Length`, then reads the actual request stream incrementally and
cancels it as soon as the total byte limit would be exceeded; requests without a
length header use the same actual-byte cap. Malformed or mismatched lengths are
rejected. This bound is applied before multipart parsing, in addition to the
existing 10 MiB individual audio-file limit.

`deliverCreatorRecordedVoiceV1(db, storage, authenticatedUserId, input)` is the
internal delivery service; its exact inputs/errors/response are exported from
`lib/creatorRecordedVoice.ts`. Storage is an adapter over the existing private
Replit bucket, not a second storage subsystem.

## Exact message contract

The response is `{ message: RecordedVoiceMessageV1 }` with private/no-store headers:

```ts
{
  id: string;
  relationshipId: string;
  source: 'human';
  sender: 'them';
  text: 'Voice message'; // neutral legacy representation, never the transcript
  parts: [];
  createdAt: string;
  delivery: {
    modality: 'RECORDED_VOICE';
    mediaId: string; // existing protected-media UUID; playback /api/media/{id}
    libraryAssetId: string; // existing creator_media_assets UUID
    voiceProvenance: 'CREATOR_PERSONALLY_RECORDED';
    voice: {
      version: 'VOICE_DELIVERY_V1';
      primaryMedium: 'VOICE';
      mimeType: 'audio/wav';
      durationMs: number;
      transcript:
        | { status: 'provided'; text: string; provenance: 'CREATOR_PROVIDED' }
        | { status: 'unknown'; reason: 'NOT_PROVIDED' | 'ACCESS_UNAVAILABLE' };
    };
  };
}
```

V1 emits `unknown/NOT_PROVIDED` when no transcript is supplied. Unauthorized
historical projections omit the entire Voice playback/transcript object and
library reference rather than revealing private convenience metadata.
`VoiceProvenance` reserves `CREATOR_PRERECORDED` and `SYNTHETIC_AUTHORIZED` for
future extensions; these are rejected by V1 serialization and have no delivery
behavior. Format-neutral module/type names allow additive validated audio formats.

Messages use the existing durable `conversation_messages` sequence and
relationship ID. Creator content, protected bytes metadata, the relationship-only
library asset, and the message commit atomically in PostgreSQL. Library scope is
`SPECIFIC_SUBSCRIBER`, active, with Twin delivery/reuse disabled. The neutral
message label satisfies legacy nonempty-content constraints. Optional transcripts
stay in the delivery payload and are not copied into Text, authority memories,
continuity extraction, sentiment or generation. Existing human appearance event
recording is reused without extracting meaning from audio.

## Authorization and replay

The service resolves `account_links` and locks only a relationship owned by that
Creator. It uses the existing conversation advisory-lock namespace to avoid
interleaving with an active Text/Twin turn. Existing relationship/request UUID
uniqueness remains the durable retry authority.

Retries must match the original audio and normalized transcript fingerprint and
reauthorize Creator ownership plus the currently available protected delivery.
The fingerprint is private persistence metadata; serializers never expose it.
Changed content, Text-key collisions and unavailable/deleted assets fail closed.
A Text retry cannot reinterpret a Voice request as Text. Identical request IDs
in different authorized relationships remain independently scoped.

Subscriber history and `/api/media/{id}` reuse existing relationship, publication,
deleting-content and ACTIVE-entitlement checks. Voice additionally requires the
current content/media type, exact relationship, existing human Voice message,
matching Creator-owned active library asset and its exact Subscriber scope.
Current asset deactivation, deletion, relationship mismatch or ended entitlement
removes Subscriber playback and transcript visibility. Metadata never grants
storage access. The endpoint authorizes before opening the private stream, with
private/no-store, nosniff and same-origin response protections preserved.

## Verification and compatibility

Tests execute the actual migration and service SQL in disposable PostgreSQL,
including fresh-schema equivalence, rejected Voice sharing/routing settings,
audio MIME consistency, valid PHOTO/VIDEO choices, Creator/Subscriber isolation,
PCM validation, provenance, transcript privacy, replay/revocation, storage failure
and unchanged Text persistence. Protected-media, historical-media, conversation
turn, public-hero and deletion regressions are deterministic and model-free.
PGlite 0.5.8 is added as a pinned development test dependency only.

Strict TypeScript covers changed modules, both HTTP endpoints, the Voice tests,
and their imported source graph. Existing Snapshot/Attention deterministic tests
also pass without contract changes. The isolated final V1 run covers 17 Voice/
migration tests, 10 multipart/protected-route tests, and 27 Snapshot/Attention
tests (54 tests, all passing). The earlier 42 affected regressions plus these
54 focused tests comprise 96 distinct tests. No live database, paid/model-backed
acceptance, real object-storage write, Production operation or deployment was
performed.

## Remaining limitations

No recording/playback UI, automatic transcription, voice sampling/cloning,
synthetic speech, contextual Voice Drops, reusable recording routing, proactive
messages or scheduling. Creator recording attestation is provenance evidence,
not biometric proof of who spoke. No emotional or psychological audio analysis.
Only PCM WAV is validated in V1; compressed/extensible WAV and other formats are
rejected until a later validated extension. The playback endpoint streams the
whole file as before; range seeking is not added.

PostgreSQL and object storage are not one distributed transaction. A successful
private upload followed by a database/commit failure can leave an unreferenced
private object. V1 deliberately does not automatically delete an object after an
ambiguous commit failure, which could destroy a successfully committed recording.
Such objects have no authorized media row and are not public; operational orphan
cleanup remains future work. Deleting content does not erase historical messages;
current authorization removes their playback/transcript projection. Library rows
can remain as inactive/unavailable inventory references after content deletion.

Real Clerk/Replit streaming and the managed database's applied constraint state
were not exercised. Development migration application and a manual authorized
playback check remain separate operational verification steps.
