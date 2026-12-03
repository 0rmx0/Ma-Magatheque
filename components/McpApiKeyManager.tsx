"use client";

import { useState } from "react";
import CopyButton from "./CopyButton";

type Props = {
  initialHasKey: boolean;
  initialLast4: string | null;
  hasEnvKey: boolean;
};

// Manages the bearer API key for /api/mcp (stored as a SHA-256 hash server-side).
// The plain key is displayed exactly once, right after generation.
export default function McpApiKeyManager({ initialHasKey, initialLast4, hasEnvKey }: Props) {
  const [hasKey, setHasKey] = useState(initialHasKey);
  const [last4, setLast4] = useState<string | null>(initialLast4);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function generate() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/mcp-api-key", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Génération impossible", error: true });
        return;
      }
      setApiKey(data.apiKey);
      setHasKey(true);
      setLast4(data.last4);
      setMessage({
        text: "Nouvelle clé générée (l'ancienne est révoquée). Copiez-la maintenant : elle ne sera plus affichée.",
      });
    } catch {
      setMessage({ text: "Erreur réseau", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!window.confirm("Révoquer la clé Bearer actuelle ? Les clients qui l'utilisent seront déconnectés.")) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/mcp-api-key", { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setMessage({ text: data?.error ?? "Révocation impossible", error: true });
        return;
      }
      setHasKey(false);
      setLast4(null);
      setApiKey(null);
      setMessage({ text: "Clé révoquée." });
    } catch {
      setMessage({ text: "Erreur réseau", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="muted">
        {hasKey
          ? `Une clé Bearer est active (se termine par « ${last4} »).`
          : "Aucune clé Bearer générée depuis les paramètres."}
        {hasEnvKey && " Une clé MCP_API_KEY est aussi définie dans le .env du serveur."}
      </p>
      {apiKey && (
        <div className="danger-confirm" role="alert">
          <div className="danger-confirm-text">
            <strong>Nouvelle clé — affichée une seule fois :</strong>
            <div className="form-row" style={{ marginTop: 8 }}>
              <code className="mcp-url">{apiKey}</code>
              <CopyButton text={apiKey} />
            </div>
            <p className="muted">
              Stockez-la dans votre gestionnaire de mots de passe. Elle n&apos;est conservée que
              sous forme de hash côté serveur.
            </p>
          </div>
        </div>
      )}
      <div className="form-actions">
        <button className="btn" onClick={generate} disabled={busy}>
          {busy ? "Génération…" : hasKey ? "Régénérer la clé Bearer" : "Générer une clé Bearer"}
        </button>
        {hasKey && (
          <button className="btn btn-danger" onClick={revoke} disabled={busy}>
            Révoquer la clé
          </button>
        )}
      </div>
      {message && <p className={`message${message.error ? " error" : ""}`}>{message.text}</p>}
    </div>
  );
}
