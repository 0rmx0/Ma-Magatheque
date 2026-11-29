"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import BarcodeScanner from "./BarcodeScanner";

type Mode = "manual" | "scan";

export default function AddVolumePanel({
  seriesId,
  seriesTitle,
}: {
  seriesId: string;
  seriesTitle: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("manual");
  const [form, setForm] = useState({ number: "", isbn: "", title: "" });
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitManual(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/series/${seriesId}/volumes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          number: form.number ? Number(form.number) : undefined,
          isbn: form.isbn || undefined,
          title: form.title || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Erreur lors de l'ajout du tome", error: true });
        return;
      }
      setMessage({
        text: `Tome ajouté à « ${seriesTitle} »${data.volume?.number ? ` (T${data.volume.number})` : ""}.`,
      });
      setForm({ number: "", isbn: "", title: "" });
      router.refresh();
    } catch {
      setMessage({ text: "Erreur réseau", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleScan(code: string) {
    setMessage(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isbn: code, seriesId }),
      });
      const data = await res.json();
      if (res.ok) {
        const v = data.volume;
        setMessage({
          text: `Ajouté à « ${data.series.title} » : tome ${v.number ?? "?"}${
            v.title ? ` — ${v.title}` : ""
          } (ISBN ${v.isbn}).`,
        });
        router.refresh();
      } else {
        setMessage({ text: data.error ?? "Scan impossible", error: true });
      }
    } catch {
      setMessage({ text: "Erreur réseau pendant le scan", error: true });
    }
  }

  return (
    <div className="add-volume">
      <button type="button" className="btn" onClick={() => setOpen((o) => !o)}>
        {open ? "Fermer" : "Ajouter un tome"}
      </button>
      {open && (
        <div className="panel">
          <div className="mode-switch" role="group" aria-label="Mode d'ajout">
            <button
              type="button"
              className={mode === "manual" ? "btn btn-primary" : "btn"}
              onClick={() => setMode("manual")}
            >
              Saisie manuelle
            </button>
            <button
              type="button"
              className={mode === "scan" ? "btn btn-primary" : "btn"}
              onClick={() => setMode("scan")}
            >
              Scanner un code-barres
            </button>
          </div>
          {mode === "manual" ? (
            <form onSubmit={submitManual}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor={`number-${seriesId}`}>N° tome</label>
                  <input
                    id={`number-${seriesId}`}
                    className="input"
                    type="number"
                    min={1}
                    value={form.number}
                    onChange={(e) => setForm({ ...form, number: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`isbn-${seriesId}`}>ISBN</label>
                  <input
                    id={`isbn-${seriesId}`}
                    className="input"
                    value={form.isbn}
                    onChange={(e) => setForm({ ...form, isbn: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`title-${seriesId}`}>Titre</label>
                  <input
                    id={`title-${seriesId}`}
                    className="input"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>
              </div>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                Ajouter ce tome
              </button>
            </form>
          ) : (
            <BarcodeScanner onScanned={handleScan} />
          )}
          {message && <p className={`message${message.error ? " error" : ""}`}>{message.text}</p>}
        </div>
      )}
    </div>
  );
}
