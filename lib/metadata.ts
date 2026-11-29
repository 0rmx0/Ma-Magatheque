import { prisma } from "@/lib/db";
import { probeIsbnCover } from "@/lib/isbn";
import { lookupIsbnWithFansites, searchByTitle } from "@/lib/search";
import { extractTomeNumber, mergeDuplicateSeries } from "@/lib/series";

export type RefreshResult = {
  scanned: number;
  updated: number;
  failed: number;
  byTitle: number;
  byTitleFailed: number;
  seriesUpdated: number;
  skipped: number;
  deduped: number;
};

// Shared by POST /api/metadata/refresh and the MCP refresh_metadata tool.
// Re-fetch metadata (and cover) for every volume that has an ISBN, to fix
// missing or wrong data (title, number, author, publisher, summary, cover).
export async function refreshMetadata(seriesId?: string): Promise<RefreshResult> {
  const volumes = await prisma.volume.findMany({
    where: {
      isbn: { not: null },
      ...(seriesId ? { seriesId } : {}),
    },
    include: { series: true },
    orderBy: { acquiredAt: "asc" },
  });
  // Volumes without an ISBN but with a title: refresh them by title search.
  const titleVolumes = await prisma.volume.findMany({
    where: {
      isbn: null,
      title: { not: null },
      ...(seriesId ? { seriesId } : {}),
    },
    include: { series: true },
    orderBy: { acquiredAt: "asc" },
  });
  // Nothing to search on (no ISBN, no title).
  const skipped = await prisma.volume.count({
    where: {
      isbn: null,
      title: null,
      ...(seriesId ? { seriesId } : {}),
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
      ...(seriesId ? { id: seriesId } : {}),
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
  return {
    scanned: volumes.length,
    updated,
    failed,
    byTitle,
    byTitleFailed,
    seriesUpdated,
    skipped,
    deduped: dedupe.merged,
  };
}
