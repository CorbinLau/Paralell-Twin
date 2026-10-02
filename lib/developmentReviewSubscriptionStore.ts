import type { Pool } from "pg";

type ReviewQueryable = Pick<Pool, "query">;
type ReviewSubscription = { id: string; creatorId: string; subscriberId: string };

// Used only inside the existing authorized, serializable Development review transaction.
// Helpers do not open/commit a transaction or perform authentication themselves.
export async function insertDevelopmentReviewSubscription(
  db: ReviewQueryable,
  row: ReviewSubscription & { relationshipId: string; monthlyPriceCents: number; currency: string },
) {
  return db.query(
    `INSERT INTO relationship_subscriptions
      (id, creator_id, subscriber_id, relationship_id, status, monthly_price_cents, currency)
     VALUES ($1, $2, $3, $4, 'ACTIVE', $5, $6)`,
    [row.id, row.creatorId, row.subscriberId, row.relationshipId, row.monthlyPriceCents, row.currency],
  );
}

export async function endDevelopmentReviewSubscription(db: ReviewQueryable, row: ReviewSubscription) {
  return db.query(
    `UPDATE relationship_subscriptions
     SET status = 'ENDED', ended_at = now(), updated_at = now()
     WHERE id = $1 AND creator_id = $2 AND subscriber_id = $3 AND status = 'ACTIVE'`,
    [row.id, row.creatorId, row.subscriberId],
  );
}