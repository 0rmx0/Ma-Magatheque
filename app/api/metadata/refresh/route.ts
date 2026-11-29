import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { probeIsbnCover } from "@/lib/isbn";
import { lookupIsbnWithFansites, searchByTitle } from "@/lib/search";
import { extractTomeNumber, mergeDuplicateSeries } from "@/lib/series";

const bodySchema = z.object({
  seriesId: z.string().cuid().optional(),
});

// Re-fetch metadata (and cover) for every volume that has an ISBN, to fix
// missing or wrong data (title, number, author, publisher, summary, cover).
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }

  const volumes = await prisma.volume.findMany({
    where: {
      isbn: { not: null },
      ...(parsed.data.seriesId ? { seriesId: parsed.data.seriesId } : {}),
    },
    include: { series: true },
    orderBy: { acquiredAt: "asc" },
  });
  // Volumes without an ISBN but with a title: refresh them by title search.
  const titleVolumes = await prisma.volume.findMany({
    where: {
      isbn: null,
      title: { not: null },
      ...(parsed.data.seriesId ? { seriesId: parsed.data.seriesId } : {}),
    },
    include: { series: true },
    orderBy: { acquiredAt: "asc" },
  });
  // Nothing to search on (no ISBN, no title).
  const skipped = await prisma.volume.count({
    where: {
      isbn: null,
      title: null,
      ...(parsed.data.seriesId ? { seriesId: parsed.data.seriesId } : {}),
    },
  });

  let updated = 0;
  let failed = 0;
  let byTitle = 0;
  let byTitleFailed = 0;
  for (const volume of volumes) {
    const isbn = volume.isbn as string;
    const metadata = await lookupIsbnWithFansites(isbn);
    const cover = (await probeIsbnCover(isbn)) ?? metadata?.coverUrl ?? null;
    if (!metadata && !cover) {
      failed += 1;
      console.log(`[refresh] isbn=${isbn} -> no data found`);
      continue;
    }
    await prisma.volume.update({
      where: { id: volume.id },
      data: {
        number:
          metadata?.number ?? (metadata ? extractTomeNumber(metadata.title) : volume.number),
        title: metadata?.title ?? volume.title,
        coverUrl: cover ?? volume.coverUrl,
      },
    });
    const series = volume.series;
    await prisma.series.update({
      where: { id: series.id },
      data: {
        title: metadata?.seriesTitle ?? series.title,
        author: metadata?.authors.join(", ") || series.author,
        publisher: metadata?.publisher ?? series.publisher,
        coverUrl: metadata?.coverUrl ?? cover ?? series.coverUrl,
        summary: metadata?.description ?? series.summary,
        totalVolumes: metadata?.totalVolumes ?? series.totalVolumes,
      },
    });
    updated += 1;
    console.log(`[refresh] isbn=${isbn} -> ok (${metadata?.seriesTitle ?? series.title})`);
  }

  for (const volume of titleVolumes) {
    const title = volume.title as string;
    const results = await searchByTitle(title);
    const metadata = results[0] ?? null;
    if (!metadata) {
      byTitleFailed += 1;
      console.log(`[refresh] title="${title}" -> no data found`);
      continue;
    }
    await prisma.volume.update({
      where: { id: volume.id },
      data: {
        number: metadata.number ?? extractTomeNumber(title) ?? volume.number,
        title: metadata.title ?? volume.title,
        coverUrl: metadata.coverUrl ?? volume.coverUrl,
      },
    });
    const series = volume.series;
    await prisma.series.update({
      where: { id: series.id },
      data: {
        title: metadata.seriesTitle ?? series.title,
        author: series.author ?? (metadata.authors.join(", ") || null),
        publisher: series.publisher ?? metadata.publisher,
        coverUrl: series.coverUrl ?? metadata.coverUrl,
        summary: series.summary ?? metadata.description,
        totalVolumes: series.totalVolumes ?? metadata.totalVolumes ?? null,
      },
    });
    byTitle += 1;
    console.log(`[refresh] title="${title}" -> ok (${metadata.seriesTitle ?? metadata.title})`);
  }

  // Series that have no volume with an ISBN at all: refresh by series title.
  const bareSeries = await prisma.series.findMany({
    where: {
      ...(parsed.data.seriesId ? { id: parsed.data.seriesId } : {}),
      volumes: { none: { isbn: { not: null } } },
    },
  });
  let seriesUpdated = 0;
  for (const series of bareSeries) {
    const results = await searchByTitle(series.title);
    const metadata = results.find((result) => result.seriesTitle) ?? results[0] ?? null;
    if (!metadata) {
      console.log(`[refresh] series="${series.title}" -> no data found`);
      continue;
    }
    await prisma.series.update({
      where: { id: series.id },
      data: {
        title: metadata.seriesTitle ?? series.title,
        author: series.author ?? (metadata.authors.join(", ") || null),
        publisher: series.publisher ?? metadata.publisher,
        coverUrl: series.coverUrl ?? metadata.coverUrl,
        summary: series.summary ?? metadata.description,
        totalVolumes: series.totalVolumes ?? metadata.totalVolumes ?? null,
      },
    });
    seriesUpdated += 1;
    console.log(`[refresh] series="${series.title}" -> ok (${metadata.seriesTitle ?? metadata.title})`);
  }

  // A refresh can rewrite series titles to their canonical form, which may
  // reveal duplicates: merge them right away.
  const dedupe = await mergeDuplicateSeries();

  console.log(
    `[refresh] done: scanned=${volumes.length} updated=${updated} failed=${failed} byTitle=${byTitle} byTitleFailed=${byTitleFailed} seriesUpdated=${seriesUpdated} skipped=${skipped} deduped=${dedupe.merged}`,
  );
  return NextResponse.json({
    scanned: volumes.length,
    updated,
    failed,
    byTitle,
    byTitleFailed,
    seriesUpdated,
    skipped,
    deduped: dedupe.merged,
  });
}
