import { headers } from "next/headers";
import { MCP_RESOURCE_PATH, originFromHeaders } from "@/lib/oauth";
import CopyButton from "./CopyButton";

// Server component: shows everything needed to connect an MCP client
// (Claude Desktop, Cursor, VS Code…) to this instance.
export default async function McpPanel() {
  const h = await headers();
  const origin = originFromHeaders(h);
  const mcpUrl = `${origin}${MCP_RESOURCE_PATH}`;
  const hasApiKey = Boolean(process.env.MCP_API_KEY);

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
      <h3>Clé statique (alternative)</h3>
      <p className="muted">
        {hasApiKey
          ? "Une clé statique MCP_API_KEY est configurée sur ce serveur (définie dans le .env, jamais affichée ici) : les clients qui ne gèrent pas OAuth peuvent l&apos;envoyer en bearer."
          : "Aucune clé statique MCP_API_KEY n'est configurée : utilisez le flux OAuth ci-dessus, ou définissez MCP_API_KEY dans le .env du serveur pour les clients sans OAuth."}
      </p>
      {hasApiKey && <pre className="mcp-config">{configApiKey}</pre>}
    </div>
  );
}
