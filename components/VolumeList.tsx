"use client";

import { useEffect, useState } from "react";
import type { Volume } from "@prisma/client";
import ViewToggle, { type ViewMode } from "./ViewToggle";

export default function VolumeList({
  volumes,
  totalVolumes,
}: {
  volumes: Volume[];
  totalVolumes?: number | null;
}) {
  const [view, setView] = useState<ViewMode>("grid");

  useEffect(() => {
    const saved = localStorage.getItem("volumes-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  function change(next: ViewMode) {
    setView(next);
    localStorage.setItem("volumes-view", next);
  }

  if (volumes.length === 0) {
    return <p className="muted">Aucun tome pour l&apos;instant.</p>;
  }

  return (
    <section>
      <div className="toolbar">
        <h2>
          Tomes ({volumes.length}
          {totalVolumes ? `/${totalVolumes}` : ""})
        </h2>
        <ViewToggle value={view} onChange={change} />
      </div>
      {view === "grid" ? (
        <div className="grid vol-grid">
          {volumes.map((v) => (
            <div key={v.id} className="card vol-card">
              {v.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="cover" src={v.coverUrl} alt={v.title ?? `Tome ${v.number ?? "?"}`} />
              ) : (
                <div className="cover cover-placeholder">{v.number ? `T${v.number}` : "T?"}</div>
              )}
              <strong>{v.number ? `Tome ${v.number}` : "Tome ?"}</strong>
              {v.title && <p className="muted">{v.title}</p>}
              {v.isbn && <p className="muted">ISBN {v.isbn}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="list-rows">
          {volumes.map((v) => (
            <div key={v.id} className="row">
              {v.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="thumb" src={v.coverUrl} alt="" />
              ) : (
                <div className="thumb cover-placeholder">{v.number ?? "?"}</div>
              )}
              <div className="row-main">
                <strong>{v.number ? `Tome ${v.number}` : "Tome ?"}</strong>
                {v.title && <span className="muted">{v.title}</span>}
              </div>
              {v.isbn && <span className="muted">ISBN {v.isbn}</span>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
