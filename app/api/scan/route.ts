import { NextResponse } from "next/server";
import { z } from "zod";
import { scanIsbn } from "@/lib/scan";

const scanSchema = z.object({
  isbn: z.string().min(8).max(17),
  seriesId: z.string().cuid().optional(),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = scanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Code scanné invalide" }, { status: 400 });
  }

  const result = await scanIsbn(parsed.data.isbn, parsed.data.seriesId);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, ...(result.volume ? { volume: result.volume } : {}) },
      { status: result.status },
    );
  }
  return NextResponse.json({ series: result.series, volume: result.volume }, { status: 201 });
}
