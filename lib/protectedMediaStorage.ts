import "server-only";
import { Client } from "@replit/object-storage";

let client: Client | undefined;

/**
 * Uses the Replit-configured default bucket. Do not pass a display name here;
 * `.replit` supplies the verified private bucket ID.
 */
export function getProtectedMediaStorage(): Client {
  client ??= new Client();
  return client;
}