import { prisma } from "@/lib/db";

export type SeriesInput = {
  title: string;
  author?: string | null;
  publisher?: string | null;
  coverUrl?: string | null;
  summary?: string | null;
};

export function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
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
    },
  });
}

export function extractTomeNumber(title: string): number | null {
  const match = title.match(/(?:tome|t\.|vol\.?)\s*(\d+)/i);
  return match ? Number(match[1]) : null;
}
