"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AddTagForm({ seriesId, tags }: { seriesId: string; tags: string[] }) {
  const router = useRouter();
  const [tag, setTag] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = tag.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/series/${seriesId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: [...tags, value] }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de l'ajout du tag");
        return;
      }
      setTag("");
      router.refresh();
    } catch {
      setError("Erreur réseau");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="tag-form" onSubmit={submit}>
      <input
        className="input"
        placeholder="Ajouter un tag…"
        value={tag}
        onChange={(e) => setTag(e.target.value)}
      />
      <button className="btn" type="submit" disabled={busy || !tag.trim()}>
        +
      </button>
      {error && <p className="message error">{error}</p>}
    </form>
  );
}
