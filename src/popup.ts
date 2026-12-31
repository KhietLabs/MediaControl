import {
  backupLimit,
  flat,
  fresh,
  locale,
  origin,
  pattern,
  setHostAccess,
  preferred,
  validate,
  type Action,
  type AudioShape,
  type Player,
  type Settings,
} from "./core";
import { translate, type Word } from "./strings";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);
const button = (id: string) => $<HTMLButtonElement>(id);
const select = (id: string) => $<HTMLSelectElement>(id);
if (!MEDIA_MIXER) document.querySelector('[data-pane="sound"]')?.remove();
type Target = Player & { documentId: string; frame: number };
let settings: Settings = fresh(),
  tab: number | undefined,
  site = "",
  items: Target[] = [],
  selected = "",
  audio: AudioShape | null = null,
  available = false;
const key = (m: Target) => m.documentId + "-" + m.id;
const current = () => items.find((m) => key(m) === selected);
const t = (word: Word) => translate(locale(settings, navigator.language), word);
const fx = ["gain", "bass", "mid", "treble"] as const;
const tones: Record<string, AudioShape> = {
  flat,
  voice: { ...flat, bass: -3, mid: 4, treble: 1, compress: true },
  warm: { ...flat, bass: 4, treble: -2 },
  night: { gain: 1.15, bass: -4, mid: 3, treble: -2, compress: true },
};
async function call(op: string, extra: Record<string, unknown> = {}) {
  const res = await chrome.runtime.sendMessage({
    to: "worker",
    op,
    tab,
    site,
    ...extra,
  });
  if (!res?.ok) throw Error(res?.error ?? "request");
  return res.value;
}
function notice(word?: Word) {
  $("notice").textContent = word ? t(word) : "";
}
function pane(id: string) {
  document
    .querySelectorAll<HTMLElement>("main section")
    .forEach((n) => (n.hidden = n.id !== id));
  document
    .querySelectorAll<HTMLButtonElement>("[data-pane]")
    .forEach((n) =>
      n.setAttribute("aria-pressed", String(n.dataset.pane === id)),
    );
}
document
  .querySelectorAll<HTMLButtonElement>("[data-pane]")
  .forEach((n) => (n.onclick = () => pane(n.dataset.pane!)));
for (const field of fx) {
  const row = document.createElement("div"),
    label = document.createElement("label"),
    range = document.createElement("input"),
    out = document.createElement("output");
  label.htmlFor = field;
  label.dataset.t = field;
  range.type = "range";
  range.id = field;
  range.min = field === "gain" ? "0.25" : "-12";
  range.max = field === "gain" ? "6" : "12";
  range.step = field === "gain" ? ".05" : "1";
  out.id = field + "Value";
  out.htmlFor.add(field);
  row.append(label, out, range);
  $("bands").append(row);
}
function fxValue(field: (typeof fx)[number]) {
  const n = Number(input(field).value);
  $(field + "Value").textContent =
    field === "gain"
      ? Math.round(n * 100) + "%"
      : (n > 0 ? "+" : "") + n + " dB";
}
function paint() {
  const lang = locale(settings, navigator.language);
  document.documentElement.lang = lang;
  document
    .querySelectorAll<HTMLElement>("[data-t]")
    .forEach((n) => (n.textContent = t(n.dataset.t as Word)));
  const m = current(),
    blocked = settings.excluded.includes(site);
  $("site").textContent = site ? new URL(site).host : "—";
  const player = select("player");
  player.replaceChildren();
  for (const item of items) {
    const option = new Option(
      (item.title || t(item.video ? "video" : "audio") + " " + item.id) +
        (item.frame ? " · " + t("frame") + " " + item.frame : "") +
        (item.playing ? " · " + t("playing") : ""),
      key(item),
    );
    player.add(option);
  }
  player.value = selected;
  player.disabled = !items.length;
  $("empty").textContent = blocked
    ? t("excluded")
    : !available
      ? t("accessError")
      : !m
        ? t("empty")
        : "";
  $<HTMLFieldSetElement>("controls").disabled = !m;
  input("speed").value = String(m?.speed ?? 1);
  $("speedValue").textContent = (m?.speed ?? 1) + "×";
  input("volume").value = String(Math.round((m?.volume ?? 1) * 100));
  $("volumeValue").textContent = input("volume").value + "%";
  $("play").textContent = t(m?.playing ? "pause" : "play");
  $("mute").textContent = t(m?.muted ? "unmute" : "mute");
  button("forward").disabled = button("back").disabled = !m?.seekable;
  button("pip").disabled = !m?.video;
  button("vinyl").disabled = button("cinema").disabled = button("snapshot").disabled = !m?.video;
  button("vinyl").setAttribute("aria-pressed", String(Boolean(m?.vinyl)));
  button("cinema").setAttribute("aria-pressed", String(Boolean(m?.cinema)));
  button("clearLoop").disabled = m?.loopA === null || m?.loopA === undefined;
  const fmtSec = (v: number) => {
    const s = Math.max(0, Math.floor(v));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };
  $("loopValue").textContent =
    m && m.loopA !== null
      ? `🔁 ${fmtSec(m.loopA)} → ${m.loopB !== null ? fmtSec(m.loopB) : "…"}`
      : "";
  document
    .querySelectorAll<HTMLButtonElement>("[data-speed]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(Number(b.dataset.speed) === m?.speed),
      ),
    );
  $("toggleMix").textContent = t(audio ? "stop" : "start");
  button("toggleMix").disabled =
    !audio && (!m || items.some((x) => x.protected) || blocked);
  $<HTMLFieldSetElement>("effects").disabled = !audio;
  const tone = audio ?? flat;
  for (const k of fx) {
    input(k).value = String(tone[k]);
    fxValue(k);
  }
  input("compress").checked = tone.compress;
  select("tone").value =
    Object.keys(tones).find(
      (k) =>
        fx.every((f) => tones[k][f] === tone[f]) &&
        tones[k].compress === tone.compress,
    ) ?? "custom";
  document
    .querySelectorAll<HTMLButtonElement>("[data-tone]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.tone === select("tone").value)),
    );
  select("language").value = settings.language;
  input("exclude").checked = blocked;
  input("exclude").disabled = !site;
  input("access").disabled = !site;
  input("shortcuts").checked = settings.shortcuts;
  input("overlay").checked = settings.overlay;
  button("saveDefault").disabled = button("saveSite").disabled = !m;
  button("clearSite").disabled = !settings.sites[site];
  button("clearDefault").disabled = !settings.defaults;
  $("profileHint").textContent = t(
    settings.sites[site]
      ? "siteProfile"
      : settings.defaults
        ? "globalProfile"
        : "nativeProfile",
  );
}
const watchers = new Map<string, chrome.runtime.Port>();
function watch(documents: { documentId: string; frame: number }[]) {
  const active = new Set(documents.map((d) => d.documentId));
  for (const [id, p] of watchers)
    if (!active.has(id)) {
      watchers.delete(id);
      p.disconnect();
    }
  for (const doc of documents) {
    if (watchers.has(doc.documentId) || tab === undefined) continue;
    const port = chrome.tabs.connect(tab, {
      documentId: doc.documentId,
      name: "watch-media",
    });
    watchers.set(doc.documentId, port);
    port.onMessage.addListener(({ players }: { players: Player[] }) => {
      if (
        watchers.get(doc.documentId) !== port ||
        settings.excluded.includes(site)
      )
        return;
      items = [
        ...items.filter((m) => m.documentId !== doc.documentId),
        ...players.map((p) => ({ ...p, ...doc })),
      ].sort(preferred);
      if (!current()) selected = items[0] ? key(items[0]) : "";
      paint();
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (watchers.get(doc.documentId) === port) {
        watchers.delete(doc.documentId);
        items = items.filter((m) => m.documentId !== doc.documentId);
        if (!current()) selected = items[0] ? key(items[0]) : "";
        paint();
      }
    });
  }
}
async function refresh() {
  if (!site) {
    paint();
    return;
  }
  input("access").checked = await chrome.permissions.contains({
    origins: [pattern(site)],
  });
  if (settings.excluded.includes(site)) {
    watch([]);
    items = [];
    audio = null;
    available = true;
  } else {
    try {
      const snapshot = await call("list");
      items = (snapshot.items as Target[]).sort(preferred);
      available = true;
      watch(snapshot.documents);
    } catch {
      watch([]);
      items = [];
      available = false;
    }
    audio = MEDIA_MIXER && available ? await call("status") : null;
  }
  if (!current()) selected = items[0] ? key(items[0]) : "";
  paint();
}
let pending = Promise.resolve();
function run(job: () => Promise<void>, error: Word = "failed") {
  pending = pending.then(async () => {
    notice();
    try {
      await job();
    } catch {
      notice(error);
      paint();
    }
  });
}
async function write(kind: string, value: unknown) {
  settings = await call("write", { kind, value });
  await refresh();
  notice("saved");
}
async function act(action: Action) {
  const m = current();
  if (!m) return;
  try {
    Object.assign(
      m,
      await call("action", { documentId: m.documentId, id: m.id, action }),
    );
    paint();
  } catch {
    await refresh();
    throw Error("player");
  }
}
select("player").onchange = () => {
  selected = select("player").value;
  paint();
};
$("refresh").onclick = () => run(refresh);
document
  .querySelectorAll<HTMLButtonElement>("[data-speed]")
  .forEach(
    (b) =>
      (b.onclick = () =>
        run(() => act({ op: "speed", value: Number(b.dataset.speed) }))),
  );
for (const f of ["speed", "volume"] as const) {
  input(f).oninput = () =>
    ($(f + "Value").textContent = input(f).value + (f === "speed" ? "×" : "%"));
  input(f).onchange = () => {
    const value = Number(input(f).value) / (f === "volume" ? 100 : 1);
    run(() => act({ op: f, value }));
  };
}
$("play").onclick = () => run(() => act({ op: "play" }));
$("mute").onclick = () => run(() => act({ op: "mute" }));
$("pip").onclick = () => run(() => act({ op: "pip" }));
$("vinyl").onclick = () => run(() => act({ op: "vinyl" }));
$("cinema").onclick = () => run(() => act({ op: "cinema" }));
$("markA").onclick = () => run(() => act({ op: "markA" }));
$("markB").onclick = () => run(() => act({ op: "markB" }));
$("clearLoop").onclick = () => run(() => act({ op: "clearLoop" }));
$("snapshot").onclick = () =>
  run(async () => {
    await act({ op: "snapshot" });
    notice("snapDone");
  });
for (const [id, value] of [
  ["back", -10],
  ["forward", 10],
] as const)
  $(id).onclick = () => run(() => act({ op: "seek", value }));
$("toggleMix").onclick = () =>
  run(async () => {
    audio = audio ? await call("stop") : await call("start", { shape: flat });
    paint();
  }, "audioError");
async function adjust(value: AudioShape) {
  audio = await call("adjust", { shape: value });
  paint();
}
for (const f of fx) {
  input(f).oninput = () => fxValue(f);
  input(f).onchange = () => {
    const v = Number(input(f).value);
    run(() => adjust({ ...audio!, [f]: v }), "audioError");
  };
}
input("compress").onchange = () => {
  const v = input("compress").checked;
  run(() => adjust({ ...audio!, compress: v }), "audioError");
};
select("tone").onchange = () => {
  const v = tones[select("tone").value];
  run(() => adjust(v), "audioError");
};
document
  .querySelectorAll<HTMLButtonElement>("[data-tone]")
  .forEach((b) => {
    b.onclick = () => {
      const v = tones[b.dataset.tone!];
      if (v) run(() => adjust(v), "audioError");
    };
  });
for (const k of ["shortcuts", "overlay", "exclude"])
  input(k).onchange = () => {
    const value = input(k).checked;
    run(() => write(k, value));
  };
select("language").onchange = () => {
  const value = select("language").value;
  run(() => write("language", value));
};
for (const [id, kind] of [
  ["saveSite", "site"],
  ["saveDefault", "defaults"],
  ["clearSite", "site"],
  ["clearDefault", "defaults"],
]) {
  $(id).onclick = () => {
    const m = current();
    run(() =>
      write(
        kind,
        id.startsWith("clear") ? null : { speed: m?.speed, volume: m?.volume },
      ),
    );
  };
}
input("access").onchange = () => {
  const request = setHostAccess(
    site,
    input("access").checked,
    chrome.permissions,
  );
  run(async () => {
    try {
      if (!(await request)) throw Error("declined");
      await call("register");
    } finally {
      await refresh();
    }
  }, "noAccess");
};
$("export").onclick = () =>
  run(async () => {
    const data = await call("get");
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "mediacontrol-settings.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  });
$("import").onclick = () => input("file").click();
input("file").onchange = () => {
  const file = input("file").files?.[0];
  input("file").value = "";
  if (!file) return;
  run(async () => {
    if (file.size > backupLimit) throw Error("size");
    const data = validate(JSON.parse(await file.text()));
    if (confirm(t("confirmImport"))) await write("import", data);
  }, "badBackup");
};
$("reset").onclick = () => {
  if (confirm(t("confirmReset"))) run(() => write("reset", null));
};
async function init() {
  settings = await call("get");
  const [target] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });
  if (target?.url) {
    const o = new URL(target.url).origin;
    if (origin(o)) {
      site = o;
      tab = target.id;
    }
  }
  pane("playback");
  await refresh();
}
void init().catch(() => {
  paint();
  notice("failed");
});
