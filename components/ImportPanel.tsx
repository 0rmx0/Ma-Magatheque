"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function formatForFile(name: string): "csv" | "json" | "xlsx" | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv") return "csv";
  if (ext === "json") return "json";
  if (["xlsx", "xls", "xlsm"].includes(ext)) return "xlsx";
  return null;
}

function fileToBase64(file: File): Promise<string> {
  return file.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  });
}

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
      const format = formatForFile(file.name);
      if (!format) {
        setError("Format non supporté : CSV, JSON ou XLSX attendu.");
        return;
      }
      const content = format === "xlsx" ? await fileToBase64(file) : await file.text();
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
        CSV (séparateur « ; », en-têtes : série;auteur;éditeur;tome;isbn;titre;cover), JSON
        (tableau d&apos;objets, ou objet avec une clé <code>volumes</code> ; clés : series,
        author, publisher, number, isbn, title, coverUrl) ou Excel <strong>.xlsx</strong> (liste de
        séries : en-têtes reconnus « TITRE MANGA », « Dernier Numéro » avec les tomes possédés
        (« 1&gt;6 » = tomes 1 à 6, « 1&gt;9-12-13-14 » = 1 à 9 + 12, 13, 14, « 1-2-5 » = tomes 1, 2
        et 5, « Unique » → tome 1), « Auteur », « Illustrateur », « Editeur FR », « Type », « Genre
        », « Thème » (tags), « Continu/Stop » (badge « À continuer » / « Arrêtée ») ; les colonnes
        « Volumes », « Manque » et « FINI » sont ignorées. Chaque série affiche aussi un badge
        « Trous » / « Complète » selon les tomes possédés).
      </p>
      <input type="file" accept=".csv,.json,.xlsx,.xls,.xlsm" onChange={handleFile} disabled={busy} />
      {busy && <p className="muted">Import en cours…</p>}
      {result && <p className="message">{result}</p>}
      {error && <p className="message error">{error}</p>}
    </div>
  );
}
