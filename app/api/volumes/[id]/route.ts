import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: RouteContext) {
  const { id } = await params;
  const existing = await prisma.volume.findUnique({
    where: { id },
    select: { id: true, seriesId: true, number: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Tome introuvable" }, { status: 404 });
  }
  await prisma.volume.delete({ where: { id } });
  console.log(
    `[volume] deleted id=${id} series=${existing.seriesId} number=${existing.number ?? "?"}`,
  );
  return NextResponse.json({ deleted: id, seriesId: existing.seriesId });
}
