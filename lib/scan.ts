import { Prisma, type Series, type Volume } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizeIsbn, probeIsbnCover } from "@/lib/isbn";
import { lookupIsbnWithFansites } from "@/lib/search";
import { upsertSeries, extractTomeNumber } from "@/lib/series";

export type ScanResult =
  | { ok: true; series: Series; volume: Volume & { series: Series } }
  | { ok: false; status: number; error: string; volume?: Volume & { series: Series } };

// Log every scan attempt (with the ISBN) so failures are diagnosable in journalctl.
function logScan(isbn: string | null, outcome: string) {
  console.log(`[scan] isbn=${isbn ?? "?"} -> ${outcome}`);
}

export async function scanIsbn(rawIsbn: string, seriesId?: string): Promise<ScanResult> {
  const isbn = normalizeIsbn(rawIsbn);
  if (!isbn) {
    logScan(rawIsbn, "400 bad-checksum");
    return { ok: false, status: 400, error: "ISBN invalide (somme de contrôle)" };
  }

  // Book EAN-13 codes always use the 978/979 Bookland prefix.
  if (!/^97[89]/.test(isbn)) {
    logScan(isbn, "404 not-a-book-ean");
    return {
      ok: false,
      status: 404,
      error: `Ce code-barres (${isbn}) n'est pas un ISBN de livre (préfixe 978/979 attendu).`,
    };
  }

  const existing = await prisma.volume.findUnique({
    where: { isbn },
    include: { series: true },
  });
  if (existing) {
    logScan(isbn, `409 duplicate (${existing.series.title})`);
    return {
      ok: false,
      status: 409,
      error: `Ce tome est déjà dans la bibliothèque : ${existing.series.title}`,
      volume: existing,
    };
  }

  // When seriesId is given, the scanned volume is attached to that series even
  // if no metadata is found for the ISBN.
  const targetSeries = seriesId
    ? await prisma.series.findUnique({ where: { id: seriesId } })
    : null;
  if (seriesId && !targetSeries) {
    logScan(isbn, "404 unknown-series");
    return { ok: false, status: 404, error: "Série introuvable" };
  }

  const metadata = await lookupIsbnWithFansites(isbn);

  // Per-volume cover from OpenLibrary by ISBN when available, else series cover.
  const volumeCover = (await probeIsbnCover(isbn)) ?? metadata?.coverUrl ?? null;

  let series: Series;
  if (targetSeries) {
    series = await prisma.series.update({
      where: { id: targetSeries.id },
      data: {
        author: targetSeries.author ?? (metadata?.authors.join(", ") || null),
        publisher: targetSeries.publisher ?? metadata?.publisher ?? null,
        coverUrl: targetSeries.coverUrl ?? metadata?.coverUrl ?? volumeCover,
        summary: targetSeries.summary ?? metadata?.description ?? null,
        totalVolumes: targetSeries.totalVolumes ?? metadata?.totalVolumes ?? null,
      },
    });
  } else {
    if (!metadata) {
      logScan(isbn, "404 no-metadata");
      return {
        ok: false,
        status: 404,
        error: `Aucune métadonnée trouvée pour l'ISBN ${isbn}.`,
      };
    }
    series = await upsertSeries({
      title: metadata.seriesTitle ?? metadata.title,
      author: metadata.authors.join(", ") || null,
      publisher: metadata.publisher,
      coverUrl: metadata.coverUrl ?? volumeCover,
      summary: metadata.description,
      totalVolumes: metadata.totalVolumes ?? null,
    });
  }

  let volume: Volume & { series: Series };
  try {
    volume = await prisma.volume.create({
      data: {
        seriesId: series.id,
        isbn,
        number: metadata?.number ?? (metadata ? extractTomeNumber(metadata.title) : null),
        title: metadata?.title ?? null,
        coverUrl: volumeCover,
        source: "SCAN",
      },
      include: { series: true },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      logScan(isbn, `409 duplicate-race (${series.title})`);
      return {
        ok: false,
        status: 409,
        error: `Ce tome est déjà dans la bibliothèque : ${series.title}`,
      };
    }
    throw err;
  }

  logScan(isbn, `201 added T${volume.number ?? "?"} to ${series.title}`);
  return { ok: true, series, volume };
}
