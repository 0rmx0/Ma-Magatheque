import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp/server";
import { isMcpRequestAuthorized } from "@/lib/mcp/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unauthorized(): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32001, message: "Unauthorized: jeton MCP_API_KEY manquant ou invalide" },
    }),
    {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": 'Bearer realm="mcp"',
      },
    },
  );
}

// Stateless mode: one server + transport per request (no session id), which
// suits a Next.js route handler. The transport is closed once the response
// stream has been fully consumed.
async function handle(req: Request): Promise<Response> {
  if (!isMcpRequestAuthorized(req)) return unauthorized();

  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  await server.connect(transport);

  const res = await transport.handleRequest(req);
  if (!res.body) {
    await transport.close().catch(() => undefined);
    return res;
  }

  const reader = res.body.getReader();
  const cleanup = () => {
    void transport.close().catch(() => undefined);
  };
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        cleanup();
        return;
      }
      controller.enqueue(value);
    },
    async cancel() {
      await reader.cancel().catch(() => undefined);
      cleanup();
    },
  });
  return new Response(stream, res);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
