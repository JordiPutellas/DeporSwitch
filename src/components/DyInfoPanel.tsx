import { useMemo, useState } from "react";
import type { AffinityProfile, DyExtras } from "../hooks/useAffinity";
import {
  COUNT_LABELS,
  activityItem,
  audienceItem,
  deviceLabel,
  geoLabel,
  toList,
} from "../dyInfo";
import { copyToClipboard } from "../utils";

const MAX_ACTIVITIES = 15;

interface DyInfoPanelProps {
  extras: DyExtras;
  profile: AffinityProfile;
}

/** DY user context: id, geo/device, counters, audiences and recent activity. */
const DyInfoPanel: React.FC<DyInfoPanelProps> = ({ extras, profile }) => {
  const [copied, setCopied] = useState<string | null>(null);

  const audiences = useMemo(() => {
    const list = toList(extras.audiences);
    // Fallback: DY.aud ("123.456") carries the ids when the API gave nothing.
    const raw = typeof extras.audRaw === "string" ? extras.audRaw.split(".") : extras.audRaw;
    return (list.length ? list : toList(raw)).map(audienceItem);
  }, [extras]);

  const activities = useMemo(
    () => toList(extras.activities).slice(0, MAX_ACTIVITIES).map(activityItem),
    [extras]
  );

  const device = deviceLabel(extras.device);
  const geo = geoLabel(extras.geoCity, extras.geoCode);
  const counts = Object.entries(extras.counts ?? {});

  const flash = (what: string) => {
    setCopied(what);
    setTimeout(() => setCopied((c) => (c === what ? null : c)), 1200);
  };

  const copyId = async () => {
    if (!extras.dyid) return;
    await copyToClipboard(extras.dyid).catch(() => {});
    flash("id");
  };

  const copyRaw = async () => {
    await copyToClipboard(JSON.stringify({ profile, extras }, null, 2)).catch(() => {});
    flash("raw");
  };

  return (
    <div className="dyinfo">
      {extras.dyid && (
        <button
          className={`dyinfo-id ${copied === "id" ? "copied" : ""}`}
          onClick={copyId}
          title="Copiar DYID"
        >
          <span className="k">DYID</span>
          <code>{extras.dyid}</code>
          <span className="hint">{copied === "id" ? "¡Copiado!" : "Copiar"}</span>
        </button>
      )}

      {(geo || device || counts.length > 0) && (
        <div className="dyinfo-stats">
          {geo && (
            <span className="stat" title="DY.geoCity / geoCode">
              📍 {geo}
            </span>
          )}
          {device && (
            <span className="stat" title="DY.deviceInfo">
              💻 {device}
            </span>
          )}
          {counts.map(([k, v]) => (
            <span className="stat" key={k} title={`DY.${k}`}>
              {COUNT_LABELS[k] ?? k} <strong>{v}</strong>
            </span>
          ))}
        </div>
      )}

      <details className="dyinfo-block">
        <summary>Audiencias ({audiences.length})</summary>
        {audiences.length ? (
          <ul className="dyinfo-chips">
            {audiences.map((a, i) => (
              <li key={`${a.label}-${i}`} title={a.detail ?? a.label}>
                {a.label}
              </li>
            ))}
          </ul>
        ) : (
          <p className="dyinfo-empty">DY no ha devuelto audiencias.</p>
        )}
      </details>

      <details className="dyinfo-block">
        <summary>Actividad reciente ({activities.length})</summary>
        {activities.length ? (
          <ol className="dyinfo-activity">
            {activities.map((a, i) => (
              <li key={i}>
                <span className="what" title={a.label}>
                  {a.label}
                </span>
                {a.detail && <span className="when">{a.detail}</span>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="dyinfo-empty">DY no ha devuelto actividad.</p>
        )}
      </details>

      <button className="dyinfo-raw" onClick={copyRaw} title="Copia todo lo que devuelve DY">
        {copied === "raw" ? "¡JSON copiado!" : "Copiar JSON DY"}
      </button>
    </div>
  );
};

export default DyInfoPanel;
