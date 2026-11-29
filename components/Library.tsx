"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Series, Volume } from "@prisma/client";
import AddSeriesForm from "./AddSeriesForm";
import AddTagForm from "./AddTagForm";
import AddVolumePanel from "./AddVolumePanel";
import BarcodeScanner from "./BarcodeScanner";
import SeriesBadges from "./SeriesBadges";
import SeriesStatusButtons from "./SeriesStatusButtons";
import ToggleCompleteButton from "./ToggleCompleteButton";
import SettingsPanel from "./SettingsPanel";
import ViewToggle, { type ViewMode } from "./ViewToggle";
import FeedbackToast, { type Toast } from "./FeedbackToast";

type SeriesWithVolumes = Series & { volumes: Volume[] };

type Panel = "series" | "scan" | "settings" | null;

export default function Library({
  series,
  version,
}: {
  series: SeriesWithVolumes[];
  version: string;
}) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [view, setView] = useState<ViewMode>("grid");
  const [query, setQuery] = useState("");
  const [activeTags, setActiveTags] = useState<string[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem("series-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  function changeView(next: ViewMode) {
    setView(next);
    localStorage.setItem("series-view", next);
  }

  async function handleScan(code: string) {
    setToast(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isbn: code }),
      });
      const data = await res.json();
      if (res.ok) {
        setToast({
          kind: "success",
          text: `Ajouté : ${data.volume.series.title}${
            data.volume.number ? ` — tome ${data.volume.number}` : ""
          }`,
        });
        router.refresh();
      } else {
        setToast({ kind: "error", text: data.error ?? "Scan impossible" });
      }
    } catch {
      setToast({ kind: "error", text: "Erreur réseau pendant le scan" });
    }
  }

  async function handleDelete(seriesId: string) {
    if (!window.confirm("Supprimer cette série et tous ses tomes ?")) return;
    await fetch(`/api/series/${seriesId}`, { method: "DELETE" });
    router.refresh();
  }

  const totalVolumes = series.reduce((acc, s) => acc + s.volumes.length, 0);

  const normalizeText = (value: string) =>
    value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  const allTags = [...new Set(series.flatMap((s) => s.tags))].sort((a, b) =>
    a.localeCompare(b, "fr"),
  );

  const q = normalizeText(query.trim());
  const filtered = series.filter((s) => {
    if (activeTags.length > 0) {
      const tags = s.tags.map((t) => t.toLowerCase());
      if (!activeTags.every((t) => tags.includes(t.toLowerCase()))) return false;
    }
    if (!q) return true;
    return (
      normalizeText(s.title).includes(q) ||
      (s.author?.toLowerCase() ?? "").includes(q) ||
      (s.publisher?.toLowerCase() ?? "").includes(q)
    );
  });
  const filteredVolumes = filtered.reduce((acc, s) => acc + s.volumes.length, 0);

  function toggleTag(tag: string) {
    setActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  return (
    <main className="container">
      <header className="app-header">
        <div className="app-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="app-logo" />
          <h1>Ma Mangathèque</h1>
        </div>
        <p className="muted">
          {filtered.length} série(s) · {filteredVolumes} tome(s)
        </p>
      </header>

      <div className="toolbar">
        <button className="btn" onClick={() => setPanel(panel === "series" ? null : "series")}>
          Ajouter une série
        </button>
        <button className="btn" onClick={() => setPanel(panel === "scan" ? null : "scan")}>
          Scanner un code-barres
        </button>
        <button className="btn" onClick={() => setPanel(panel === "settings" ? null : "settings")}>
          Paramètres
        </button>
        <ViewToggle value={view} onChange={changeView} />
      </div>

      <div className="filters">
        <input
          className="input search-input"
          type="search"
          placeholder="Rechercher un titre, un auteur, un éditeur…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Rechercher"
        />
        {allTags.length > 0 && (
          <div className="chips filter-tags" role="group" aria-label="Filtrer par tag">
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`chip chip-tag chip-filter${activeTags.includes(tag) ? " active" : ""}`}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      <FeedbackToast toast={toast} onDone={() => setToast(null)} />

      {panel === "series" && <AddSeriesForm />}
      {panel === "scan" && <BarcodeScanner onScanned={handleScan} />}
      {panel === "settings" && <SettingsPanel version={version} />}

      {series.length === 0 ? (
        <p className="muted">
          Aucun manga pour l&apos;instant. Ajoute une série, scanne un code-barres ou importe un
          fichier depuis le menu Paramètres.
        </p>
      ) : filtered.length === 0 ? (
        <p className="muted">Aucune série ne correspond à la recherche.</p>
      ) : view === "grid" ? (
        <div className="grid">
          {filtered.map((s) => (
            <article key={s.id} className="card">
              <Link href={`/series/${s.id}`} className="card-link">
                {s.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="cover" src={s.coverUrl} alt={s.title} />
                ) : (
                  <div className="cover cover-placeholder">{s.title}</div>
                )}
                <div>
                  <h2>{s.title}</h2>
                  {s.author && (
                    <p className="muted">
                      {s.author}
                      {s.publisher ? ` · ${s.publisher}` : ""}
                    </p>
                  )}
                </div>
              </Link>
              <SeriesBadges
                status={s.status}
                volumes={s.volumes}
                totalVolumes={s.totalVolumes}
                complete={s.complete}
              />
              <div className="chips">
                {s.volumes.length === 0 && <span className="muted">Aucun tome</span>}
                {s.volumes.map((v) => (
                  <span key={v.id} className="chip" title={v.title ?? undefined}>
                    {v.number ? `T${v.number}` : "T?"}
                    {v.isbn ? ` · ${v.isbn}` : ""}
                  </span>
                ))}
              </div>
              {s.tags.length > 0 && (
                <div className="chips">
                  {s.tags.map((t) => (
                    <span key={t} className="chip chip-tag">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              <AddTagForm seriesId={s.id} tags={s.tags} />
              <AddVolumePanel seriesId={s.id} seriesTitle={s.title} />
              <SeriesStatusButtons seriesId={s.id} title={s.title} status={s.status} />
              <ToggleCompleteButton seriesId={s.id} complete={s.complete} />
              <button className="btn btn-danger" onClick={() => handleDelete(s.id)}>
                Supprimer
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="list-rows">
          {filtered.map((s) => (
            <Link key={s.id} href={`/series/${s.id}`} className="row">
              {s.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="thumb" src={s.coverUrl} alt="" />
              ) : (
                <div className="thumb cover-placeholder">{s.title.slice(0, 2)}</div>
              )}
              <div className="row-main">
                <strong>{s.title}</strong>
                <span className="muted">
                  {[s.author, s.publisher].filter(Boolean).join(" · ")}
                  {s.author || s.publisher ? " · " : ""}
                  {s.volumes.length}
                  {s.totalVolumes ? `/${s.totalVolumes}` : ""} tome(s)
                </span>
                <SeriesBadges
                  status={s.status}
                  volumes={s.volumes}
                  totalVolumes={s.totalVolumes}
                  complete={s.complete}
                />
                {s.tags.length > 0 && (
                  <span className="chips row-tags">
                    {s.tags.map((t) => (
                      <span key={t} className="chip chip-tag">
                        {t}
                      </span>
                    ))}
                  </span>
                )}
              </div>
              <div className="chips row-volumes">
                {s.volumes.map((v) => (
                  <span key={v.id} className="chip">
                    {v.number ? `T${v.number}` : "T?"}
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
