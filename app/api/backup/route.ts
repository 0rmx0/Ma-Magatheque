import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeIsbn } from "@/lib/isbn";
import { normalizeTags } from "@/lib/series";

const backupVolumeSchema = z.object({
  number: z.number().int().positive().nullish(),
  title: z.string().nullish(),
  isbn: z.string().nullish(),
  coverUrl: z.string().nullish(),
  source: z.enum(["MANUAL", "SCAN", "IMPORT"]).nullish(),
  acquiredAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), "date invalide")
    .nullish(),
});

const backupSeriesSchema = z.object({
  title: z.string().min(1),
  author: z.string().nullish(),
  publisher: z.string().nullish(),
  coverUrl: z.string().nullish(),
  summary: z.string().nullish(),
  tags: z.array(z.string()).max(20).nullish(),
  status: z.enum(["CONTINU", "STOP"]).nullish(),
  totalVolumes: z.number().int().positive().nullish(),
  complete: z.boolean().nullish(),
  volumes: z.array(backupVolumeSchema).nullish(),
});

const backupSchema = z.object({
  series: z.array(backupSeriesSchema),
});

export async function GET() {
  const series = await prisma.series.findMany({
    include: { volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] } },
    orderBy: { title: "asc" },
  });
  const backup = {
    app: "ma-magatheque",
    version: 1,
    exportedAt: new Date().toISOString(),
    series: series.map((s) => ({
      title: s.title,
      author: s.author,
      publisher: s.publisher,
      coverUrl: s.coverUrl,
      summary: s.summary,
      tags: s.tags,
      status: s.status,
      totalVolumes: s.totalVolumes,
      complete: s.complete,
      volumes: s.volumes.map((v) => ({
        number: v.number,
        title: v.title,
        isbn: v.isbn,
        coverUrl: v.coverUrl,
        source: v.source,
        acquiredAt: v.acquiredAt.toISOString(),
      })),
    })),
  };
  const filename = `mangatheque-backup-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = backupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Fichier de sauvegarde invalide", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const seenIsbns = new Set<string>();
  let volumeCount = 0;
  for (const series of parsed.data.series) {
    for (const volume of series.volumes ?? []) {
      volumeCount += 1;
      if (!volume.isbn) continue;
      const isbn = normalizeIsbn(volume.isbn);
      if (!isbn) {
        return NextResponse.json(
          { error: `ISBN invalide dans la sauvegarde : ${volume.isbn}` },
          { status: 400 },
        );
      }
      if (seenIsbns.has(isbn)) {
        return NextResponse.json(
          { error: `ISBN en double dans la sauvegarde : ${isbn}` },
          { status: 409 },
        );
      }
      seenIsbns.add(isbn);
      volume.isbn = isbn;
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.volume.deleteMany({});
    await tx.series.deleteMany({});
    for (const series of parsed.data.series) {
      await tx.series.create({
        data: {
          title: series.title.trim(),
          author: series.author || null,
          publisher: series.publisher || null,
          coverUrl: series.coverUrl || null,
          summary: series.summary || null,
          tags: normalizeTags(series.tags ?? []),
          status: series.status ?? null,
          totalVolumes: series.totalVolumes ?? null,
          complete: series.complete ?? false,
          volumes: {
            create: (series.volumes ?? []).map((v) => ({
              number: v.number ?? null,
              title: v.title || null,
              isbn: v.isbn || null,
              coverUrl: v.coverUrl || null,
              source: v.source ?? "MANUAL",
              acquiredAt: v.acquiredAt ? new Date(v.acquiredAt) : undefined,
            })),
          },
        },
      });
    }
    return { series: parsed.data.series.length, volumes: volumeCount };
  });

  return NextResponse.json({ ok: true, ...result });
}
