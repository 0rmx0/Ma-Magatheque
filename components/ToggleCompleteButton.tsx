"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import FeedbackToast, { type Toast } from "./FeedbackToast";

export default function ToggleCompleteButton({
  seriesId,
  complete,
}: {
  seriesId: string;
  complete: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(null);

  async function toggle() {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${seriesId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complete: !complete }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Mise à jour impossible" });
        return;
      }
      setToast({
        kind: "success",
        text: data.series.complete
          ? `« ${data.series.title} » marquée comme complète (tous les tomes possédés).`
          : `Marquage « complète » retiré pour « ${data.series.title} ».`,
      });
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={toggle}
        disabled={busy}
        title={
          complete
            ? "Retirer le marquage « complète »"
            : "Indiquer que tous les tomes sont possédés, sans les ajouter un par un"
        }
      >
        {complete ? "✓ Complète (retirer)" : "Marquer comme complète"}
      </button>
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </>
  );
}
