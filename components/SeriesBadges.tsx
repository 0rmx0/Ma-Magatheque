import type { Series, Volume } from "@prisma/client";
import { isSeriesComplete, missingVolumeNumbers } from "@/lib/volumes";

export default function SeriesBadges({
  status,
  volumes,
  totalVolumes,
  complete,
}: {
  status: Series["status"];
  volumes: Volume[];
  totalVolumes: Series["totalVolumes"];
  complete: boolean;
}) {
  const missing = missingVolumeNumbers(volumes);
  const isComplete = complete || isSeriesComplete(volumes, totalVolumes);
  return (
    <span className="chips">
      {status === "CONTINU" && (
        <span className="chip chip-status chip-status-continu">À continuer</span>
      )}
      {status === "STOP" && <span className="chip chip-status chip-status-stop">Arrêtée</span>}
      {volumes.length > 0 && missing.length > 0 && (
        <span className="chip chip-gaps" title={`Tomes manquants : ${missing.join(", ")}`}>
          Trous ({missing.length})
        </span>
      )}
      {isComplete && <span className="chip chip-complete">Complète</span>}
    </span>
  );
}
