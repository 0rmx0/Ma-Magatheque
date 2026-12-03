"use client";

import { useState } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Une erreur est survenue");
        return;
      }
      setDone(true);
      if (data.devResetUrl) setDevResetUrl(data.devResetUrl);
    } catch {
      setError("Erreur réseau");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel auth-panel">
      <h2>Mot de passe oublié</h2>
      {done ? (
        <>
          <p className="message">
            Si un compte existe avec cet e-mail, un lien de réinitialisation vient d&apos;être
            envoyé.
          </p>
          {devResetUrl && (
            <p className="muted">
              Mode développement (aucun e-mail envoyé) :{" "}
              <Link href={devResetUrl.replace(/^https?:\/\/[^/]+/, "")}>{devResetUrl}</Link>
            </p>
          )}
          <p className="muted auth-alt">
            <Link href="/login">Retour à la connexion</Link>
          </p>
        </>
      ) : (
        <form onSubmit={submit}>
          <p className="muted">
            Indiquez l&apos;e-mail de votre compte : un lien de réinitialisation vous sera
            envoyé.
          </p>
          <div className="field">
            <label htmlFor="forgot-email">E-mail</label>
            <input
              id="forgot-email"
              className="input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={busy || !email}>
              {busy ? "Envoi…" : "Envoyer le lien"}
            </button>
          </div>
          <p className="muted auth-alt">
            <Link href="/login">Retour à la connexion</Link>
          </p>
          {error && <p className="message error">{error}</p>}
        </form>
      )}
    </div>
  );
}
