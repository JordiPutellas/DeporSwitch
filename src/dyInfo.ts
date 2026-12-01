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

const AUDIENCE_TYPES: Record<string, string> = {
  user_attributes: "Atributos de usuario",
  empathy_segment: "Segmento Empathy",
};

/** One audience -> label (name from DY.audienceRules, falling back to id). */
export function audienceItem(
  a: unknown,
  names: Record<string, { name: string; type?: string }> = {}
): DisplayItem {
  // DY returns bare numeric ids; names come from DY.audienceRules.
  if (typeof a === "number" || (typeof a === "string" && /^\d+$/.test(a))) {
    const meta = names[String(a)];
    if (meta) {
      const type = meta.type ? AUDIENCE_TYPES[meta.type] ?? meta.type : undefined;
      return { label: meta.name, detail: [`ID ${a}`, type].filter(Boolean).join(" · ") };
    }
    return { label: `#${a}`, detail: `Audience ID ${a} (sin nombre en DY.audienceRules)` };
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

// ---------------------------------------------------------------------------
// Recent activity ({ recently_viewed: [feedItem, ...], ... })
// ---------------------------------------------------------------------------

export type ActivityRow = {
  name: string;
  brand?: string;
  sku?: string;
  price?: string;
  url?: string;
  image?: string;
  when?: string;
};

export type ActivityGroup = { key: string; label: string; rows: ActivityRow[] };

const ACTIVITY_LABELS: Record<string, string> = {
  recently_viewed: "Vistos recientemente",
  recently_purchased: "Comprados recientemente",
  recently_added_to_cart: "Añadidos al carrito",
  added_to_cart: "Añadidos al carrito",
  purchased: "Comprados",
};

/** "hace 5 min" style relative time for a ms/s timestamp. */
export function timeAgo(ts: unknown, now = Date.now()): string | undefined {
  let n = typeof ts === "number" ? ts : Number(ts);
  if (!n || Number.isNaN(n)) return undefined;
  if (n < 1e12) n *= 1000;
  const s = Math.max(0, Math.round((now - n) / 1000));
  if (s < 60) return "ahora";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d < 30 ? `hace ${d} d` : new Date(n).toLocaleDateString();
}

function activityRow(it: unknown): ActivityRow {
  if (!it || typeof it !== "object") return { name: String(it) };
  const o = it as Record<string, any>;
  const price = pick(o, ["dy_display_price", "price"]);
  return {
    name: String(pick(o, ["name", "productName", "title", "sku", "id"]) ?? short(o)),
    brand: o.brand ? String(o.brand) : undefined,
    sku: o.sku ? String(o.sku) : undefined,
    price: price !== undefined ? `${price} €` : undefined,
    url: typeof o.url === "string" ? o.url : undefined,
    image: typeof o.image_url === "string" ? o.image_url : undefined,
    when: timeAgo(pick(o, ["timestamp", "ts", "time"])),
  };
}

/** Group DY recent activities by type (recently_viewed, ...). */
export function activityGroups(data: unknown, max = 15): ActivityGroup[] {
  if (data == null) return [];
  if (Array.isArray(data)) {
    return data.length
      ? [{ key: "activity", label: "Actividad", rows: data.slice(0, max).map(activityRow) }]
      : [];
  }
  if (typeof data !== "object") return [];
  return Object.entries(data as Record<string, unknown>)
    .filter(([, v]) => Array.isArray(v) && v.length > 0)
    .map(([k, v]) => ({
      key: k,
      label: ACTIVITY_LABELS[k] ?? k.replace(/_/g, " "),
      rows: (v as unknown[]).slice(0, max).map(activityRow),
    }));
}
