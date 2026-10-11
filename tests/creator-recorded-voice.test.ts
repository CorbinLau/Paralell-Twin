import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import { deliverCreatorRecordedVoiceV1, RecordedVoiceError } from '../lib/creatorRecordedVoice';
import { validateProtectedAudio } from '../lib/protectedAudio';
import { validateProtectedMedia, protectedMediaObjectKey, decideProtectedMediaAccess } from '../lib/protectedMedia';
import { getProtectedMediaActor, getProtectedMediaRecord } from '../lib/protectedMediaAccessStore';
import { getLiveMessages, parseDelivery, persistCreatorRelationshipMessage } from '../lib/conversation';
import { reauthorizeHistoricalMediaMessages } from '../lib/conversationMediaAuthorization';
import { parseRecordedVoiceDelivery } from '../lib/recordedVoice';
import type { SnapshotClient } from '../lib/relationshipSnapshot';

function recording() {
  const b = Buffer.alloc(48); b.write('RIFF'); b.writeUInt32LE(40, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(4, 40); return b;
}
const schema = readFileSync('db/schema.sql', 'utf8');
const migration = readFileSync('db/migrations/20261005130000_creator_recorded_voice.sql', 'utf8');
const pg = new PGlite();
// Execute the actual migration over the pre-extension constraints, not regex-only tests.
const baseline = schema.replaceAll("media_type IN ('PHOTO', 'VIDEO', 'RECORDED_VOICE')", "media_type IN ('PHOTO', 'VIDEO')")
  .replace("'video/webm', 'audio/wav'", "'video/webm'")
  .replace(/  CONSTRAINT creator_content_items_recorded_voice_scope_check CHECK \([\s\S]*?\n  \),\n/, '')
  .replace(/  CONSTRAINT creator_protected_media_audio_consistency_check CHECK \([\s\S]*?\n  \),\n/, '');
before(async () => {
await pg.exec(baseline);
await pg.exec(`INSERT INTO creators (id, display_name, slug) VALUES ('c-a','A','a'),('c-b','B','b');
  INSERT INTO subscribers VALUES ('s-a','A'),('s-b','B'),('s-c','C');
  INSERT INTO relationships (id,creator_id,subscriber_id,stage) VALUES ('r-a','c-a','s-a','New'),('r-b','c-a','s-b','New'),('r-c','c-b','s-c','New');
  INSERT INTO account_links(auth_user_id,creator_id,subscriber_id) VALUES ('creator-a','c-a',NULL),('creator-b','c-b',NULL),('subscriber-a',NULL,'s-a'),('subscriber-b',NULL,'s-b');
  INSERT INTO creator_profiles(creator_id,publication_status) VALUES ('c-a','PUBLISHED'),('c-b','PUBLISHED');
  INSERT INTO relationship_subscriptions(id,creator_id,subscriber_id,relationship_id,monthly_price_cents,currency) VALUES
    ('10000000-0000-4000-8000-000000000001','c-a','s-a','r-a',1499,'USD'),
    ('10000000-0000-4000-8000-000000000002','c-a','s-b','r-b',1499,'USD');`);
await pg.exec(migration);
});
const client: SnapshotClient = { query: async <T>(sql: string, values?: unknown[]) => {
  const result = await pg.query(sql, values); return { rows: result.rows as T[] };
}, release() {} };
const db = { async connect() { return client; } };
const historyDb = client as unknown as Pick<Pool, 'query'>;
const uploads: string[] = [];
const storage = { async upload(key: string) { uploads.push(key); } };
const input = { relationshipId: 'r-a', requestId: '20000000-0000-4000-8000-000000000001', personallyRecorded: true as const,
  mimeType: 'audio/wav', filename: '../../voice.wav', bytes: recording(), transcript: 'Creator-provided private transcript.' };
after(async () => { await pg.close(); });

test('migration executes and schema agrees on the new constraints without touching unrelated tables', async () => {
  const rows = await pg.query<{ conname: string; definition: string }>(`SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conname IN ('creator_content_items_recorded_voice_scope_check','creator_protected_media_audio_consistency_check') ORDER BY conname`);
  assert.equal(rows.rows.length, 2);
  assert.doesNotMatch(migration, /CREATE TABLE|ADD COLUMN|UPDATE|DELETE|TRUNCATE|conversation_messages/);
  const fresh = new PGlite();
  try {
    await fresh.exec(schema);
    const result = await fresh.query<{ conname: string; definition: string }>(`SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conname IN ('creator_content_items_recorded_voice_scope_check','creator_protected_media_audio_consistency_check') ORDER BY conname`);
    assert.deepEqual(result.rows, rows.rows);
  } finally { await fresh.close(); }
});
test('SQL rejects public/Twin/routable Voice while retaining PHOTO/VIDEO constraints', async () => {
  for (const [visibility, twin, routing, relationship] of [
    ['PUBLIC','HUMAN_ONLY','INACTIVE',null], ['SPECIFIC_RELATIONSHIP','TWIN_ALLOWED','INACTIVE','r-a'],
    ['SPECIFIC_RELATIONSHIP','HUMAN_ONLY','READY_FOR_ROUTING','r-a'], ['SPECIFIC_RELATIONSHIP','HUMAN_ONLY','INACTIVE',null],
  ]) await assert.rejects(pg.query(`INSERT INTO creator_content_items(id,creator_id,media_type,media_reference,visibility,twin_permission,routing_status,specific_relationship_id)
    VALUES ('30000000-0000-4000-8000-000000000001','c-a','RECORDED_VOICE','ref',$1,$2,$3,$4)`, [visibility,twin,routing,relationship]));
  for (const type of ['PHOTO','VIDEO']) await pg.query(`INSERT INTO creator_content_items(id,creator_id,media_type,media_reference,visibility)
    VALUES (gen_random_uuid(),'c-a',$1,'ref','PUBLIC')`, [type]);
  await assert.rejects(pg.query(`INSERT INTO creator_content_items(id,creator_id,media_type,media_reference) VALUES(gen_random_uuid(),'c-a','AUDIO_UNKNOWN','ref')`));
});
test('audio validation checks structure, MIME spoofing, size, PCM frame consistency and duration', () => {
  const bytes = recording();
  assert.deepEqual(validateProtectedAudio('audio/wav',48,bytes), { ok:true,mimeType:'audio/wav',extension:'wav',durationMs:0.25 });
  assert.equal(validateProtectedMedia('audio/wav',48,bytes).ok, true);
  assert.equal(validateProtectedAudio('audio/mp3',48,bytes).ok, false);
  assert.equal(validateProtectedAudio('audio/wav',47,bytes).ok, false);
  assert.equal(validateProtectedAudio('audio/wav',48,bytes,47).ok, false);
  for (const offset of [0,4,8,16,20,22,24,28,32,34,40]) {
    const corrupt = Buffer.from(bytes); corrupt[offset] ^= 255;
    assert.equal(validateProtectedAudio('audio/wav',48,corrupt).ok, false, `offset ${offset}`);
  }
  assert.equal(validateProtectedAudio('audio/wav',12,bytes.subarray(0,12)).ok, false);
  assert.equal(protectedMediaObjectKey('10000000-0000-4000-8000-000000000001','audio/wav').includes('public'), false);
});
test('Creator and Subscriber principals cannot deliver across ownership boundaries', async () => {
  const before = uploads.length;
  for (const user of ['creator-b','subscriber-a','unlinked','']) {
    await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,user,input), error => error instanceof RecordedVoiceError && error.status === 404);
  }
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',{...input,relationshipId:'r-c'}), RecordedVoiceError);
  assert.equal(uploads.length,before);
});
let delivered: Awaited<ReturnType<typeof deliverCreatorRecordedVoiceV1>>;
test('Voice writes one protected asset and one durable human Creator message with explicit provenance', async () => {
  delivered = await deliverCreatorRecordedVoiceV1(db,storage,'creator-a',input);
  assert.equal(delivered.delivery.voiceProvenance,'CREATOR_PERSONALLY_RECORDED');
  assert.equal(delivered.delivery.voice.primaryMedium,'VOICE'); assert.deepEqual(delivered.parts,[]);
  assert.equal(delivered.text,'Voice message'); assert.equal(delivered.relationshipId,'r-a');
  assert.equal(delivered.delivery.voice.transcript.status,'provided');
  assert.doesNotMatch(JSON.stringify(delivered),/storage_object_key|recordingFingerprint|https:\/\//);
  const record = await getProtectedMediaRecord(delivered.delivery.mediaId,client);
  assert.equal(record?.voice_delivery_available,true); assert.equal(record?.media_type,'RECORDED_VOICE');
  const rows = await pg.query<{ count:string }>(`SELECT count(*)::text AS count FROM relationship_memories`);
  assert.equal(rows.rows[0].count,'0'); // A recording/label/transcript is never Creator authority memory.
});
test('Subscriber playback authorization rechecks exact relationship, Creator, entitlement and asset', async () => {
  const record = (await getProtectedMediaRecord(delivered.delivery.mediaId,client))!;
  const access = { creatorId:record.creator_id,visibility:record.visibility,publicationState:record.publication_state,
    deletionRequestedAt:record.deletion_requested_at,creatorPublicationStatus:record.creator_publication_status,
    specificRelationshipId:record.specific_relationship_id,mediaType:record.media_type,twinPermission:record.twin_permission,
    routingStatus:record.routing_status,voiceDeliveryAvailable:record.voice_delivery_available };
  for (const [user,allowed] of [['subscriber-a',true],['subscriber-b',false],['creator-b',false],[null,false]] as const) {
    const actor = await getProtectedMediaActor(user,'c-a',client);
    assert.equal(decideProtectedMediaAccess(access,actor).allowed,allowed);
  }
  const actor = await getProtectedMediaActor('subscriber-a','c-a',client);
  for (const patch of [{voiceDeliveryAvailable:false},{visibility:'PUBLIC' as const},{twinPermission:'TWIN_ALLOWED'},
    {routingStatus:'READY_FOR_ROUTING'},{specificRelationshipId:'r-b'},{deletionRequestedAt:new Date()}]) {
    assert.equal(decideProtectedMediaAccess({...access,...patch},actor).allowed,false);
  }
});
test('Voice history serialization and transcript inherit current relationship privacy', async () => {
  const history = await getLiveMessages('r-a',historyDb);
  const voice = history.find(m=>m.id===delivered.id)!;
  assert.deepEqual(voice.parts,[]); assert.equal(voice.text,'Voice message');
  assert.equal(voice.delivery?.voice?.transcript.status,'provided');
  const allowed = await reauthorizeHistoricalMediaMessages([voice],{creatorId:'c-a',subscriberId:'s-a',relationshipId:'r-a'},historyDb);
  assert.equal(allowed[0].delivery?.mediaId,delivered.delivery.mediaId);
  const denied = await reauthorizeHistoricalMediaMessages([voice],{creatorId:'c-a',subscriberId:'s-b',relationshipId:'r-b'},historyDb);
  assert.equal(denied[0].delivery?.mediaId,undefined); assert.equal(denied[0].delivery?.voice,undefined);
  assert.equal(denied[0].delivery?.libraryAssetId,undefined); assert.doesNotMatch(JSON.stringify(denied),/private transcript/);
  const crossCreator = await reauthorizeHistoricalMediaMessages([voice],{creatorId:'c-b',subscriberId:'s-a',relationshipId:'r-a'},historyDb);
  assert.doesNotMatch(JSON.stringify(crossCreator),/private transcript/);
});
test('SQL enforces audio MIME/media consistency and leaves existing image/video choices valid', async () => {
  const record = (await getProtectedMediaRecord(delivered.delivery.mediaId,client))!;
  for (const [type,mime] of [['PHOTO','audio/wav'],['VIDEO','audio/wav'],['RECORDED_VOICE','image/png'],['RECORDED_VOICE','video/mp4'],['RECORDED_VOICE','audio/mpeg']]) {
    await assert.rejects(pg.query('UPDATE creator_protected_media SET media_type=$1,mime_type=$2 WHERE id=$3',[type,mime,record.id]));
  }
  for (const [type,mime] of [['PHOTO','image/jpeg'],['PHOTO','image/png'],['PHOTO','image/webp'],['VIDEO','video/mp4'],['VIDEO','video/webm']]) {
    await pg.query('UPDATE creator_protected_media SET media_type=$1,mime_type=$2 WHERE id=$3',[type,mime,record.id]);
  }
  await pg.query("UPDATE creator_protected_media SET media_type='RECORDED_VOICE',mime_type='audio/wav' WHERE id=$1",[record.id]);
});
test('retry is idempotent; changed recording/transcript and Text request-key collisions fail', async () => {
  const before = uploads.length; assert.deepEqual(await deliverCreatorRecordedVoiceV1(db,storage,'creator-a',input),delivered);
  assert.equal(uploads.length,before);
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',{...input,transcript:'Changed'}),error=>error instanceof RecordedVoiceError&&error.status===409);
  const bytes = recording();bytes[44]=1;
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',{...input,bytes}),RecordedVoiceError);
  const requestId='20000000-0000-4000-8000-000000000005';
  await pg.query(`INSERT INTO conversation_messages(id,relationship_id,role,source,content,request_id) VALUES(gen_random_uuid(),'r-a','creator','human','Unchanged Text',$1)`,[requestId]);
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',{...input,requestId}),RecordedVoiceError);
});
test('retries and historical metadata deny deleted/inactive assets and ended entitlement', async () => {
  await pg.query("UPDATE creator_protected_media SET media_type='PHOTO',mime_type='image/png' WHERE id=$1",[delivered.delivery.mediaId]);
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',input),RecordedVoiceError);
  const changed=await reauthorizeHistoricalMediaMessages(await getLiveMessages('r-a',historyDb),{creatorId:'c-a',subscriberId:'s-a',relationshipId:'r-a'},historyDb);
  assert.doesNotMatch(JSON.stringify(changed),/private transcript/);
  await pg.query("UPDATE creator_protected_media SET media_type='RECORDED_VOICE',mime_type='audio/wav' WHERE id=$1",[delivered.delivery.mediaId]);
  await pg.query('UPDATE creator_media_assets SET active=false WHERE id=$1',[delivered.delivery.libraryAssetId]);
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',input),error=>error instanceof RecordedVoiceError&&error.status===404);
  let history=await getLiveMessages('r-a',historyDb);
  let projected=await reauthorizeHistoricalMediaMessages(history,{creatorId:'c-a',subscriberId:'s-a',relationshipId:'r-a'},historyDb);
  assert.doesNotMatch(JSON.stringify(projected),/private transcript/);
  await pg.query('UPDATE creator_media_assets SET active=true WHERE id=$1',[delivered.delivery.libraryAssetId]);
  await pg.exec("UPDATE relationship_subscriptions SET status='ENDED',ended_at=now() WHERE creator_id='c-a' AND subscriber_id='s-a'");
  projected=await reauthorizeHistoricalMediaMessages(history,{creatorId:'c-a',subscriberId:'s-a',relationshipId:'r-a'},historyDb);
  assert.doesNotMatch(JSON.stringify(projected),/private transcript/);
  await pg.exec("UPDATE relationship_subscriptions SET status='ACTIVE',ended_at=NULL WHERE creator_id='c-a' AND subscriber_id='s-a'");
  await pg.query('UPDATE creator_content_items SET deletion_requested_at=now() WHERE id=(SELECT content_item_id FROM creator_protected_media WHERE id=$1)',[delivered.delivery.mediaId]);
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',input),RecordedVoiceError);
  await pg.query('UPDATE creator_content_items SET deletion_requested_at=NULL WHERE id=(SELECT content_item_id FROM creator_protected_media WHERE id=$1)',[delivered.delivery.mediaId]);
});
test('missing transcript stays explicitly unknown; future provenance and malformed contracts fail closed', async () => {
  const result = await deliverCreatorRecordedVoiceV1(db,storage,'creator-a',{...input,requestId:'20000000-0000-4000-8000-000000000002',transcript:undefined});
  assert.deepEqual(result.delivery.voice.transcript,{status:'unknown',reason:'NOT_PROVIDED'});
  for (const provenance of ['CREATOR_PRERECORDED','SYNTHETIC_AUTHORIZED']) assert.equal(parseDelivery({...result.delivery,voiceProvenance:provenance}),undefined);
  assert.equal(parseRecordedVoiceDelivery({...result.delivery,mediaId:'public-url'}),undefined);
  assert.equal(parseRecordedVoiceDelivery({...result.delivery,voice:{...result.delivery.voice,durationMs:NaN}}),undefined);
  assert.equal(parseRecordedVoiceDelivery({...result.delivery,voice:{...result.delivery.voice,transcript:{status:'provided',text:'leak',provenance:'MODEL'}}}),undefined);
});
test('same request ID in another authorized relationship creates an isolated Voice message', async () => {
  const other = await deliverCreatorRecordedVoiceV1(db,storage,'creator-a',{...input,relationshipId:'r-b'});
  assert.notEqual(other.id,delivered.id); assert.notEqual(other.delivery.mediaId,delivered.delivery.mediaId);
  const history=await getLiveMessages('r-b',historyDb);
  const denied=await reauthorizeHistoricalMediaMessages(history,{creatorId:'c-a',subscriberId:'s-a',relationshipId:'r-a'},historyDb);
  assert.doesNotMatch(JSON.stringify(denied),/private transcript/);
});
test('invalid attestation, audio, transcript and request IDs fail without protected writes', async () => {
  const before=uploads.length;
  for (const patch of [{personallyRecorded:false},{mimeType:'audio/mpeg'},{bytes:Buffer.from('not audio')},
    {requestId:'invalid'}, {transcript:'x'.repeat(10001)}]) {
    await assert.rejects(deliverCreatorRecordedVoiceV1(db,storage,'creator-a',{...input,...patch} as typeof input),
      error=>error instanceof RecordedVoiceError&&error.status===400);
  }
  assert.equal(uploads.length,before);
});
test('storage failure rolls back all durable writes; no transcript becomes Text', async () => {
  const requestId='20000000-0000-4000-8000-000000000003';
  await assert.rejects(deliverCreatorRecordedVoiceV1(db,{async upload(){throw new Error('unavailable');}},'creator-a',{...input,requestId}));
  const rows=await pg.query('SELECT id FROM conversation_messages WHERE request_id=$1',[requestId]); assert.equal(rows.rows.length,0);
  const history=await getLiveMessages('r-a',historyDb);
  assert.equal(history.find(m=>m.text==='Unchanged Text')?.parts[0],'Unchanged Text');
  assert.equal(parseDelivery({modality:'TEXT'})?.modality,'TEXT');
  assert.equal(parseDelivery({modality:'PHOTO',mediaId:delivered.delivery.mediaId})?.modality,'PHOTO');
  assert.equal(parseDelivery({modality:'SHORT_VIDEO',mediaId:delivered.delivery.mediaId})?.modality,'SHORT_VIDEO');
});
test('missing historical playback reference cannot leak a transcript', async () => {
  const history=await getLiveMessages('r-a',historyDb);
  const voice=history.find(m=>m.id===delivered.id)!;
  assert.ok(voice.delivery);
  const malformed={...voice,delivery:{...voice.delivery,mediaId:undefined}};
  const result=await reauthorizeHistoricalMediaMessages([malformed],{creatorId:'c-a',subscriberId:'s-a',relationshipId:'r-a'},historyDb);
  assert.doesNotMatch(JSON.stringify(result),/private transcript/);
});
test('existing Text persistence remains idempotent and cannot reinterpret a Voice request as Text', async () => {
  const poolStore=globalThis as unknown as {__parallelTwinPool?:unknown};
  const previous=poolStore.__parallelTwinPool, previousUrl=process.env.DATABASE_URL;
  poolStore.__parallelTwinPool={query:client.query,connect:async()=>client};
  process.env.DATABASE_URL='postgresql://unused-embedded-test';
  try {
    const id='20000000-0000-4000-8000-000000000008';
    const first=await persistCreatorRelationshipMessage('r-a','Real Text',id,'clear');
    const second=await persistCreatorRelationshipMessage('r-a','Real Text',id,'clear');
    assert.deepEqual(first,second); assert.deepEqual(first.parts,['Real Text']); assert.equal(first.delivery,undefined);
    await assert.rejects(persistCreatorRelationshipMessage('r-a','Voice message',input.requestId,'clear'));
  } finally {
    poolStore.__parallelTwinPool=previous;
    if(previousUrl===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=previousUrl;
  }
});
test('endpoint authenticates before delivery and protected playback denies before opening bytes', () => {
  const upload=readFileSync('app/api/creator/relationships/[relationshipId]/voice/route.ts','utf8');
  assert.ok(upload.includes('handleCreatorRecordedVoicePost(request, context.params'));
  const handler=readFileSync('lib/creatorRecordedVoiceRoute.ts','utf8');
  assert.ok(handler.indexOf('dependencies.currentUserId()')<handler.indexOf('dependencies.authorizeCreator(userId)'));
  assert.ok(handler.indexOf('dependencies.authorizeCreator(userId)')<handler.indexOf('readBoundedBody(request)'));
  assert.ok(handler.indexOf('readBoundedBody(request)')<handler.indexOf('new Response(bounded.bytes'));
  const playback=readFileSync('app/api/media/[mediaId]/route.ts','utf8');
  assert.ok(playback.indexOf('if (!decision.allowed) return notFound();')<playback.indexOf('downloadAsStream('));
  assert.match(playback,/voiceDeliveryAvailable: row.voice_delivery_available/);
  assert.match(playback,/private, no-store/);
  assert.doesNotMatch(upload,/transcrib|synthetic|generate|schedule/i);
});
