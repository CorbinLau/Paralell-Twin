import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

export type CreatorContentDemandMediaType = "PHOTO" | "VIDEO";

type CreatorContentDemandQueryable = Pick<Pool | PoolClient, "query">;

export type CreatorContentDemandSummary = {
  theme: string;
  mediaType: CreatorContentDemandMediaType;
  requestCount: number;
  uniqueRelationshipCount: number;
  lastRequestedAt: string;
};

export async function recordCreatorContentDemand(
  db: CreatorContentDemandQueryable,
  input: {
    creatorId: string;
    relationshipId: string;
    theme: string;
    mediaType: CreatorContentDemandMediaType;
  },
): Promise<void> {
  const theme = input.theme.trim().toLowerCase();

  if (!theme || theme.length > 80) return;

  await db.query(
    `INSERT INTO creator_content_demands (
       id,
       creator_id,
       relationship_id,
       theme,
       media_type
     )
     SELECT $1, $2, $3, $4, $5
     WHERE NOT EXISTS (
       SELECT 1
       FROM creator_content_demands
       WHERE creator_id = $2
         AND relationship_id = $3
         AND theme = $4
         AND media_type = $5
         AND created_at >= now() - interval '24 hours'
     )`,
    [
      randomUUID(),
      input.creatorId,
      input.relationshipId,
      theme,
      input.mediaType,
    ],
  );
}

export async function getCreatorContentDemandSummary(
  db: CreatorContentDemandQueryable,
  creatorId: string,
  limit = 5,
): Promise<CreatorContentDemandSummary[]> {
  const result = await db.query<{
    theme: string;
    media_type: CreatorContentDemandMediaType;
    request_count: string;
    unique_relationship_count: string;
    last_requested_at: Date | string;
  }>(
    `SELECT
       theme,
       media_type,
       COUNT(*)::text AS request_count,
       COUNT(DISTINCT relationship_id)::text AS unique_relationship_count,
       MAX(created_at) AS last_requested_at
     FROM creator_content_demands
     WHERE creator_id = $1
     GROUP BY theme, media_type
     ORDER BY COUNT(*) DESC, MAX(created_at) DESC, theme ASC, media_type ASC
     LIMIT $2`,
    [creatorId, limit],
  );

  return result.rows.map((row) => ({
    theme: row.theme,
    mediaType: row.media_type,
    requestCount: Number(row.request_count),
    uniqueRelationshipCount: Number(row.unique_relationship_count),
    lastRequestedAt: new Date(row.last_requested_at).toISOString(),
  }));
}
