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
