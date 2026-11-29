import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { lookupIsbn, probeIsbnCover } from "@/lib/isbn";
import { extractTomeNumber } from "@/lib/series";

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
  const skipped = await prisma.volume.count({
    where: {
      isbn: null,
      ...(parsed.data.seriesId ? { seriesId: parsed.data.seriesId } : {}),
    },
  });

  let updated = 0;
  let failed = 0;
  for (const volume of volumes) {
    const isbn = volume.isbn as string;
    const metadata = await lookupIsbn(isbn);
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
      },
    });
    updated += 1;
    console.log(`[refresh] isbn=${isbn} -> ok (${metadata?.seriesTitle ?? series.title})`);
  }

  console.log(`[refresh] done: scanned=${volumes.length} updated=${updated} failed=${failed} skipped=${skipped}`);
  return NextResponse.json({ scanned: volumes.length, updated, failed, skipped });
}
