import type { PersonaName, RelationshipStage } from "./relationshipBrain";

export type PendingHumanReply = {
  id: string;
  message: string;
  persona: PersonaName;
  relationshipStage: RelationshipStage;
  createdAt: string;
};

// Share the prototype queue across Next.js route bundles in the same process.
const pendingStore = globalThis as typeof globalThis & {
  __parallelTwinPendingHumanReplies?: PendingHumanReply[];
};
const pendingHumanReplies = pendingStore.__parallelTwinPendingHumanReplies ??= [];

export function createPendingHumanReply({
  message,
  persona,
  relationshipStage,
}: {
  message: string;
  persona: PersonaName;
  relationshipStage: RelationshipStage;
}) {
  const existing = pendingHumanReplies.find(
    (reply) =>
      reply.message === message &&
      reply.persona === persona &&
      reply.relationshipStage === relationshipStage,
  );

  if (existing) {
    return existing;
  }

  const pendingReply: PendingHumanReply = {
    id: crypto.randomUUID(),
    message,
    persona,
    relationshipStage,
    createdAt: new Date().toISOString(),
  };

  pendingHumanReplies.push(pendingReply);
  if (pendingHumanReplies.length > 100) {
    pendingHumanReplies.shift();
  }

  return pendingReply;
}

export function getPendingHumanReplies() {
  return [...pendingHumanReplies];
}