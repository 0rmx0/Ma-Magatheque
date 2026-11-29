export function missingVolumeNumbers(volumes: { number: number | null }[]): number[] {
  const owned = volumes
    .map((v) => v.number)
    .filter((n): n is number => n !== null && Number.isInteger(n) && n > 0);
  if (owned.length === 0) return [];
  const max = Math.max(...owned);
  const set = new Set(owned);
  const missing: number[] = [];
  for (let n = 1; n <= max; n += 1) {
    if (!set.has(n)) missing.push(n);
  }
  return missing;
}
