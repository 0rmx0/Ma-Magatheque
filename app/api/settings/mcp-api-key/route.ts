import { prisma } from "@/lib/db";
import {
  MCP_API_KEY_HASH_KEY,
  MCP_API_KEY_LAST4_KEY,
  generateApiKey,
} from "@/lib/settings";
import { assertSameOrigin, hashToken } from "@/lib/oauth";

// Authenticated (session cookie required by the middleware). Manages the
// bearer API key for /api/mcp. The plain key is returned ONLY by POST (shown
// once); only its SHA-256 hash and last 4 chars are stored.

async function readKeys() {
  const [hash, last4] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: MCP_API_KEY_HASH_KEY } }),
    prisma.appSetting.findUnique({ where: { key: MCP_API_KEY_LAST4_KEY } }),
  ]);
  return { hasKey: Boolean(hash), last4: last4?.value ?? null };
}

export async function GET() {
  const { hasKey, last4 } = await readKeys();
  return Response.json({
    hasKey,
    last4,
    hasEnvKey: Boolean(process.env.MCP_API_KEY),
  });
}

// Create or regenerate: the previous key is revoked.
export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const apiKey = generateApiKey();
  const last4 = apiKey.slice(-4);
  await prisma.$transaction([
    prisma.appSetting.upsert({
      where: { key: MCP_API_KEY_HASH_KEY },
      update: { value: hashToken(apiKey) },
      create: { key: MCP_API_KEY_HASH_KEY, value: hashToken(apiKey) },
    }),
    prisma.appSetting.upsert({
      where: { key: MCP_API_KEY_LAST4_KEY },
      update: { value: last4 },
      create: { key: MCP_API_KEY_LAST4_KEY, value: last4 },
    }),
  ]);
  return Response.json({ apiKey, last4, hasEnvKey: Boolean(process.env.MCP_API_KEY) });
}

export async function DELETE(req: Request) {
  if (!assertSameOrigin(req)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  await prisma.$transaction([
    prisma.appSetting.deleteMany({ where: { key: MCP_API_KEY_HASH_KEY } }),
    prisma.appSetting.deleteMany({ where: { key: MCP_API_KEY_LAST4_KEY } }),
  ]);
  return Response.json({ hasKey: false, hasEnvKey: Boolean(process.env.MCP_API_KEY) });
}
