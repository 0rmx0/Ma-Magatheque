import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

// Destructive: the client must send the exact confirmation phrase, enforced
// after a double confirmation in the UI.
const deleteLibrarySchema = z.object({
  confirm: z.literal("SUPPRIMER"),
});

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = deleteLibrarySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Confirmation requise : envoyez {\"confirm\":\"SUPPRIMER\"}" },
      { status: 400 },
    );
  }
  const [volumes, series] = await prisma.$transaction([
    prisma.volume.deleteMany({}),
    prisma.series.deleteMany({}),
  ]);
  console.log(`[library] wiped: series=${series.count} volumes=${volumes.count}`);
  return NextResponse.json({ deleted: { series: series.count, volumes: volumes.count } });
}
