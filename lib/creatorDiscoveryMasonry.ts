export type CreatorDiscoveryCard<T> = {
  creator: T;
  variant: number;
};

export function distributeCreatorCards<T>(
  creators: readonly T[],
  columnCount: number,
): CreatorDiscoveryCard<T>[][] {
  if (!Number.isInteger(columnCount) || columnCount < 1) {
    throw new RangeError("Creator discovery needs at least one layout column.");
  }

  const columns = Array.from(
    { length: columnCount },
    () => [] as CreatorDiscoveryCard<T>[],
  );

  creators.forEach((creator, index) => {
    columns[index % columnCount].push({ creator, variant: index % 4 });
  });

  return columns;
}