"use client";

import { useEffect, useRef, useState } from "react";
import { BarcodeFormat, BrowserMultiFormatReader } from "@zxing/browser";

export default function BarcodeScanner({ onScanned }: { onScanned: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastScanRef = useRef<{ text: string; at: number } | null>(null);
  const onScannedRef = useRef(onScanned);
  onScannedRef.current = onScanned;

  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");

  function submitManual(event: React.FormEvent) {
    event.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    lastScanRef.current = { text: code, at: Date.now() };
    onScannedRef.current(code);
    setManualCode("");
  }

  useEffect(() => {
    if (!active) return;
    const reader = new BrowserMultiFormatReader();
    reader.possibleFormats = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A];

    // Each frame without a barcode makes ZXing console.warn a "not found"
    // (its bundled ReaderException copy fails the instanceof check), so only
    // those messages are silenced while the camera is running.
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      if (typeof args[0] === "string" && args[0].startsWith("MultiFormatReader:")) return;
      originalWarn(...args);
    };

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
      console.warn = originalWarn;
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
      <form className="manual-scan" onSubmit={submitManual}>
        <label className="muted" htmlFor="manual-code">
          Ou saisir le code manuellement (ISBN / EAN-13) :
        </label>
        <div className="manual-scan-row">
          <input
            id="manual-code"
            className="input"
            type="text"
            inputMode="numeric"
            placeholder="978…"
            value={manualCode}
            onChange={(event) => setManualCode(event.target.value)}
          />
          <button className="btn" type="submit" disabled={!manualCode.trim()}>
            Ajouter
          </button>
        </div>
      </form>
    </div>
  );
}
