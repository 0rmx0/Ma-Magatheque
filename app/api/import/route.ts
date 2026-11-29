import { NextResponse } from "next/server";
import Papa from "papaparse";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeIsbn } from "@/lib/isbn";
import { upsertSeries, extractTomeNumber } from "@/lib/series";
import { parseXlsx, type ImportRow } from "@/lib/xlsx";

const importBodySchema = z.object({
  format: z.enum(["csv", "json", "xlsx"]),
  content: z.string().min(1),
});

function parseCsv(content: string): ImportRow[] {
  const result = Papa.parse<Record<string, string>>(content, {
    header: true,
    delimiter: ";",
    skipEmptyLines: true,
  });
  return result.data
    .map((row) => {
      const rawNumber = row["tome"] ?? row["number"] ?? "";
      const parsedNumber = rawNumber ? Number(rawNumber) : NaN;
      return {
        series: row["série"] ?? row["serie"] ?? row["series"] ?? "",
        author: row["auteur"] ?? row["author"] ?? undefined,
        publisher: row["éditeur"] ?? row["editeur"] ?? row["publisher"] ?? undefined,
        number: Number.isInteger(parsedNumber) && parsedNumber > 0 ? parsedNumber : undefined,
        isbn: row["isbn"] || undefined,
        title: row["titre"] ?? row["title"] ?? undefined,
        coverUrl: row["cover"] ?? row["coverUrl"] ?? undefined,
      };
    })
    .filter((row) => row.series.trim() !== "");
}

function parseJson(content: string): ImportRow[] {
  const parsed: unknown = JSON.parse(content);
  const rows = Array.isArray(parsed) ? parsed : (parsed as { volumes?: unknown[] }).volumes;
  if (!Array.isArray(rows)) {
    throw new Error("Le JSON doit être un tableau ou contenir une clé \"volumes\"");
  }
  return rows.map((row) => {
    const r = row as Record<string, unknown>;
    const rawNumber = r["number"] ?? r["tome"];
    const parsedNumber = typeof rawNumber === "string" ? Number(rawNumber) : rawNumber;
    return {
      series: String(r["series"] ?? r["série"] ?? r["serie"] ?? ""),
      author: (r["author"] ?? r["auteur"]) as string | undefined,
      publisher: (r["publisher"] ?? r["éditeur"] ?? r["editeur"]) as string | undefined,
      number:
        typeof parsedNumber === "number" && Number.isInteger(parsedNumber) && parsedNumber > 0
          ? parsedNumber
          : undefined,
      isbn: r["isbn"] as string | undefined,
      title: (r["title"] ?? r["titre"]) as string | undefined,
      coverUrl: (r["coverUrl"] ?? r["cover"]) as string | undefined,
    };
  }).filter((row) => row.series.trim() !== "");
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = importBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 });
  }

  let rows: ImportRow[];
  try {
    rows =
      parsed.data.format === "csv"
        ? parseCsv(parsed.data.content)
        : parsed.data.format === "json"
          ? parseJson(parsed.data.content)
          : parseXlsx(parsed.data.content);
  } catch {
    return NextResponse.json({ error: "Impossible de parser le fichier" }, { status: 400 });
  }

  let created = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const row of rows) {
    try {
      let isbn: string | null = null;
      if (row.isbn) {
        isbn = normalizeIsbn(row.isbn);
        if (!isbn) {
          errors.push(`ISBN invalide ignoré : ${row.isbn}`);
          skipped += 1;
          continue;
        }
        const duplicate = await prisma.volume.findUnique({ where: { isbn } });
        if (duplicate) {
          skipped += 1;
          continue;
        }
      }

      const series = await upsertSeries({
        title: row.series,
        author: row.author ?? null,
        publisher: row.publisher ?? null,
        coverUrl: row.coverUrl ?? null,
        tags: row.tags ?? null,
        status: row.status ?? null,
      });

      if (!isbn && row.number) {
        const duplicate = await prisma.volume.findFirst({
          where: { seriesId: series.id, number: row.number },
        });
        if (duplicate) {
          skipped += 1;
          continue;
        }
      }

      await prisma.volume.create({
        data: {
          seriesId: series.id,
          number: row.number ?? (row.title ? extractTomeNumber(row.title) : null),
          title: row.title ?? null,
          isbn,
          coverUrl: row.coverUrl ?? null,
          source: "IMPORT",
        },
      });
      created += 1;
    } catch {
      skipped += 1;
      errors.push(`Ligne ignorée : ${row.series} (tome ${row.number ?? "?"})`);
    }
  }

  return NextResponse.json({ created, skipped, errors });
}
