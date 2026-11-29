"use client";

import { useEffect } from "react";

export type Toast = { kind: "success" | "error"; text: string } | null;

// Icons drawn in VectorCraft (design/icons-feedback.svg), animated in CSS
// (timings prototyped in EffectCraft, design/feedback-anim.ecproj).
export default function FeedbackToast({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDone, 3500);
    return () => clearTimeout(timer);
  }, [toast, onDone]);

  if (!toast) return null;

  return (
    <div className={`toast toast-${toast.kind}`} role="status" aria-live="polite">
      <svg viewBox="0 0 120 120" className="toast-icon" aria-hidden="true">
        {toast.kind === "success" ? (
          <>
            <circle className="fb-circle" cx="60" cy="60" r="48" />
            <polyline className="fb-check" points="36,62 54,80 86,42" />
          </>
        ) : (
          <>
            <circle className="fb-circle" cx="60" cy="60" r="48" />
            <path className="fb-cross" d="M42 42 L78 78 M78 42 L42 78" />
          </>
        )}
      </svg>
      <span>{toast.text}</span>
    </div>
  );
}
