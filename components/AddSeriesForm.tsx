"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const EMPTY = { title: "", author: "", publisher: "", coverUrl: "" };

export default function AddSeriesForm() {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/series", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de l'ajout");
        return;
      }
      setForm(EMPTY);
      router.refresh();
    } catch {
      setError("Erreur réseau");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <h2>Nouvelle série</h2>
      <div className="form-row">
        <div className="field">
          <label htmlFor="series-title">Titre</label>
          <input
            id="series-title"
            className="input"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="series-author">Auteur</label>
          <input
            id="series-author"
            className="input"
            value={form.author}
            onChange={(e) => setForm({ ...form, author: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="series-publisher">Éditeur</label>
          <input
            id="series-publisher"
            className="input"
            value={form.publisher}
            onChange={(e) => setForm({ ...form, publisher: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="series-cover">URL de la couverture</label>
          <input
            id="series-cover"
            className="input"
            type="url"
            value={form.coverUrl}
            onChange={(e) => setForm({ ...form, coverUrl: e.target.value })}
          />
        </div>
      </div>
      <button className="btn btn-primary" type="submit" disabled={busy || !form.title.trim()}>
        Ajouter la série
      </button>
      {error && <p className="message error">{error}</p>}
    </form>
  );
}
