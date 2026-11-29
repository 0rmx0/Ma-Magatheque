"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Reader } from "@prisma/client";
import FeedbackToast, { type Toast } from "./FeedbackToast";

type ReaderWithCount = Reader & { _count: { series: number } };

export default function ReadersPanel({ readers }: { readers: ReaderWithCount[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(null);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/readers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Ajout impossible" });
        return;
      }
      setToast({ kind: "success", text: `Lecteur « ${data.reader.name} » ajouté.` });
      setName("");
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  async function remove(reader: ReaderWithCount) {
    if (
      !window.confirm(
        `Supprimer le lecteur « ${reader.name} » ? Il sera retiré de ses ${reader._count.series} série(s).`,
      )
    ) {
      return;
    }
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/readers/${reader.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Suppression impossible" });
        return;
      }
      setToast({ kind: "success", text: `Lecteur « ${reader.name} » supprimé.` });
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h2>Lecteurs</h2>
      <p className="muted">
        Les lecteurs peuvent être affectés à chaque série (page de la série) et servent de filtre
        sur l'accueil.
      </p>
      <form className="tag-form" onSubmit={add}>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nouveau lecteur…"
          aria-label="Nouveau lecteur"
        />
        <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
          Ajouter
        </button>
      </form>
      {readers.length > 0 && (
        <div className="chips" style={{ marginTop: 12 }}>
          {readers.map((reader) => (
            <span key={reader.id} className="chip chip-reader">
              {reader.name}
              {reader._count.series > 0 && (
                <span className="muted"> · {reader._count.series} série(s)</span>
              )}
              <button
                type="button"
                className="chip-remove"
                onClick={() => remove(reader)}
                disabled={busy}
                aria-label={`Supprimer ${reader.name}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
