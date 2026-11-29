"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TitleSearchResult } from "@/lib/search";

const EMPTY = { title: "", author: "", publisher: "", coverUrl: "", tags: "" };

export default function AddSeriesForm() {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [summary, setSummary] = useState("");
  const [totalVolumes, setTotalVolumes] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<TitleSearchResult[]>([]);

  async function searchMetadata() {
    const query = form.title.trim();
    if (query.length < 2) return;
    setSearching(true);
    setError(null);
    setResults([]);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Recherche impossible");
        return;
      }
      setResults(data.results ?? []);
    } catch {
      setError("Erreur réseau pendant la recherche");
    } finally {
      setSearching(false);
    }
  }

  function applyResult(result: TitleSearchResult) {
    setForm({
      ...form,
      title: result.seriesTitle ?? result.title,
      author: result.authors.join(", "),
      publisher: result.publisher ?? "",
      coverUrl: result.coverUrl ?? "",
    });
    setSummary(result.description ?? "");
    setTotalVolumes(result.totalVolumes ?? null);
    setResults([]);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/series", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          author: form.author,
          publisher: form.publisher,
          coverUrl: form.coverUrl,
          summary: summary || undefined,
          tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
          totalVolumes: totalVolumes ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de l'ajout");
        return;
      }
      setForm(EMPTY);
      setSummary("");
      setTotalVolumes(null);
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
        <div className="field">
          <label htmlFor="series-tags">Tags (séparés par des virgules)</label>
          <input
            id="series-tags"
            className="input"
            value={form.tags}
            onChange={(e) => setForm({ ...form, tags: e.target.value })}
            placeholder="shonen, fantasy…"
          />
        </div>
      </div>
      <div className="form-actions">
        <button
          className="btn"
          type="button"
          onClick={searchMetadata}
          disabled={searching || form.title.trim().length < 2}
        >
          {searching ? "Recherche…" : "Rechercher les métadonnées"}
        </button>
        <button className="btn btn-primary" type="submit" disabled={busy || !form.title.trim()}>
          Ajouter la série
        </button>
      </div>
      {results.length > 0 && (
        <div className="search-results">
          {results.map((result, index) => (
            <button
              key={`${result.source}-${index}`}
              type="button"
              className="search-item"
              onClick={() => applyResult(result)}
            >
              {result.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="search-cover" src={result.coverUrl} alt="" />
              ) : (
                <span className="search-cover search-cover-ph" aria-hidden="true" />
              )}
              <span className="search-item-text">
                <strong>
                  {result.seriesTitle ?? result.title}
                  {result.number ? ` — T${result.number}` : ""}
                </strong>
                <span className="muted">
                  {[
                    result.authors.join(", "),
                    result.publisher,
                    result.totalVolumes ? `${result.totalVolumes} tomes parus` : null,
                    result.source,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      {error && <p className="message error">{error}</p>}
    </form>
  );
}
