import { ensurePrototypeRelationship } from "../lib/pendingHumanReplies";
import { ensureCreatorPersonas } from "../lib/creatorPersonas";

// Explicit operator-only initialization; never run from an HTTP request or build.
await ensurePrototypeRelationship();
await ensureCreatorPersonas();
console.log("Existing Emma/Alex prototype records are ready. No accounts were claimed.");