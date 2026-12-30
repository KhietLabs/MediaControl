import {
  between,
  fresh,
  locale,
  preferred,
  resolved,
  validate,
  type Player,
  type Settings,
  type Action,
} from "./core";
function install() {
  const scope = globalThis as typeof globalThis & { mcInstalled?: boolean };
  if (scope.mcInstalled || !/^https?:$/.test(location.protocol)) return;
  try {
    if (top?.location.origin !== location.origin) return;
  } catch {
    return;
  }
  scope.mcInstalled = true;
  const ids = new WeakMap<HTMLMediaElement, string>(),
    recent = new WeakMap<HTMLMediaElement, number>();
  const encrypted = new WeakSet<HTMLMediaElement>();
  let serial = 0,
    settings: Settings = fresh(),
    overlay: HTMLElement | undefined,
    settingsGeneration = 0;
  const media = () =>
    Array.from(document.querySelectorAll<HTMLMediaElement>("video,audio"));
  const excluded = () => settings.excluded.includes(location.origin);
  function info(m: HTMLMediaElement): Player {
    if (!ids.has(m)) ids.set(m, String(++serial));
    const rect = m.getBoundingClientRect();
    return {
      id: ids.get(m)!,
      title: (
        m.getAttribute("aria-label") ||
        m.title ||
        m.querySelector("track[label]")?.getAttribute("label") ||
        ""
      ).slice(0, 100),
      video: m instanceof HTMLVideoElement,
      playing: !m.paused && !m.ended,
      speed: m.playbackRate,
      volume: m.volume,
      muted: m.muted,
      seekable: m.seekable.length > 0,
      protected: !!m.mediaKeys || encrypted.has(m),
      area: rect.width * rect.height,
      recent: recent.get(m) || 0,
    };
  }
  function active() {
    return media()
      .map((m) => ({ m, p: info(m) }))
      .sort((a, b) => preferred(a.p, b.p))[0]?.m;
  }
  function applyProfile(m: HTMLMediaElement) {
    const p = resolved(settings, location.origin);
    if (p) {
      try {
        m.playbackRate = p.speed;
        m.volume = p.volume;
      } catch {
        /* player rejected its native setter */
      }
    }
  }
  async function apply(m: HTMLMediaElement, action: Action) {
    if (excluded()) throw Error("excluded");
    if (action.op === "speed" && between(action.value, 0.25, 4))
      m.playbackRate = action.value;
    else if (action.op === "volume" && between(action.value, 0, 1)) {
      m.volume = action.value;
      if (action.value > 0) m.muted = false;
    } else if (action.op === "mute") m.muted = !m.muted;
    else if (action.op === "pip" && m instanceof HTMLVideoElement) {
      if (document.pictureInPictureElement === m) await document.exitPictureInPicture();
      else await m.requestPictureInPicture();
    } else if (action.op === "play") {
      if (m.paused) {
        let timer: number | undefined;
        try {
          await Promise.race([
            m.play(),
            new Promise<never>((_, reject) => {
              timer = window.setTimeout(() => {
                m.pause();
                reject(Error("timeout"));
              }, 4000);
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      } else m.pause();
    } else if (
      action.op === "seek" &&
      between(action.value, -60, 60) &&
      m.seekable.length
    ) {
      let index = m.seekable.length - 1;
      while (index > 0 && m.currentTime < m.seekable.start(index)) index--;
      m.currentTime = Math.max(
        m.seekable.start(index),
        Math.min(m.seekable.end(index), m.currentTime + action.value),
      );
    } else throw Error("unsupported");
    recent.set(m, Date.now());
    return info(m);
  }
  const containsPlayer = (node: Node) =>
    node instanceof Element &&
    (node.matches("video,audio") || !!node.querySelector("video,audio"));
  function watchPlayers(onChange: () => void) {
    const observer = new MutationObserver((records) => {
      if (
        records.some((r) =>
          [...r.addedNodes, ...r.removedNodes].some(containsPlayer),
        )
      )
        onChange();
    });
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
    });
    return observer;
  }
  let overlayObserver: MutationObserver | undefined;
  function syncOverlay() {
    if (settings.overlay && !excluded()) {
      overlayObserver ??= watchPlayers(syncOverlay);
    } else {
      overlayObserver?.disconnect();
      overlayObserver = undefined;
    }
    if (!settings.overlay || excluded() || !media().length) {
      overlay?.remove();
      overlay = undefined;
      return;
    }
    if (overlay?.isConnected) return;
    overlay = document.createElement("div");
    overlay.style.cssText =
      "all:initial!important;position:fixed!important;bottom:16px!important;right:16px!important;z-index:2147483646!important";
    const root = overlay.attachShadow({ mode: "closed" }),
      box = document.createElement("div");
    box.style.cssText =
      "display:flex;gap:4px;padding:4px;border-radius:9px;background:#193849;color:white;font:14px system-ui";
    const vi = locale(settings, navigator.language) === "vi";
    for (const [label, delta] of [
      ["−", -0.25],
      ["1×", 0],
      ["+", 0.25],
    ] as const) {
      const button = document.createElement("button");
      button.textContent = label;
      button.title =
        delta === 0
          ? vi
            ? "Tốc độ chuẩn"
            : "Normal speed"
          : delta > 0
            ? vi
              ? "Nhanh hơn"
              : "Faster"
            : vi
              ? "Chậm hơn"
              : "Slower";
      button.setAttribute("aria-label", button.title);
      button.style.cssText =
        "min-width:30px;height:30px;border:0;border-radius:5px;background:#294f60;color:white;cursor:pointer";
      button.onclick = () => {
        const m = active();
        if (m)
          void apply(m, {
            op: "speed",
            value:
              delta === 0
                ? 1
                : Math.max(0.25, Math.min(4, m.playbackRate + delta)),
          }).catch(() => {});
      };
      box.append(button);
    }
    root.append(box);
    document.documentElement.append(overlay);
  }
  async function load() {
    const generation = ++settingsGeneration;
    const { settings: raw } = await chrome.storage.local.get("settings");
    if (generation !== settingsGeneration) return;
    const before = resolved(settings, location.origin);
    const first = generation === 1;
    try {
      settings = raw === undefined ? fresh() : validate(raw);
    } catch {
      settings = fresh();
    }
    const after = resolved(settings, location.origin);
    if (
      first ||
      before?.speed !== after?.speed ||
      before?.volume !== after?.volume
    )
      media().forEach(applyProfile);
    overlay?.remove();
    overlay = undefined;
    syncOverlay();
  }
  const ready = load();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) void load();
  });
  document.addEventListener(
    "loadedmetadata",
    (e) => {
      if (e.target instanceof HTMLMediaElement) {
        applyProfile(e.target);
        syncOverlay();
      }
    },
    true,
  );
  document.addEventListener(
    "play",
    (e) => {
      if (e.target instanceof HTMLMediaElement)
        recent.set(e.target, Date.now());
    },
    true,
  );
  document.addEventListener(
    "encrypted",
    (e) => {
      if (e.target instanceof HTMLMediaElement) {
        encrypted.add(e.target);
        void chrome.runtime
          .sendMessage({ to: "worker", op: "protected" })
          .catch(() => {});
      }
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (
      !settings.shortcuts ||
      excluded() ||
      !e.isTrusted ||
      e.defaultPrevented ||
      e.isComposing ||
      e.ctrlKey ||
      e.metaKey ||
      !e.altKey ||
      !e.shiftKey
    )
      return;
    if (
      e
        .composedPath()
        .some(
          (n) =>
            n instanceof HTMLElement &&
            (n.isContentEditable ||
              n.matches(
                "input,textarea,select,button,[role=textbox],[role=combobox],[role=slider]",
              )),
        )
    )
      return;
    const delta =
      e.code === "ArrowUp" ? 0.25 : e.code === "ArrowDown" ? -0.25 : 0;
    if (!delta && e.code !== "Digit0") return;
    const m = active();
    if (!m) return;
    e.preventDefault();
    void apply(m, {
      op: "speed",
      value: delta ? Math.min(4, Math.max(0.25, m.playbackRate + delta)) : 1,
    }).catch(() => {});
  });
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "watch-media") return;
    let scheduled = 0;
    const update = () => {
      if (!scheduled)
        scheduled = window.setTimeout(() => {
          scheduled = 0;
          port.postMessage({ players: excluded() ? [] : media().map(info) });
        }, 60);
    };
    const events = [
      "ratechange",
      "volumechange",
      "playing",
      "pause",
      "ended",
      "loadedmetadata",
      "emptied",
      "encrypted",
    ];
    for (const name of events) document.addEventListener(name, update, true);
    const changes = watchPlayers(update);
    port.onDisconnect.addListener(() => {
      changes.disconnect();
      clearTimeout(scheduled);
      for (const name of events)
        document.removeEventListener(name, update, true);
    });
  });
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.to !== "player") return;
    ready
      .then(async () => {
        if (msg.op === "list") return excluded() ? [] : media().map(info);
        const m = media().find((m) => ids.get(m) === msg.id);
        if (!m) throw Error("gone");
        return apply(m, msg.action);
      })
      .then(
        (value) => reply({ ok: true, value }),
        () => reply({ ok: false }),
      );
    return true;
  });
}
install();
