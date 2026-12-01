/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";

/** Affinity profile as returned by DY.ServerUtil.getUserAffinities:
 *  a set of groups (categories_0/1/2, color, gender, …), each a map of
 *  { label: score }. Scores have no fixed scale (raw counts in prod). */
export type AffinityProfile = Record<string, Record<string, number>>;

/** Extra DY context read alongside the affinity profile. Every field is
 *  optional: shapes come straight from DY globals / ServerUtil callbacks and
 *  are normalised for display in src/dyInfo.ts. */
export type DyExtras = {
  dyid?: string;
  geoCity?: string;
  geoCode?: string;
  device?: unknown;
  counts?: Record<string, number>;
  audiences?: unknown;
  /** id -> { name, type } from DY.audienceRules, for the user's audiences. */
  audienceNames?: Record<string, { name: string; type?: string }>;
  audRaw?: unknown;
  activities?: unknown;
};

type AffinityResult = { available: boolean; profile?: AffinityProfile };

/**
 * Runs in the PAGE MAIN WORLD (executeScript world: "MAIN"), the only place
 * Dynamic Yield's globals (window.DY) exist — the popup and the isolated content
 * script can't see them.
 *
 * It resolves the current user's affinity profile using the exact call DY
 * support gave us. Crucially, this is also our access gate: only sessions DY
 * authorizes (corporate login) return a profile; everyone else resolves
 * { available: false } and the feature stays completely hidden.
 *
 * Must be fully self-contained — executeScript serializes it with toString().
 */
function fetchAffinityProfile(): Promise<AffinityResult> {
  return new Promise((resolve) => {
    try {
      const dy = (window as any).DY;
      if (
        !dy ||
        typeof dy.API !== "function" ||
        !dy.ServerUtil ||
        typeof dy.ServerUtil.getUserAffinities !== "function"
      ) {
        resolve({ available: false });
        return;
      }

      let settled = false;
      const finish = (r: AffinityResult) => {
        if (settled) return;
        settled = true;
        resolve(r);
      };

      // Guard against DY never invoking the callback.
      const timer = setTimeout(() => finish({ available: false }), 5000);

      dy.API("callback", () => {
        try {
          dy.ServerUtil.getUserAffinities((err: unknown, profile: any) => {
            clearTimeout(timer);
            if (err || !profile || typeof profile !== "object") {
              finish({ available: false });
              return;
            }
            finish({ available: true, profile });
          }, 10); // max entries per group (DY returns at most 10)
        } catch {
          clearTimeout(timer);
          finish({ available: false });
        }
      });
    } catch {
      resolve({ available: false });
    }
  });
}

/**
 * Runs in the PAGE MAIN WORLD, separately from fetchAffinityProfile so a slow
 * or silent DY getter can never delay (or hide) the affinity view. Only
 * called once the affinity call has confirmed DY access. Self-contained.
 */
function fetchDyExtras(): Promise<DyExtras | null> {
  return new Promise((resolve) => {
    try {
      const dy = (window as any).DY;
      if (!dy || !dy.ServerUtil) {
        resolve(null);
        return;
      }

      // Clone through JSON so the result survives executeScript's structured
      // clone (DY objects may hold functions / DOM refs).
      const safe = (v: unknown): unknown => {
        if (v === undefined || v === null) return undefined;
        try {
          return JSON.parse(JSON.stringify(v));
        } catch {
          return String(v);
        }
      };

      // DY.ServerUtil.getUserRecentActivities(_, _, options, callback): fetches
      // /sections/<s>/users/<dyid>/activities and calls back (err, json).
      const recentActivities = (): Promise<unknown> =>
        new Promise((res) => {
          const fn = dy.ServerUtil.getUserRecentActivities;
          if (typeof fn !== "function") {
            res(undefined);
            return;
          }
          let done = false;
          const t = setTimeout(() => {
            done = true;
            res(undefined);
          }, 4000);
          try {
            fn.call(dy.ServerUtil, undefined, undefined, undefined, (err: unknown, data: unknown) => {
              if (done) return;
              done = true;
              clearTimeout(t);
              res(err ? undefined : safe(data));
            });
          } catch {
            done = true;
            clearTimeout(t);
            res(undefined);
          }
        });

      // DY.ServerUtil.getUserAudiences(opts) is synchronous and returns the
      // audience ids as numbers (from DY.Audiences + DY.aud [+ DY.shrAud]).
      const audienceIds = (): unknown => {
        try {
          const fn = dy.ServerUtil.getUserAudiences;
          return typeof fn === "function"
            ? safe(fn.call(dy.ServerUtil, { INCLUDE_SHARED_AUDIENCES: true }))
            : undefined;
        } catch {
          return undefined;
        }
      };

      const collectExtras = async () => {
        const counts: Record<string, number> = {};
        for (const k of ["rvCount", "rpCount", "csCount", "wlCount"]) {
          const n = Number(dy[k]);
          if (dy[k] !== undefined && dy[k] !== null && !Number.isNaN(n)) counts[k] = n;
        }
        const audiences = audienceIds();

        // Audience names live client-side in DY.audienceRules
        // ([{ audience: id, name, audienceType, ... }]); keep only ours.
        const audienceNames: Record<string, { name: string; type?: string }> = {};
        try {
          const mine = new Set(
            (Array.isArray(audiences) ? audiences : []).map((a) => String(a))
          );
          const rules = Array.isArray(dy.audienceRules) ? dy.audienceRules : [];
          for (const r of rules) {
            const id = r && r.audience != null ? String(r.audience) : "";
            if (id && mine.has(id) && typeof r.name === "string") {
              audienceNames[id] = {
                name: r.name,
                type: typeof r.audienceType === "string" ? r.audienceType : undefined,
              };
            }
          }
        } catch {
          /* names are optional */
        }

        // Activities come as { recently_viewed: [feedItem, ...], ... }. Feed
        // items are huge (every locale) and carry internal fields (cost,
        // margin, sales): keep only what the UI shows.
        const KEEP = ["name", "brand", "sku", "price", "dy_display_price", "url", "image_url", "timestamp", "color"];
        const trimItem = (it: any) => {
          if (!it || typeof it !== "object") return it;
          const o: Record<string, unknown> = {};
          for (const k of KEEP) if (it[k] !== undefined && it[k] !== "") o[k] = it[k];
          return o;
        };
        const rawActivities: any = await recentActivities();
        let activities: unknown = rawActivities;
        if (Array.isArray(rawActivities)) {
          activities = rawActivities.slice(0, 20).map(trimItem);
        } else if (rawActivities && typeof rawActivities === "object") {
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(rawActivities)) {
            out[k] = Array.isArray(v) ? v.slice(0, 20).map(trimItem) : v;
          }
          activities = out;
        }
        return {
          dyid: dy.dyid != null ? String(dy.dyid) : undefined,
          geoCity: typeof dy.geoCity === "string" ? dy.geoCity : undefined,
          geoCode: typeof dy.geoCode === "string" ? dy.geoCode : undefined,
          device: safe(dy.deviceInfo),
          counts,
          audiences,
          audienceNames,
          audRaw: safe(dy.aud),
          activities,
        } as DyExtras;
      };

      collectExtras().then(resolve, () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

/**
 * Reads the DY affinity profile of the active Deporvillage tab. `available` is
 * only true for sessions DY authorizes, so the UI can hide the feature entirely
 * for everyone else.
 */
const useAffinity = () => {
  const [available, setAvailable] = useState(false);
  const [profile, setProfile] = useState<AffinityProfile | null>(null);
  const [extras, setExtras] = useState<DyExtras | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs?.[0];
      const url = tab?.url ?? "";
      const tabId = tab?.id;

      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        setLoading(false);
        return;
      }

      if (!/deporvillage\./i.test(host) || typeof tabId !== "number") {
        setLoading(false);
        return;
      }

      try {
        chrome.scripting.executeScript(
          { target: { tabId }, world: "MAIN", func: fetchAffinityProfile },
          (results) => {
            setLoading(false);
            if (chrome.runtime.lastError) return;
            const res = results?.[0]?.result as AffinityResult | undefined;
            if (res?.available && res.profile) {
              setAvailable(true);
              setProfile(res.profile);
              // Extras load on their own; the affinity view is already shown.
              chrome.scripting.executeScript(
                { target: { tabId }, world: "MAIN", func: fetchDyExtras },
                (extraResults) => {
                  if (chrome.runtime.lastError) return;
                  const ex = extraResults?.[0]?.result as DyExtras | null | undefined;
                  if (ex) setExtras(ex);
                }
              );
            }
          }
        );
      } catch {
        setLoading(false);
      }
    });
  }, []);

  return { available, profile, extras, loading };
};

export default useAffinity;
