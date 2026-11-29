"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ImportPanel from "./ImportPanel";

// Spinner icon drawn in VectorCraft (design/icons-refresh.svg), rotation
// prototyped in EffectCraft (design/refresh-anim.ecproj), animated in CSS.
function SpinnerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="spin-icon" aria-hidden="true">
      <path
        d="M12 2 A10 10 0 1 1 2 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function SettingsPanel({ version }: { version: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  async function refreshMetadata() {
    setBusy(true);
    setRefreshing(true);
    setMessage(null);
    try {
      const res = await fetch("/api/metadata/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Échec du rafraîchissement", error: true });
        return;
      }
      setMessage({
        text: `Métadonnées rafraîchies : ${data.updated}/${data.scanned} tome(s) mis à jour, ${data.failed} sans données trouvées, ${data.skipped} sans ISBN.`,
      });
      router.refresh();
    } catch {
      setMessage({ text: "Erreur réseau pendant le rafraîchissement", error: true });
    } finally {
      setBusy(false);
      setRefreshing(false);
    }
  }

  async function downloadBackup() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/backup");
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setMessage({ text: data?.error ?? "Échec de la sauvegarde", error: true });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `mangatheque-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage({ text: "Sauvegarde téléchargée." });
    } catch {
      setMessage({ text: "Erreur réseau pendant la sauvegarde", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    if (
      !window.confirm(
        "Restaurer cette sauvegarde ? Toute la bibliothèque actuelle sera remplacée.",
      )
    ) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const text = await file.text();
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Restauration impossible", error: true });
        return;
      }
      setMessage({
        text: `Sauvegarde restaurée : ${data.series} série(s), ${data.volumes} tome(s).`,
      });
      router.refresh();
    } catch {
      setMessage({ text: "Erreur réseau pendant la restauration", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="panel">
        <h2>Paramètres</h2>
        <p className="muted">Ma Mangathèque — version {version}</p>
        <p className="muted">
          Sauvegarde toute la bibliothèque (séries, tomes, tags) dans un fichier JSON, ou restaure
          une sauvegarde précédente.
        </p>
        <div className="form-row">
          <button className="btn btn-primary" onClick={downloadBackup} disabled={busy}>
            Télécharger une sauvegarde
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            Restaurer une sauvegarde…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) restore(file);
              event.target.value = "";
            }}
          />
        </div>
        {message && <p className={`message${message.error ? " error" : ""}`}>{message.text}</p>}
        <h2 style={{ marginTop: 16 }}>Métadonnées</h2>
        <p className="muted">
          Re-interroge les sources (BnF, Sudoc, Google Books, OpenLibrary) pour chaque tome avec
          un ISBN afin de corriger ou compléter les données (titre, n° de tome, auteur, éditeur,
          résumé, couverture).
        </p>
        <button className="btn" onClick={refreshMetadata} disabled={busy}>
          {refreshing && <SpinnerIcon />}
          {refreshing ? "Rafraîchissement en cours…" : "Rafraîchir les métadonnées"}
        </button>
      </div>
      <ImportPanel />
    </>
  );
}
