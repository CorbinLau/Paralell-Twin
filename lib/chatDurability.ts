export type ChatPersistenceFailure = {
  ok: false;
  attempts: 2;
  status: 503;
  body: {
    error: string;
    code: "CHAT_PERSISTENCE_FAILED";
    retryable: true;
    requestId: string;
  };
};

export type ChatPersistenceSuccess<T> = {
  ok: true;
  attempts: 1 | 2;
  exchange: T;
};

export async function persistChatExchangeWithRecovery<T>(
  requestId: string,
  persist: (requestId: string) => Promise<T>,
): Promise<ChatPersistenceSuccess<T> | ChatPersistenceFailure> {
  try {
    return { ok: true, attempts: 1, exchange: await persist(requestId) };
  } catch {
    try {
      return { ok: true, attempts: 2, exchange: await persist(requestId) };
    } catch {
      return {
        ok: false,
        attempts: 2,
        status: 503,
        body: {
          error: "Your message could not be saved. Please try again.",
          code: "CHAT_PERSISTENCE_FAILED",
          retryable: true,
          requestId,
        },
      };
    }
  }
}
