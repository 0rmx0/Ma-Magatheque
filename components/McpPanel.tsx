import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { MCP_RESOURCE_PATH, originFromHeaders } from "@/lib/oauth";
import { MCP_API_KEY_HASH_KEY, MCP_API_KEY_LAST4_KEY } from "@/lib/settings";
import CopyButton from "./CopyButton";
import McpApiKeyManager from "./McpApiKeyManager";

// Server component: shows everything needed to connect an MCP client
// (Claude Desktop, Cursor, VS Code…) to this instance.
export default async function McpPanel() {
  const h = await headers();
  const origin = originFromHeaders(h);
  const mcpUrl = `${origin}${MCP_RESOURCE_PATH}`;
  const hasEnvKey = Boolean(process.env.MCP_API_KEY);
  const [hashSetting, last4Setting] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: MCP_API_KEY_HASH_KEY } }),
    prisma.appSetting.findUnique({ where: { key: MCP_API_KEY_LAST4_KEY } }),
  ]);
  const hasKey = Boolean(hashSetting);
  const last4 = last4Setting?.value ?? null;

  const configOAuth = `{
  "mcpServers": {
    "ma-magatheque": {
      "url": "${mcpUrl}"
    }
  }
}`;
  const configApiKey = `{
  "mcpServers": {
    "ma-magatheque": {
      "url": "${mcpUrl}",
      "headers": { "Authorization": "Bearer <MCP_API_KEY>" }
    }
  }
}`;

  return (
    <div className="panel">
      <h2>Serveur MCP</h2>
      <p className="muted">
        Connectez un client MCP (Claude Desktop, Cursor, VS Code…) à cette instance pour manipuler
        la bibliothèque (lister les séries, chercher un ISBN, ajouter/supprimer un tome…) depuis
        votre assistant.
      </p>
      <div className="form-row">
        <code className="mcp-url">{mcpUrl}</code>
        <CopyButton text={mcpUrl} />
      </div>
      <h3>Connexion OAuth 2.1 (recommandée)</h3>
      <p className="muted">
        Les clients compatibles lancent automatiquement le flux d&apos;autorisation : ajoutez
        simplement l&apos;URL ci-dessus, puis validez la page de consentement qui s&apos;ouvre dans
        votre navigateur (compte Ma Mangathèque requis). Découverte automatique via{" "}
        <code>/.well-known/oauth-protected-resource{MCP_RESOURCE_PATH}</code> et{" "}
        <code>/.well-known/oauth-authorization-server</code> (PKCE, enregistrement dynamique du
        client, refresh tokens).
      </p>
      <pre className="mcp-config">{configOAuth}</pre>
      <h3>Clé statique Bearer (alternative à OAuth)</h3>
      <p className="muted">
        Pour les clients MCP qui ne gèrent pas le flux OAuth : générez une clé Bearer ici, puis
        envoyez-la en en-tête <code>Authorization: Bearer &lt;clé&gt;</code>. La clé est stockée
        uniquement sous forme de hash et n&apos;est affichée qu&apos;une seule fois.
      </p>
      {hasEnvKey && (
        <p className="muted">
          Une clé <code>MCP_API_KEY</code> est également définie dans le <code>.env</code> du
          serveur (sa valeur n&apos;est jamais affichée).
        </p>
      )}
      <McpApiKeyManager initialHasKey={hasKey} initialLast4={last4} hasEnvKey={hasEnvKey} />
      {(hasKey || hasEnvKey) && <pre className="mcp-config">{configApiKey}</pre>}
    </div>
  );
}
