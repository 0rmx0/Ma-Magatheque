import { NextResponse } from "next/server";
import { z } from "zod";
import { runImport } from "@/lib/import";

const importBodySchema = z.object({
  format: z.enum(["csv", "json", "xlsx"]),
  content: z.string().min(1),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = importBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 });
  }

  try {
    const result = await runImport(parsed.data.format, parsed.data.content);
    console.log(
      `[import] format=${parsed.data.format} created=${result.created} skipped=${result.skipped}`,
    );
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Impossible de parser le fichier" }, { status: 400 });
  }
}
