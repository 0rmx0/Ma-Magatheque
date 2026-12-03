"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ImportPanel from "./ImportPanel";

// Spinner icon drawn in VectorCraft (design/icons-refresh.svg), rotation
// prototyped in EffectCraft (design/refresh-anim.ecproj), animated in CSS.
function SpinnerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="spin-icon" aria-hidden="true">
      <path
        d="M12 2 A10 10 0 1 1 2 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

// Warning triangle; motion prototyped in EffectCraft
// (design/library-delete-anim.ecproj), transcribed as CSS keyframes below.
function DangerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="danger-icon" aria-hidden="true">
      <path
        d="M12 3 L22 20 L2 20 Z"
        fill="rgba(248,113,113,0.12)"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 9.5 L12 14.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="17.2" r="1.15" fill="currentColor" />
    </svg>
  );
}

export default function SettingsPanel({
  version,
  registrationOpen,
}: {
  version: string;
  registrationOpen: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [regOpen, setRegOpen] = useState(registrationOpen);
  const [regBusy, setRegBusy] = useState(false);

  const [deduping, setDeduping] = useState(false);

  async function toggleRegistration() {
    const next = !regOpen;
    setRegBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/registration", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ open: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Modification impossible", error: true });
        return;
      }
      setRegOpen(data.open);
      setMessage({
        text: data.open
          ? "La création de compte est réactivée."
          : "La création de compte est bloquée : la page /login n'affiche plus l'onglet « Créer un compte ».",
      });
    } catch {
      setMessage({ text: "Erreur réseau", error: true });
    } finally {
      setRegBusy(false);
    }
  }

  async function dedupeSeries() {
    setDeduping(true);
    setMessage(null);
    try {
      const res = await fetch("/api/series/dedupe", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Fusion impossible", error: true });
        return;
      }
      setMessage({
        text:
          data.merged > 0
            ? `${data.merged} doublon(s) de séries fusionnés (${data.groups} groupe(s) concerné(s)).`
            : "Aucun doublon de série détecté.",
      });
      router.refresh();
    } catch {
      setMessage({ text: "Erreur réseau pendant la fusion", error: true });
    } finally {
      setDeduping(false);
    }
  }

  async function deleteLibrary() {
    if (confirmText !== "SUPPRIMER") return;
    setDeleting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/library", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "SUPPRIMER" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Suppression impossible", error: true });
        return;
      }
      setMessage({
        text: `Médiathèque supprimée : ${data.deleted.series} série(s), ${data.deleted.volumes} tome(s).`,
      });
      setConfirmOpen(false);
      setConfirmText("");
      router.refresh();
    } catch {
      setMessage({ text: "Erreur réseau pendant la suppression", error: true });
    } finally {
      setDeleting(false);
    }
  }

  async function refreshMetadata() {
    setBusy(true);
    setRefreshing(true);
    setMessage(null);
    try {
      const res = await fetch("/api/metadata/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Échec du rafraîchissement", error: true });
        return;
      }
      setMessage({
        text: `Métadonnées rafraîchies : ${data.updated}/${data.scanned} tome(s) mis à jour, ${data.failed} sans données trouvées, ${data.skipped} sans ISBN.`,
      });
      router.refresh();
    } catch {
      setMessage({ text: "Erreur réseau pendant le rafraîchissement", error: true });
    } finally {
      setBusy(false);
      setRefreshing(false);
    }
  }

  async function downloadBackup() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/backup");
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setMessage({ text: data?.error ?? "Échec de la sauvegarde", error: true });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `mangatheque-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage({ text: "Sauvegarde téléchargée." });
    } catch {
      setMessage({ text: "Erreur réseau pendant la sauvegarde", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    if (
      !window.confirm(
        "Restaurer cette sauvegarde ? Toute la bibliothèque actuelle sera remplacée.",
      )
    ) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const text = await file.text();
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error ?? "Restauration impossible", error: true });
        return;
      }
      setMessage({
        text: `Sauvegarde restaurée : ${data.series} série(s), ${data.volumes} tome(s).`,
      });
      router.refresh();
    } catch {
      setMessage({ text: "Erreur réseau pendant la restauration", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="panel">
        <h2>Paramètres</h2>
        <p className="muted">Ma Mangathèque — version {version}</p>
        <p className="muted">
          Sauvegarde toute la bibliothèque (séries, tomes, tags) dans un fichier JSON, ou restaure
          une sauvegarde précédente.
        </p>
        <div className="form-row">
          <button className="btn btn-primary" onClick={downloadBackup} disabled={busy}>
            Télécharger une sauvegarde
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            Restaurer une sauvegarde…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) restore(file);
              event.target.value = "";
            }}
          />
        </div>
        {message && <p className={`message${message.error ? " error" : ""}`}>{message.text}</p>}
        <h2 style={{ marginTop: 16 }}>Métadonnées</h2>
        <p className="muted">
          Re-interroge les sources (BnF, Sudoc, Google Books, OpenLibrary) pour chaque tome avec
          un ISBN afin de corriger ou compléter les données (titre, n° de tome, auteur, éditeur,
          résumé, couverture).
        </p>
        <div className="form-actions">
          <button className="btn" onClick={refreshMetadata} disabled={busy}>
            {refreshing && <SpinnerIcon />}
            {refreshing ? "Rafraîchissement en cours…" : "Rafraîchir les métadonnées"}
          </button>
          <button className="btn" onClick={dedupeSeries} disabled={busy || deduping}>
            {deduping ? "Fusion en cours…" : "Fusionner les doublons de séries"}
          </button>
        </div>
        <p className="muted">
          Le rafraîchissement peut révéler des séries en double (même titre) : ce bouton les fusionne
          (tomes déplacés, tags et métadonnées conservés).
        </p>
        <h2 style={{ marginTop: 16 }}>Sécurité</h2>
        <p className="muted">
          Contrôle si de nouveaux comptes peuvent être créés depuis la page de connexion. Utile
          quand le site est exposé publiquement : seuls les comptes existants pourront alors se
          connecter.
        </p>
        <div className="form-actions">
          <button className="btn" onClick={toggleRegistration} disabled={regBusy}>
            {regBusy
              ? "Enregistrement…"
              : regOpen
                ? "Bloquer la création de compte"
                : "Réactiver la création de compte"}
          </button>
          <span className="muted">
            Actuellement : {regOpen ? "création de compte autorisée" : "création de compte bloquée"}
          </span>
        </div>
        <h2 style={{ marginTop: 16 }}>Zone de danger</h2>
        <p className="muted">
          Supprime définitivement toutes les séries et tous les tomes de la médiathèque. Pensez à
          télécharger une sauvegarde avant.
        </p>
        {!confirmOpen ? (
          <button
            className="btn btn-danger"
            onClick={() => setConfirmOpen(true)}
            disabled={busy}
          >
            Supprimer ma médiathèque
          </button>
        ) : (
          <div className="danger-confirm" role="alert">
            <DangerIcon />
            <div className="danger-confirm-text">
              <strong>Confirmer la suppression définitive ?</strong>
              <p className="muted">
                Tapez <code>SUPPRIMER</code> puis validez pour effacer toute la bibliothèque.
              </p>
              <input
                className="input"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="SUPPRIMER"
                aria-label="Tapez SUPPRIMER pour confirmer"
              />
              <div className="form-actions">
                <button
                  className="btn btn-danger"
                  onClick={deleteLibrary}
                  disabled={deleting || confirmText !== "SUPPRIMER"}
                >
                  {deleting ? "Suppression…" : "Je confirme la suppression"}
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    setConfirmOpen(false);
                    setConfirmText("");
                  }}
                  disabled={deleting}
                >
                  Annuler
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <ImportPanel />
    </>
  );
}
