import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeIsbn } from "@/lib/isbn";

type RouteContext = { params: Promise<{ id: string }> };

const addVolumeSchema = z.object({
  number: z.coerce.number().int().positive().optional(),
  title: z.string().optional(),
  isbn: z.string().optional(),
  coverUrl: z.string().url().optional().or(z.literal("")),
});

export async function POST(req: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = addVolumeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const series = await prisma.series.findUnique({ where: { id } });
  if (!series) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }

  let isbn: string | null = null;
  if (parsed.data.isbn) {
    isbn = normalizeIsbn(parsed.data.isbn);
    if (!isbn) {
      return NextResponse.json({ error: "ISBN invalide" }, { status: 400 });
    }
    const duplicate = await prisma.volume.findUnique({ where: { isbn } });
    if (duplicate) {
      return NextResponse.json(
        { error: "Un tome avec cet ISBN existe déjà dans la bibliothèque" },
        { status: 409 },
      );
    }
  }

  const volume = await prisma.volume.create({
    data: {
      seriesId: id,
      number: parsed.data.number ?? null,
      title: parsed.data.title || null,
      isbn,
      coverUrl: parsed.data.coverUrl || null,
      source: "MANUAL",
    },
  });
  return NextResponse.json({ volume }, { status: 201 });
}
