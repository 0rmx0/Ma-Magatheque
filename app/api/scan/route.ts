import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizeIsbn, probeIsbnCover } from "@/lib/isbn";
import { lookupIsbnWithFansites } from "@/lib/search";
import { upsertSeries, extractTomeNumber } from "@/lib/series";

const scanSchema = z.object({
  isbn: z.string().min(8).max(17),
  seriesId: z.string().cuid().optional(),
});

// Log every scan attempt (with the ISBN) so failures are diagnosable in journalctl.
function logScan(isbn: string | null, outcome: string) {
  console.log(`[scan] isbn=${isbn ?? "?"} -> ${outcome}`);
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = scanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Code scanné invalide" }, { status: 400 });
  }

  const isbn = normalizeIsbn(parsed.data.isbn);
  if (!isbn) {
    logScan(parsed.data.isbn, "400 bad-checksum");
    return NextResponse.json({ error: "ISBN invalide (somme de contrôle)" }, { status: 400 });
  }

  // Book EAN-13 codes always use the 978/979 Bookland prefix.
  if (!/^97[89]/.test(isbn)) {
    logScan(isbn, "404 not-a-book-ean");
    return NextResponse.json(
      { error: `Ce code-barres (${isbn}) n'est pas un ISBN de livre (préfixe 978/979 attendu).` },
      { status: 404 },
    );
  }

  const existing = await prisma.volume.findUnique({
    where: { isbn },
    include: { series: true },
  });
  if (existing) {
    logScan(isbn, `409 duplicate (${existing.series.title})`);
    return NextResponse.json(
      {
        error: `Ce tome est déjà dans la bibliothèque : ${existing.series.title}`,
        volume: existing,
      },
      { status: 409 },
    );
  }

  // When seriesId is given, the scanned volume is attached to that series even
  // if no metadata is found for the ISBN.
  const targetSeries = parsed.data.seriesId
    ? await prisma.series.findUnique({ where: { id: parsed.data.seriesId } })
    : null;
  if (parsed.data.seriesId && !targetSeries) {
    logScan(isbn, "404 unknown-series");
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }

  const metadata = await lookupIsbnWithFansites(isbn);

  // Per-volume cover from OpenLibrary by ISBN when available, else series cover.
  const volumeCover = (await probeIsbnCover(isbn)) ?? metadata?.coverUrl ?? null;

  let series;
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
      return NextResponse.json(
        { error: `Aucune métadonnée trouvée pour l'ISBN ${isbn}.` },
        { status: 404 },
      );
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

  let volume;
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
      return NextResponse.json(
        { error: `Ce tome est déjà dans la bibliothèque : ${series.title}` },
        { status: 409 },
      );
    }
    throw err;
  }

  logScan(isbn, `201 added T${volume.number ?? "?"} to ${series.title}`);
  return NextResponse.json({ series, volume }, { status: 201 });
}
