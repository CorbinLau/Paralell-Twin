import { getDb } from "../lib/db";

// Usage: npx tsx scripts/link-account.ts user_<verified Clerk user ID> creator creator-emma
// Or:    npx tsx scripts/link-account.ts user_<verified Clerk user ID> subscriber subscriber-alex
// Verify ownership of the Clerk account OUTSIDE this command before linking.
const [authUserId, role, recordId] = process.argv.slice(2);
if (!/^user_[A-Za-z0-9]+$/.test(authUserId ?? "") ||
    !["creator", "subscriber"].includes(role) || !/^[a-zA-Z0-9-]{1,100}$/.test(recordId ?? "")) {
  throw new Error("Expected: <verified Clerk user ID> <creator|subscriber> <existing record ID>.");
}
const table = role === "creator" ? "creators" : "subscribers";
const column = role === "creator" ? "creator_id" : "subscriber_id";
const db = getDb();
const existing = await db.query(`SELECT id FROM ${table} WHERE id = $1`, [recordId]);
if (!existing.rows[0]) throw new Error("The specified Creator/Subscriber record does not exist.");
const result = await db.query(
  `INSERT INTO account_links (auth_user_id, ${column}) VALUES ($1, $2)
   ON CONFLICT (auth_user_id) DO NOTHING RETURNING auth_user_id`,
  [authUserId, recordId],
);
if (!result.rows[0]) throw new Error("This Clerk account already has a role; no link changed.");
console.log(`Linked verified Clerk account to ${role} record ${recordId}.`);