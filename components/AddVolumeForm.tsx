"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AddVolumeForm({ seriesId }: { seriesId: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ number: "", isbn: "", title: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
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
        setError(data.error ?? "Erreur lors de l'ajout du tome");
        return;
      }
      setForm({ number: "", isbn: "", title: "" });
      router.refresh();
    } catch {
      setError("Erreur réseau");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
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
      </div>
      <button className="btn" type="submit" disabled={busy}>
        Ajouter ce tome
      </button>
      {error && <p className="message error">{error}</p>}
    </form>
  );
}
