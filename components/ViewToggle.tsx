"use client";

export type ViewMode = "grid" | "list";

export default function ViewToggle({
  value,
  onChange,
}: {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
}) {
  return (
    <div className="view-toggle" role="group" aria-label="Mode d'affichage">
      <button
        type="button"
        className={value === "grid" ? "btn btn-primary" : "btn"}
        onClick={() => onChange("grid")}
      >
        Couvertures
      </button>
      <button
        type="button"
        className={value === "list" ? "btn btn-primary" : "btn"}
        onClick={() => onChange("list")}
      >
        Liste
      </button>
    </div>
  );
}
