import { NextResponse } from "next/server";
import { z } from "zod";
import { refreshMetadata } from "@/lib/metadata";

const bodySchema = z.object({
  seriesId: z.string().cuid().optional(),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
  const result = await refreshMetadata(parsed.data.seriesId);
  return NextResponse.json(result);
}
