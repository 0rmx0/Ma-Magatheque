function ownedNumbers(volumes: { number: number | null }[]): Set<number> {
  return new Set(
    volumes
      .map((v) => v.number)
      .filter((n): n is number => n !== null && Number.isInteger(n) && n > 0),
  );
}

export function missingVolumeNumbers(volumes: { number: number | null }[]): number[] {
  const set = ownedNumbers(volumes);
  if (set.size === 0) return [];
  const max = Math.max(...set);
  const missing: number[] = [];
  for (let n = 1; n <= max; n += 1) {
    if (!set.has(n)) missing.push(n);
  }
  return missing;
}

// A series is complete only when the published volume count is known and every
// volume from 1 to totalVolumes is owned.
export function isSeriesComplete(
  volumes: { number: number | null }[],
  totalVolumes: number | null,
): boolean {
  if (!totalVolumes || totalVolumes <= 0) return false;
  const owned = ownedNumbers(volumes);
  for (let n = 1; n <= totalVolumes; n += 1) {
    if (!owned.has(n)) return false;
  }
  return true;
}
