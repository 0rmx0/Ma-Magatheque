"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";

export default function BarcodeScanner({ onScanned }: { onScanned: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastScanRef = useRef<{ text: string; at: number } | null>(null);
  const onScannedRef = useRef(onScanned);
  onScannedRef.current = onScanned;

  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const reader = new BrowserMultiFormatReader();
    let controls: { stop: () => void } | undefined;
    let cancelled = false;

    (async () => {
      try {
        controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current ?? undefined,
          (result) => {
            if (!result) return;
            const text = result.getText();
            const now = Date.now();
            const last = lastScanRef.current;
            if (last && last.text === text && now - last.at < 3000) return;
            lastScanRef.current = { text, at: now };
            onScannedRef.current(text);
          },
        );
      } catch {
        if (!cancelled) {
          setError("Impossible d'accéder à la caméra (HTTPS requis hors localhost).");
        }
      }
    })();

    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [active]);

  return (
    <div className="panel scanner">
      <h2>Scan de code-barres</h2>
      <p className="muted">Scanne le code-barres (EAN-13 / ISBN) au dos d&apos;un tome.</p>
      <video ref={videoRef} muted playsInline style={{ display: active ? "block" : "none" }} />
      {error && <p className="message error">{error}</p>}
      <button
        className="btn btn-primary"
        onClick={() => {
          setError(null);
          setActive((a) => !a);
        }}
      >
        {active ? "Arrêter la caméra" : "Activer la caméra"}
      </button>
    </div>
  );
}
