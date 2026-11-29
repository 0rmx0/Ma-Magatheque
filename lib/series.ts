import type { SeriesStatus } from "@prisma/client";
import { prisma } from "@/lib/db";

export type SeriesInput = {
  title: string;
  author?: string | null;
  publisher?: string | null;
  coverUrl?: string | null;
  summary?: string | null;
  tags?: string[] | null;
  status?: SeriesStatus | null;
  totalVolumes?: number | null;
};

export function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().replace(/\s+/g, " ").slice(0, 30);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= 20) break;
  }
  return out;
}

export async function upsertSeries(input: SeriesInput) {
  const existing = await prisma.series.findFirst({
    where: { title: { equals: input.title.trim(), mode: "insensitive" } },
  });
  if (existing) {
    return prisma.series.update({
      where: { id: existing.id },
      data: {
        author: existing.author ?? input.author ?? null,
        publisher: existing.publisher ?? input.publisher ?? null,
        coverUrl: existing.coverUrl ?? input.coverUrl ?? null,
        summary: existing.summary ?? input.summary ?? null,
        tags: normalizeTags([...existing.tags, ...(input.tags ?? [])]),
        status: existing.status ?? input.status ?? null,
        totalVolumes: existing.totalVolumes ?? input.totalVolumes ?? null,
      },
    });
  }
  return prisma.series.create({
    data: {
      title: input.title.trim(),
      author: input.author ?? null,
      publisher: input.publisher ?? null,
      coverUrl: input.coverUrl ?? null,
      summary: input.summary ?? null,
      tags: normalizeTags(input.tags ?? []),
      status: input.status ?? null,
      totalVolumes: input.totalVolumes ?? null,
    },
  });
}

export function extractTomeNumber(title: string): number | null {
  const match = title.match(/(?:tome|t\.|vol\.?)\s*(\d+)/i);
  return match ? Number(match[1]) : null;
}

// Merge series that share the same normalized title (duplicates can appear
// when a metadata refresh rewrites a series title to the canonical one).
// The keeper is the series with the most volumes (then the oldest); volumes
// are moved over, colliding volumes (same ISBN or same number) are resolved
// by keeping the richer record, tags/metadata are merged.
export async function mergeDuplicateSeries(): Promise<{ merged: number; groups: number }> {
  const all = await prisma.series.findMany({
    include: { volumes: true },
    orderBy: { createdAt: "asc" },
  });
  const groups = new Map<string, typeof all>();
  for (const series of all) {
    const key = normalizeTitle(series.title);
    const list = groups.get(key) ?? [];
    list.push(series);
    groups.set(key, list);
  }
  let merged = 0;
  let groupCount = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    groupCount += 1;
    const sorted = [...list].sort(
      (a, b) => b.volumes.length - a.volumes.length || a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const keeper = sorted[0];
    for (const dup of sorted.slice(1)) {
      const keeperVolumes = await prisma.volume.findMany({ where: { seriesId: keeper.id } });
      for (const volume of dup.volumes) {
        const sameIsbn = volume.isbn
          ? keeperVolumes.find((k) => k.isbn === volume.isbn)
          : undefined;
        const sameNumber =
          volume.number != null
            ? keeperVolumes.find((k) => k.number === volume.number)
            : undefined;
        const collision = sameIsbn ?? sameNumber;
        if (collision) {
          const vScore = (volume.isbn ? 2 : 0) + (volume.coverUrl ? 1 : 0);
          const kScore = (collision.isbn ? 2 : 0) + (collision.coverUrl ? 1 : 0);
          const drop = vScore > kScore ? collision : volume;
          if (drop.id === volume.id) {
            await prisma.volume.delete({ where: { id: volume.id } });
          } else {
            await prisma.volume.delete({ where: { id: collision.id } });
            await prisma.volume.update({
              where: { id: volume.id },
              data: { seriesId: keeper.id },
            });
            keeperVolumes.push(volume);
          }
        } else {
          await prisma.volume.update({
            where: { id: volume.id },
            data: { seriesId: keeper.id },
          });
          keeperVolumes.push(volume);
        }
      }
      await prisma.series.update({
        where: { id: keeper.id },
        data: {
          tags: normalizeTags([...keeper.tags, ...dup.tags]),
          author: keeper.author ?? dup.author,
          publisher: keeper.publisher ?? dup.publisher,
          coverUrl: keeper.coverUrl ?? dup.coverUrl,
          summary: keeper.summary ?? dup.summary,
          status: keeper.status ?? dup.status,
          totalVolumes: keeper.totalVolumes ?? dup.totalVolumes,
          complete: keeper.complete || dup.complete,
        },
      });
      await prisma.series.delete({ where: { id: dup.id } });
      merged += 1;
      console.log(`[dedupe] merged "${dup.title}" (${dup.id}) into "${keeper.title}" (${keeper.id})`);
    }
  }
  return { merged, groups: groupCount };
}
