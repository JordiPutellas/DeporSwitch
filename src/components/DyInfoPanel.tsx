import { useMemo, useState } from "react";
import type { AffinityProfile, DyExtras } from "../hooks/useAffinity";
import {
  COUNT_LABELS,
  activityGroups,
  audienceItem,
  deviceLabel,
  geoLabel,
  toList,
} from "../dyInfo";
import { copyToClipboard } from "../utils";

const MAX_ACTIVITIES = 15;

/** Open a product link in a new tab (popup anchors need this to be reliable). */
const openTab = (url: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  try {
    chrome.tabs.create({ url });
  } catch {
    window.open(url, "_blank");
  }
};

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
    const names = extras.audienceNames ?? {};
    const items = (list.length ? list : toList(raw)).map((a) => audienceItem(a, names));
    // Named audiences first, alphabetically; bare ids after.
    return items.sort((x, y) => {
      const xi = x.label.startsWith("#") ? 1 : 0;
      const yi = y.label.startsWith("#") ? 1 : 0;
      return xi - yi || x.label.localeCompare(y.label);
    });
  }, [extras]);

  const activityGroupsList = useMemo(
    () => activityGroups(extras.activities, MAX_ACTIVITIES),
    [extras]
  );
  const activityCount = activityGroupsList.reduce((t, g) => t + g.rows.length, 0);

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
        <summary>Actividad reciente ({activityCount})</summary>
        {activityCount ? (
          activityGroupsList.map((g) => (
            <div key={g.key} className="dyinfo-actgroup">
              {(activityGroupsList.length > 1 || g.key !== "activity") && (
                <div className="dyinfo-actlabel">{g.label}</div>
              )}
              <ol className="dyinfo-activity">
                {g.rows.map((r, i) => (
                  <li key={`${r.sku ?? r.name}-${i}`}>
                    {r.image ? (
                      <img src={r.image} alt="" loading="lazy" />
                    ) : (
                      <span className="noimg" />
                    )}
                    <div className="txt">
                      {r.url ? (
                        <a href={r.url} onClick={openTab(r.url)} className="what" title={r.name}>
                          {r.name}
                        </a>
                      ) : (
                        <span className="what" title={r.name}>
                          {r.name}
                        </span>
                      )}
                      <span className="when">
                        {[r.brand, r.sku, r.price, r.when].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ))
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
