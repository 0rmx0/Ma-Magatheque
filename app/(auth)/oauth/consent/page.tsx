import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  MCP_RESOURCE_PATH,
  isValidCodeChallenge,
  isValidScope,
  sameResource,
} from "@/lib/oauth";

const PARAM_KEYS = [
  "client_id",
  "redirect_uri",
  "response_type",
  "code_challenge",
  "state",
  "scope",
  "resource",
] as const;

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  const clientId = get("client_id") ?? "";
  const redirectUri = get("redirect_uri") ?? "";
  const codeChallenge = get("code_challenge") ?? "";
  const scope = get("scope");
  const resource = get("resource");

  const user = await getSessionUser();
  if (!user) {
    const qs = new URLSearchParams();
    for (const k of PARAM_KEYS) if (get(k)) qs.set(k, get(k) as string);
    redirect(`/login?redirect=${encodeURIComponent(`/oauth/consent?${qs}`)}`);
  }

  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const expectedResource = `${proto}://${host}${MCP_RESOURCE_PATH}`;

  const client = await prisma.oAuthClient.findUnique({ where: { clientId } });
  const invalid =
    !client ||
    !client.redirectUris.includes(redirectUri) ||
    !isValidCodeChallenge(codeChallenge) ||
    !isValidScope(scope) ||
    (resource !== null && !sameResource(resource, expectedResource));

  if (invalid) {
    return (
      <div className="panel auth-panel">
        <h2>Demande invalide</h2>
        <p className="message error">
          La demande d&apos;autorisation est invalide (client inconnu, redirect_uri non
          enregistrée ou défi PKCE invalide).
        </p>
        <p className="muted auth-alt">
          <Link href="/">Retour à l&apos;accueil</Link>
        </p>
      </div>
    );
  }

  const hidden = PARAM_KEYS.filter((k) => get(k)).map((k) => (
    <input key={k} type="hidden" name={k} value={get(k) as string} />
  ));

  const isCimd = /^https?:\/\//.test(client!.clientId);

  return (
    <div className="panel auth-panel">
      <h2>Autoriser l&apos;accès</h2>
      {isCimd && (
        <p className="message error">
          Ce client s&apos;identifie par une URL de métadonnées (CIMD) :{" "}
          <code>{client!.clientId}</code>. Vérifiez que ce domaine est bien celui du client attendu
          avant d&apos;autoriser.
        </p>
      )}
      <p className="muted">
        <strong>{client!.name ?? client!.clientId}</strong> demande l&apos;accès à votre
        bibliothèque Ma Mangathèque via le serveur MCP
        {resource ? (
          <>
            {" "}
            (<code>{resource}</code>)
          </>
        ) : null}
        {scope ? (
          <>
            {" "}
            avec le scope <code>{scope}</code>
          </>
        ) : null}
        , en tant que <strong>{user.email}</strong>.
      </p>
      <form method="POST" action="/oauth/authorize">
        {hidden}
        <div className="form-actions">
          <button className="btn btn-primary" type="submit">
            Autoriser
          </button>
        </div>
      </form>
      <form method="POST" action="/oauth/authorize">
        {hidden}
        <input type="hidden" name="deny" value="1" />
        <div className="form-actions">
          <button className="btn" type="submit">
            Refuser
          </button>
        </div>
      </form>
    </div>
  );
}
