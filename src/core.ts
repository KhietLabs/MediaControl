export const backupLimit = 1024 * 1024;
export type Profile = { speed: number; volume: number };
export type AudioShape = {
  gain: number;
  bass: number;
  mid: number;
  treble: number;
  compress: boolean;
};
export const flat: AudioShape = {
  gain: 1,
  bass: 0,
  mid: 0,
  treble: 0,
  compress: false,
};
export type Settings = {
  version: 1;
  language: "auto" | "en" | "vi";
  shortcuts: boolean;
  overlay: boolean;
  defaults: Profile | null;
  sites: Record<string, Profile>;
  excluded: string[];
};
export const fresh = (): Settings => ({
  version: 1,
  language: "auto",
  shortcuts: false,
  overlay: false,
  defaults: null,
  sites: {},
  excluded: [],
});
export function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function between(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}
export function origin(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 300) return false;
  try {
    const u = new URL(v);
    return ["http:", "https:"].includes(u.protocol) && u.origin === v;
  } catch {
    return false;
  }
}
export function profile(v: unknown): v is Profile {
  return record(v) && between(v.speed, 0.25, 4) && between(v.volume, 0, 1);
}
export function shape(v: unknown): v is AudioShape {
  return (
    record(v) &&
    between(v.gain, 0.25, 6) &&
    [v.bass, v.mid, v.treble].every((n) => between(n, -12, 12)) &&
    typeof v.compress === "boolean"
  );
}
export function validate(v: unknown): Settings {
  if (
    !record(v) ||
    v.version !== 1 ||
    !(v.language === "auto" || v.language === "en" || v.language === "vi") ||
    typeof v.shortcuts !== "boolean" ||
    typeof v.overlay !== "boolean" ||
    !(v.defaults === null || profile(v.defaults)) ||
    !record(v.sites) ||
    Object.keys(v.sites).length > 512 ||
    !Array.isArray(v.excluded) ||
    v.excluded.length > 512 ||
    !v.excluded.every(origin)
  )
    throw Error("backup");
  const sites: Record<string, Profile> = {};
  for (const [site, p] of Object.entries(v.sites)) {
    if (!origin(site) || !profile(p)) throw Error("backup");
    sites[site] = { speed: p.speed, volume: p.volume };
  }
  return {
    version: 1,
    language: v.language,
    shortcuts: v.shortcuts,
    overlay: v.overlay,
    defaults: v.defaults && {
      speed: v.defaults.speed,
      volume: v.defaults.volume,
    },
    sites,
    excluded: [...new Set(v.excluded)],
  };
}
export function resolved(settings: Settings, site: string) {
  return settings.excluded.includes(site)
    ? null
    : (settings.sites[site] ?? settings.defaults);
}
export function locale(s: Settings, browser: string) {
  return s.language === "auto"
    ? browser.toLowerCase().startsWith("vi")
      ? "vi"
      : "en"
    : s.language;
}
export function change(
  s: Settings,
  kind: string,
  value: unknown,
  site: string,
): Settings {
  let next: unknown;
  switch (kind) {
    case "import":
      return validate(value);
    case "reset":
      return fresh();
    case "language":
    case "shortcuts":
    case "overlay":
    case "defaults":
      next = { ...s, [kind]: value };
      break;
    case "site": {
      if (!origin(site)) throw Error("site");
      const sites = { ...s.sites };
      if (value === null) delete sites[site];
      else if (profile(value)) sites[site] = value;
      else throw Error("profile");
      next = { ...s, sites };
      break;
    }
    case "exclude":
      if (!origin(site) || typeof value !== "boolean") throw Error("site");
      next = {
        ...s,
        excluded: [
          ...s.excluded.filter((x) => x !== site),
          ...(value ? [site] : []),
        ],
      };
      break;
    default:
      throw Error("setting");
  }
  return validate(next);
}
export interface Player {
  id: string;
  title: string;
  video: boolean;
  playing: boolean;
  speed: number;
  volume: number;
  muted: boolean;
  seekable: boolean;
  protected: boolean;
  vinyl: boolean;
  cinema: boolean;
  loopA: number | null;
  loopB: number | null;
  currentTime: number;
  area: number;
  recent: number;
}
export type Action =
  | { op: "speed" | "volume" | "seek"; value: number }
  | { op: "mute" | "play" | "pip" | "vinyl" | "cinema" | "markA" | "markB" | "clearLoop" | "snapshot" };
export function preferred(a: Player, b: Player) {
  return (
    Number(b.playing) - Number(a.playing) ||
    b.recent - a.recent ||
    b.area - a.area
  );
}
export function pattern(site: string) {
  const u = new URL(site);
  return u.protocol + "//" + u.hostname + "/*";
}

export async function setHostAccess(
  site: string,
  enabled: boolean,
  permissions: Pick<typeof chrome.permissions, "request" | "remove">,
): Promise<boolean> {
  const grant = { origins: [pattern(site)] };
  try {
    return await (enabled
      ? permissions.request(grant)
      : permissions.remove(grant));
  } catch {
    return false;
  }
}
