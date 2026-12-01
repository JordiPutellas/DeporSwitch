import { useMemo, useState } from "react";
import type { AffinityProfile } from "../hooks/useAffinity";
import {
  affinityTabs,
  buildBubbles,
  categoricalColor,
  colorNameColor,
  contrastText,
  genderSlices,
  truncate,
} from "../affinity";

// SVG coordinate space; the <svg> scales to the container width.
const W = 320;
const H = 250;

interface AffinityPanelProps {
  profile: AffinityProfile;
}

const AffinityPanel: React.FC<AffinityPanelProps> = ({ profile }) => {
  // Every bubble-able group the profile carries with data (new DY groups too).
  const groups = useMemo(() => affinityTabs(profile), [profile]);
  const gender = useMemo(() => genderSlices(profile.gender), [profile]);

  const [active, setActive] = useState<string>(groups[0]?.key ?? "");
  const current = groups.find((g) => g.key === active) ?? groups[0];
  const activeKey = current?.key ?? "";

  const bubbles = useMemo(() => {
    const entries = profile[activeKey] ?? {};
    const colorFor = activeKey === "color" ? colorNameColor : categoricalColor;
    return buildBubbles(entries, W, H, colorFor);
  }, [profile, activeKey]);

  if (!current && gender.length === 0) return null;

  return (
    <div className="affinity">
      {gender.length > 0 && (
        <div className="affinity-gender" aria-label="Afinidad por género">
          <div className="gender-bar">
            {gender.map((g) => (
              <span
                key={g.key}
                className="gender-seg"
                style={{ flexGrow: g.value, backgroundColor: g.color }}
                title={`${g.label} · ${g.pct}% · score DY: ${g.value}`}
              />
            ))}
          </div>
          <ul className="gender-legend">
            {gender.map((g) => (
              <li key={g.key}>
                <span className="swatch" style={{ backgroundColor: g.color }} />
                {g.label} <strong>{g.pct}%</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {current && (
      <>
      <div className="affinity-tabs">
        {groups.map((g) => (
          <button
            key={g.key}
            className={`affinity-tab ${g.key === current.key ? "active" : ""}`}
            onClick={() => setActive(g.key)}
          >
            {g.label}
          </button>
        ))}
      </div>

      <p className="affinity-hint">
        Reparto de tu afinidad (% sobre el total de la pestaña)
      </p>

      <svg
        className="affinity-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Afinidad por ${current.label.toLowerCase()}`}
      >
        {bubbles.map((b) => {
          const pct = b.pct;
          const showLabel = b.r >= 20;
          const text = contrastText(b.color);
          return (
            <g key={b.key}>
              <title>{`${b.key} · ${pct}% · score DY: ${b.value}`}</title>
              <circle
                cx={b.cx}
                cy={b.cy}
                r={b.r}
                fill={b.color}
                stroke="rgba(255,255,255,0.28)"
                strokeWidth={1}
              />
              {showLabel && (
                <text
                  x={b.cx}
                  y={b.cy}
                  textAnchor="middle"
                  fontSize={b.fontSize}
                  fill={text}
                  style={{ pointerEvents: "none" }}
                >
                  <tspan x={b.cx} dy="-0.15em" fontWeight={600}>
                    {truncate(b.key, b.r)}
                  </tspan>
                  <tspan x={b.cx} dy="1.2em" opacity={0.85}>
                    {pct}%
                  </tspan>
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Ranked legend: full names + score, always readable even when a bubble
          is too small to hold its label. */}
      <ul className="affinity-legend">
        {bubbles.map((b) => (
          <li key={b.key} title={b.key}>
            <span className="swatch" style={{ backgroundColor: b.color }} />
            <span className="name">{b.key}</span>
            <span className="val">{b.pct > 0 ? `${b.pct}%` : "<1%"}</span>
          </li>
        ))}
      </ul>
      </>
      )}
    </div>
  );
};

export default AffinityPanel;
