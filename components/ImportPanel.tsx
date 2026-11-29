"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ImportPanel() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const format = file.name.toLowerCase().endsWith(".csv") ? "csv" : "json";
      const content = await file.text();
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, content }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Import impossible");
        return;
      }
      setResult(`${data.created} tome(s) ajouté(s), ${data.skipped} ignoré(s).`);
      if (data.created > 0) router.refresh();
    } catch {
      setError("Erreur réseau pendant l'import");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  return (
    <div className="panel">
      <h2>Import de fichier</h2>
      <p className="muted">
        CSV (séparateur « ; », en-têtes : série;auteur;éditeur;tome;isbn;titre;cover) ou JSON
        (tableau d&apos;objets, ou objet avec une clé <code>volumes</code> ; clés : series,
        author, publisher, number, isbn, title, coverUrl).
      </p>
      <input type="file" accept=".csv,.json" onChange={handleFile} disabled={busy} />
      {busy && <p className="muted">Import en cours…</p>}
      {result && <p className="message">{result}</p>}
      {error && <p className="message error">{error}</p>}
    </div>
  );
}
