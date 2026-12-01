/* eslint-disable @typescript-eslint/no-explicit-any */
// Pure helpers that turn the loosely-typed DY extras (audiences, recent
// activities, device info) into display rows. DY's shapes aren't documented
// for us, so everything here is defensive: unknown shapes degrade to a
// readable string instead of breaking the popup.

export type DisplayItem = { label: string; detail?: string };

const LIST_KEYS = ["audiences", "activities", "items", "data", "result", "results", "events"];

/** Coerce arrays, wrapper objects, maps and "a|b|c" strings into a list. */
export function toList(data: unknown): unknown[] {
  if (data == null) return [];
  if (Array.isArray(data)) return data;
  if (typeof data === "string") {
    return data
      .split(/[|,;]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof data === "number") return [data];
  if (typeof data === "object") {
    const obj = data as Record<string, any>;
    for (const k of LIST_KEYS) {
      if (Array.isArray(obj[k])) return obj[k];
    }
    // Map form: { id: name } or { id: {...} }
    return Object.entries(obj).map(([k, v]) =>
      v && typeof v === "object" ? { id: k, ...v } : { id: k, name: v }
    );
  }
  return [];
}

function short(v: unknown, max = 60): string {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function pick(o: Record<string, any>, keys: string[]): unknown {
  for (const k of keys) {
    const v = o[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

function formatTime(v: unknown): string | undefined {
  if (v == null) return undefined;
  let n = typeof v === "number" ? v : Number(v);
  if (Number.isNaN(n)) {
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString();
  }
  if (n < 1e12) n *= 1000; // seconds -> ms
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString();
}

/** One audience -> label (name, falling back to id) + id as detail. */
export function audienceItem(a: unknown): DisplayItem {
  // DY returns bare numeric ids (no names client-side).
  if (typeof a === "number" || (typeof a === "string" && /^\d+$/.test(a))) {
    return { label: `#${a}`, detail: `Audience ID ${a} (búscalo en DY Admin)` };
  }
  if (a == null || typeof a !== "object") return { label: String(a) };
  const o = a as Record<string, any>;
  const name = pick(o, ["name", "audienceName", "title", "label"]);
  const id = pick(o, ["id", "audienceId", "audId"]);
  if (name !== undefined) {
    return { label: short(name), detail: id !== undefined ? `ID ${id}` : undefined };
  }
  return { label: id !== undefined ? `ID ${id}` : short(o) };
}

/** One recent activity -> "what" + "type · when". */
export function activityItem(a: unknown): DisplayItem {
  if (a == null || typeof a !== "object") return { label: String(a) };
  const o = a as Record<string, any>;
  const props = o.properties && typeof o.properties === "object" ? o.properties : {};
  const what = pick({ ...props, ...o }, [
    "name", "productName", "title", "sku", "productId", "itemId", "value", "url", "keywords",
  ]);
  const type = pick(o, ["type", "eventType", "event", "action", "activityType"]);
  const when = formatTime(pick(o, ["ts", "timestamp", "time", "date", "createdAt"]));
  return {
    label: what !== undefined ? short(what) : short(o),
    detail: [type, when].filter((x) => x !== undefined && x !== "").join(" · ") || undefined,
  };
}

/** DY.deviceInfo -> "Mobile · iOS · Safari" (or the raw string). */
export function deviceLabel(d: unknown): string | undefined {
  if (d == null || d === "") return undefined;
  if (typeof d !== "object") return String(d);
  const o = d as Record<string, any>;
  const parts = [
    pick(o, ["type", "deviceType", "device"]),
    pick(o, ["os", "osName", "OS"]),
    pick(o, ["browser", "browserName"]),
  ].filter((x) => x !== undefined && typeof x !== "object");
  return parts.length ? parts.join(" · ") : short(o, 40);
}

/** Human labels for DY's per-user counters. */
export const COUNT_LABELS: Record<string, string> = {
  rvCount: "Vistos",
  rpCount: "Comprados",
  csCount: "Carrito",
  wlCount: "Wishlist",
};

/** DY.geoCity comes as "ES_CT_Castelldefels" (country_region_city): keep the
 *  city and append the country from geoCode (or the prefix) -> "Castelldefels, ES". */
export function geoLabel(city?: string, code?: string): string {
  let name = (city ?? "").trim();
  let country = (code ?? "").trim();
  const m = /^([A-Z]{2})_[A-Z0-9]{1,3}_(.+)$/.exec(name);
  if (m) {
    name = m[2];
    if (!country) country = m[1];
  }
  name = name.replace(/_/g, " ");
  return [name, country].filter(Boolean).join(", ");
}
