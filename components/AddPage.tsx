"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AddSeriesForm from "./AddSeriesForm";
import BarcodeScanner from "./BarcodeScanner";
import FeedbackToast, { type Toast } from "./FeedbackToast";

export default function AddPage() {
  const router = useRouter();
  const [toast, setToast] = useState<Toast>(null);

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
          text: `Ajouté : ${data.series.title}${
            data.volume.number ? ` — tome ${data.volume.number}` : ""
          } (ISBN ${data.volume.isbn}).`,
        });
        router.refresh();
      } else {
        setToast({ kind: "error", text: data.error ?? "Scan impossible" });
      }
    } catch {
      setToast({ kind: "error", text: "Erreur réseau pendant le scan" });
    }
  }

  return (
    <main className="container">
      <header className="app-header">
        <div className="app-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="app-logo" />
          <h1>Ajouter</h1>
        </div>
        <p className="muted">Saisie manuelle ou scan d'un code-barres.</p>
      </header>
      <AddSeriesForm />
      <div className="panel">
        <h2>Scanner un code-barres</h2>
        <p className="muted">
          Viser le code ISBN (EAN-13) au dos du tome. Saisie manuelle possible en dessous.
        </p>
        <BarcodeScanner onScanned={handleScan} />
      </div>
      <p className="muted">
        <Link href="/">← Retour à l'accueil</Link>
      </p>
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </main>
  );
}
