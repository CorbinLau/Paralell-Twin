export type CreatorClusterPosition = "single" | "start" | "middle" | "end";

type ClusterCandidate = {
  sender: string;
  source?: string | null;
};

/**
 * Returns a positional map without changing or reordering the input messages.
 * Only adjacent Mia-side messages with explicit, matching provenance cluster.
 */
export function getCreatorMessageClusterPositions(
  messages: readonly ClusterCandidate[],
): Array<CreatorClusterPosition | null> {
  const positions: Array<CreatorClusterPosition | null> = Array(messages.length).fill(null);
  let runStart = -1;
  let runSource: "human" | "twin" | null = null;

  function finishRun(endExclusive: number) {
    if (runStart < 0 || runSource === null) return;

    const runLength = endExclusive - runStart;
    for (let index = runStart; index < endExclusive; index += 1) {
      positions[index] = runLength === 1
        ? "single"
        : index === runStart
          ? "start"
          : index === endExclusive - 1
            ? "end"
            : "middle";
    }

    runStart = -1;
    runSource = null;
  }

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    const source = message.sender === "them" &&
      (message.source === "human" || message.source === "twin")
      ? message.source
      : null;

    if (source === null) {
      finishRun(index);
      continue;
    }

    if (source !== runSource) {
      finishRun(index);
      runStart = index;
      runSource = source;
    }
  }

  finishRun(messages.length);
  return positions;
}