"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Series, Volume } from "@prisma/client";
import AddSeriesForm from "./AddSeriesForm";
import AddTagForm from "./AddTagForm";
import AddVolumeForm from "./AddVolumeForm";
import BarcodeScanner from "./BarcodeScanner";
import ImportPanel from "./ImportPanel";

type SeriesWithVolumes = Series & { volumes: Volume[] };

type Panel = "series" | "scan" | "import" | null;

export default function Library({ series }: { series: SeriesWithVolumes[] }) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function handleScan(code: string) {
    setMessage(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isbn: code }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({
          text: `Ajouté : ${data.volume.series.title}${
            data.volume.number ? ` — tome ${data.volume.number}` : ""
          }`,
        });
        router.refresh();
      } else {
        setMessage({ text: data.error ?? "Scan impossible", error: true });
      }
    } catch {
      setMessage({ text: "Erreur réseau pendant le scan", error: true });
    }
  }

  async function handleDelete(seriesId: string) {
    if (!window.confirm("Supprimer cette série et tous ses tomes ?")) return;
    await fetch(`/api/series/${seriesId}`, { method: "DELETE" });
    router.refresh();
  }

  const totalVolumes = series.reduce((acc, s) => acc + s.volumes.length, 0);

  return (
    <main className="container">
      <header className="app-header">
        <h1>Ma Mangathèque</h1>
        <p className="muted">
          {series.length} série(s) · {totalVolumes} tome(s)
        </p>
      </header>

      <div className="toolbar">
        <button className="btn" onClick={() => setPanel(panel === "series" ? null : "series")}>
          Ajouter une série
        </button>
        <button className="btn" onClick={() => setPanel(panel === "scan" ? null : "scan")}>
          Scanner un code-barres
        </button>
        <button className="btn" onClick={() => setPanel(panel === "import" ? null : "import")}>
          Importer un fichier
        </button>
      </div>

      {message && <p className={`message${message.error ? " error" : ""}`}>{message.text}</p>}

      {panel === "series" && <AddSeriesForm />}
      {panel === "scan" && <BarcodeScanner onScanned={handleScan} />}
      {panel === "import" && <ImportPanel />}

      {series.length === 0 ? (
        <p className="muted">
          Aucun manga pour l&apos;instant. Ajoute une série, scanne un code-barres ou importe un
          fichier.
        </p>
      ) : (
        <div className="grid">
          {series.map((s) => (
            <article key={s.id} className="card">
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
              <AddVolumeForm seriesId={s.id} />
              <button className="btn btn-danger" onClick={() => handleDelete(s.id)}>
                Supprimer
              </button>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
