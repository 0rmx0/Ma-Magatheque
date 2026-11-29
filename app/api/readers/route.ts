import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

const createReaderSchema = z.object({
  name: z.string().trim().min(1).max(40),
});

export async function GET() {
  const readers = await prisma.reader.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { series: true } } },
  });
  return NextResponse.json({ readers });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = createReaderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Nom invalide", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  try {
    const reader = await prisma.reader.create({ data: { name: parsed.data.name } });
    console.log(`[reader] created "${reader.name}" (${reader.id})`);
    return NextResponse.json({ reader }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "Ce lecteur existe déjà" }, { status: 409 });
    }
    throw err;
  }
}
