"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SeriesStatus } from "@prisma/client";
import FeedbackToast, { type Toast } from "./FeedbackToast";

const LABELS: Record<SeriesStatus, string> = {
  CONTINU: "À continuer",
  STOP: "Arrêtée",
};

export default function SeriesStatusButtons({
  seriesId,
  title,
  status,
}: {
  seriesId: string;
  title: string;
  status: SeriesStatus | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(null);

  async function setStatus(next: SeriesStatus | null) {
    if (next === status) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${seriesId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Mise à jour impossible" });
        return;
      }
      setToast({
        kind: "success",
        text:
          next === null
            ? `Statut retiré pour « ${title} ».`
            : `« ${title} » marquée « ${LABELS[next]} ».`,
      });
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="status-btns" role="group" aria-label={`Statut de suivi de ${title}`}>
      {(["CONTINU", "STOP"] as SeriesStatus[]).map((value) => (
        <button
          key={value}
          type="button"
          className={`btn btn-sm status-btn status-btn-${value.toLowerCase()}${status === value ? " active" : ""}`}
          onClick={() => setStatus(value)}
          disabled={busy}
          aria-pressed={status === value}
        >
          {LABELS[value]}
        </button>
      ))}
      {status !== null && (
        <button
          type="button"
          className="btn btn-sm status-btn-clear"
          onClick={() => setStatus(null)}
          disabled={busy}
          title="Retirer le statut"
        >
          ×
        </button>
      )}
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </span>
  );
}
