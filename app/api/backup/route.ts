import { NextResponse } from "next/server";
import { backupSchema, buildBackup, restoreBackup } from "@/lib/backup";

export async function GET() {
  const backup = await buildBackup();
  const filename = `mangatheque-backup-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = backupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Fichier de sauvegarde invalide", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  try {
    const result = await restoreBackup(parsed.data);
    console.log(`[backup] restored: series=${result.series} volumes=${result.volumes}`);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Restauration impossible";
    if (message.startsWith("ISBN invalide")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    if (message.startsWith("ISBN en double")) {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    throw err;
  }
}
