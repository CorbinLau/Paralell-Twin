export type ProtectedMediaDeletionTarget = {
  storageObjectKey: string | null;
};

export type ProtectedMediaDeletionResult =
  | { status: "deleted" }
  | { status: "not_found" }
  | { status: "storage_failed"; retryable: true };

export type ProtectedMediaDeletionDependencies = {
  persistDeletionIntent: () => Promise<ProtectedMediaDeletionTarget | null>;
  deleteStorageObject: (storageObjectKey: string) => Promise<boolean>;
  deleteContentRow: () => Promise<void>;
};

export async function deleteProtectedMediaWithRevocationFirst(
  dependencies: ProtectedMediaDeletionDependencies,
): Promise<ProtectedMediaDeletionResult> {
  const target = await dependencies.persistDeletionIntent();
  if (!target) return { status: "not_found" };

  if (target.storageObjectKey !== null) {
    try {
      if (!await dependencies.deleteStorageObject(target.storageObjectKey)) {
        return { status: "storage_failed", retryable: true };
      }
    } catch {
      return { status: "storage_failed", retryable: true };
    }
  }

  await dependencies.deleteContentRow();
  return { status: "deleted" };
}
