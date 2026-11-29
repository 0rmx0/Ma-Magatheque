import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  const { id } = await params;
  const series = await prisma.series.findUnique({
    where: { id },
    include: { volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] } },
  });
  if (!series) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  return NextResponse.json({ series });
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  const { id } = await params;
  const existing = await prisma.series.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  await prisma.series.delete({ where: { id } });
  return NextResponse.json({ deleted: id });
}
