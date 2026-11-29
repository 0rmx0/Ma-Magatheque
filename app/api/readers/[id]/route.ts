import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

const renameReaderSchema = z.object({
  name: z.string().trim().min(1).max(40),
});

export async function PATCH(req: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = renameReaderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Nom invalide", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  try {
    const reader = await prisma.reader.update({
      where: { id },
      data: { name: parsed.data.name },
    });
    console.log(`[reader] renamed ${id} -> "${reader.name}"`);
    return NextResponse.json({ reader });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2025") {
        return NextResponse.json({ error: "Lecteur introuvable" }, { status: 404 });
      }
      if (err.code === "P2002") {
        return NextResponse.json({ error: "Ce lecteur existe déjà" }, { status: 409 });
      }
    }
    throw err;
  }
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  const { id } = await params;
  try {
    const reader = await prisma.reader.delete({ where: { id } });
    console.log(`[reader] deleted "${reader.name}" (${id})`);
    return NextResponse.json({ deleted: id });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
      return NextResponse.json({ error: "Lecteur introuvable" }, { status: 404 });
    }
    throw err;
  }
}
