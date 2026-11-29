import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeIsbn, lookupIsbn, probeIsbnCover } from "@/lib/isbn";
import { searchByTitle } from "@/lib/search";

const searchSchema = z
  .object({
    query: z.string().trim().min(2).max(120).optional(),
    isbn: z.string().min(8).max(17).optional(),
  })
  .refine((body) => body.query || body.isbn, {
    message: "Indiquez « query » (titre) ou « isbn ».",
  });

// Title-based metadata lookup for manga/series without an ISBN, or ISBN-based
// lookup (same read-only result as the MCP search_isbn tool) when « isbn » is
// given: nothing is added to the library.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = searchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Requête invalide", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (parsed.data.isbn) {
    const isbn = normalizeIsbn(parsed.data.isbn);
    if (!isbn) {
      return NextResponse.json({ error: "ISBN invalide (somme de contrôle)." }, { status: 400 });
    }
    const owned = await prisma.volume.findUnique({
      where: { isbn },
      include: { series: true },
    });
    const metadata = await lookupIsbn(isbn);
    const cover = (await probeIsbnCover(isbn)) ?? metadata?.coverUrl ?? null;
    console.log(`[search] isbn=${isbn} -> ${metadata ? "found" : "no metadata"}`);
    if (!metadata) {
      return NextResponse.json(
        { error: `Aucune métadonnée trouvée pour l'ISBN ${isbn}.` },
        { status: 404 },
      );
    }
    return NextResponse.json({
      isbn,
      alreadyOwned: owned ? { seriesId: owned.seriesId, seriesTitle: owned.series.title } : false,
      metadata: { ...metadata, coverUrl: cover },
    });
  }

  const results = await searchByTitle(parsed.data.query as string);
  console.log(`[search] query="${parsed.data.query}" -> ${results.length} result(s)`);
  return NextResponse.json({ results });
}
