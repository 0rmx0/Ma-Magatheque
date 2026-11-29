"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Reader } from "@prisma/client";
import FeedbackToast, { type Toast } from "./FeedbackToast";

export default function SeriesReadersEditor({
  seriesId,
  title,
  allReaders,
  assigned,
}: {
  seriesId: string;
  title: string;
  allReaders: Reader[];
  assigned: Reader[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const assignedIds = new Set(assigned.map((r) => r.id));

  async function toggle(reader: Reader) {
    const next = assignedIds.has(reader.id)
      ? assigned.filter((r) => r.id !== reader.id)
      : [...assigned, reader];
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${seriesId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readers: next.map((r) => r.id) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Mise à jour impossible" });
        return;
      }
      setToast({
        kind: "success",
        text: assignedIds.has(reader.id)
          ? `« ${reader.name} » retiré de « ${title} ».`
          : `« ${reader.name} » ajouté à « ${title} ».`,
      });
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  if (allReaders.length === 0) {
    return (
      <p className="muted">
        Aucun lecteur défini. Ajoutez des lecteurs dans{" "}
        <a href="/parametres">Paramètres</a>.
      </p>
    );
  }

  return (
    <div className="panel">
      <h2>Lecteurs</h2>
      <div className="chips">
        {allReaders.map((reader) => (
          <button
            key={reader.id}
            type="button"
            className={`chip chip-reader chip-filter${assignedIds.has(reader.id) ? " active" : ""}`}
            onClick={() => toggle(reader)}
            disabled={busy}
            aria-pressed={assignedIds.has(reader.id)}
          >
            {reader.name}
          </button>
        ))}
      </div>
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
