import { NextResponse } from "next/server";
import { z } from "zod";
import { searchByTitle } from "@/lib/search";

const searchSchema = z.object({
  query: z.string().trim().min(2).max(120),
});

// Title-based metadata lookup for manga/series without an ISBN.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = searchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  }
  const results = await searchByTitle(parsed.data.query);
  console.log(`[search] query="${parsed.data.query}" -> ${results.length} result(s)`);
  return NextResponse.json({ results });
}
