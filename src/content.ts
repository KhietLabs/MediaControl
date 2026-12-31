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

type ExtraState = {
  vinyl: boolean;
  loopA: number | null;
  loopB: number | null;
  vinylHost?: HTMLElement;
  vinylClean?: () => void;
};

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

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
    recent = new WeakMap<HTMLMediaElement, number>(),
    extras = new WeakMap<HTMLMediaElement, ExtraState>(),
    encrypted = new WeakSet<HTMLMediaElement>();

  let serial = 0,
    settings: Settings = fresh(),
    overlay: HTMLElement | undefined,
    cinemaBackdrop: HTMLElement | undefined,
    cinemaTarget: HTMLMediaElement | undefined,
    cinemaElevated: HTMLElement | undefined,
    cinemaPrevStyle = "",
    settingsGeneration = 0;

  const getExtra = (m: HTMLMediaElement): ExtraState => {
    let st = extras.get(m);
    if (!st) {
      st = { vinyl: false, loopA: null, loopB: null };
      extras.set(m, st);
    }
    return st;
  };

  const media = () =>
    Array.from(document.querySelectorAll<HTMLMediaElement>("video,audio"));
  const excluded = () => settings.excluded.includes(location.origin);

  function info(m: HTMLMediaElement): Player {
    if (!ids.has(m)) ids.set(m, String(++serial));
    const rect = m.getBoundingClientRect();
    const st = getExtra(m);
    return {
      id: ids.get(m)!,
      title: (
        m.getAttribute("aria-label") ||
        m.title ||
        m.querySelector("track[label]")?.getAttribute("label") ||
        document.title ||
        ""
      ).slice(0, 100),
      video: m instanceof HTMLVideoElement,
      playing: !m.paused && !m.ended,
      speed: m.playbackRate,
      volume: m.volume,
      muted: m.muted,
      seekable: m.seekable.length > 0,
      protected: !!m.mediaKeys || encrypted.has(m),
      vinyl: st.vinyl,
      cinema: cinemaTarget === m && !!cinemaBackdrop?.isConnected,
      loopA: st.loopA,
      loopB: st.loopB,
      currentTime: Number.isFinite(m.currentTime) ? Math.round(m.currentTime * 10) / 10 : 0,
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

  function stopCinema() {
    if (cinemaElevated) {
      cinemaElevated.style.cssText = cinemaPrevStyle;
      cinemaElevated = undefined;
    }
    cinemaBackdrop?.remove();
    cinemaBackdrop = undefined;
    cinemaTarget = undefined;
  }

  function toggleCinema(m: HTMLMediaElement) {
    if (cinemaTarget === m && cinemaBackdrop?.isConnected) {
      stopCinema();
      return;
    }
    stopCinema();
    if (!(m instanceof HTMLVideoElement)) return;
    let box: HTMLElement = m;
    const p = m.parentElement;
    if (p && p !== document.body && p !== document.documentElement) {
      const pr = p.getBoundingClientRect();
      const mr = m.getBoundingClientRect();
      if (pr.width <= mr.width * 1.15 && pr.height <= mr.height * 1.2) box = p;
    }
    cinemaPrevStyle = box.style.cssText;
    if (getComputedStyle(box).position === "static") {
      box.style.setProperty("position", "relative", "important");
    }
    box.style.setProperty("z-index", "2147483641", "important");
    box.style.setProperty("box-shadow", "0 24px 80px rgba(0,0,0,0.85)", "important");
    cinemaElevated = box;
    cinemaTarget = m;

    const bg = document.createElement("div");
    bg.style.cssText =
      "all:initial!important;position:fixed!important;inset:0!important;background:rgba(3,10,13,0.86)!important;backdrop-filter:blur(3px)!important;z-index:2147483640!important;cursor:pointer!important;transition:opacity .2s!important";
    bg.title = "Click anywhere to exit Cinema mode";
    bg.onclick = () => stopCinema();
    document.documentElement.append(bg);
    cinemaBackdrop = bg;
  }

  function toggleVinyl(m: HTMLMediaElement) {
    if (!(m instanceof HTMLVideoElement)) return;
    const st = getExtra(m);
    if (st.vinyl) {
      st.vinylClean?.();
      st.vinyl = false;
      return;
    }
    const prevOpacity = m.style.opacity;
    m.style.setProperty("opacity", "0.02", "important");

    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "closed" });
    const vi = locale(settings, navigator.language) === "vi";

    shadow.innerHTML = `
      <style>
        :host { all: initial; position: fixed; z-index: 2147483643; pointer-events: none; }
        .deck {
          width: 100%; height: 100%; box-sizing: border-box;
          background: radial-gradient(circle at 30% 25%, #0f3d42 0%, #071d21 60%, #041114 100%);
          border-radius: 12px; border: 1px solid rgba(52,211,153,0.28);
          display: flex; align-items: center; justify-content: center; gap: clamp(16px, 4vw, 42px);
          padding: 18px 26px; color: #f4fffc; font-family: "Inter", "Segoe UI", system-ui, sans-serif;
          overflow: hidden; box-shadow: inset 0 0 60px rgba(0,0,0,0.65);
        }
        .disc-wrap { position: relative; flex: none; width: min(210px, 44%); aspect-ratio: 1/1; display:flex; align-items:center; justify-content:center; }
        .disc {
          width: 100%; height: 100%; border-radius: 50%;
          background:
            radial-gradient(circle, #062126 0 15%, #34d399 15.5% 17%, #0d7a5f 17.5% 31%, #111618 31.5% 33%,
              repeating-radial-gradient(circle, #141c1f 0 2px, #0b1012 2px 4px));
          background:
            radial-gradient(circle, #05181b 0 11%, #bef264 11.5% 13.5%, #0d7a5f 14% 30%, transparent 30.5%),
            repeating-radial-gradient(circle, #192428 0 2px, #0b1113 2px 5px);
          box-shadow: 0 16px 40px rgba(0,0,0,0.65), 0 0 0 2px rgba(110,231,183,0.22);
          animation: spin 4.5s linear infinite;
          position: relative;
        }
        .disc::after {
          content: ""; position: absolute; inset: 0; border-radius: 50%;
          background: conic-gradient(from 35deg, transparent 0deg, rgba(255,255,255,0.11) 25deg, transparent 55deg, transparent 180deg, rgba(110,231,183,0.12) 210deg, transparent 245deg);
        }
        .disc[data-paused="true"] { animation-play-state: paused; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .meta { min-width: 0; max-width: 380px; display: flex; flex-direction: column; gap: 8px; }
        .badge {
          display: inline-flex; align-items: center; gap: 6px; width: fit-content;
          padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;
          letter-spacing: 0.07em; background: rgba(52,211,153,0.16); border: 1px solid rgba(52,211,153,0.45); color: #86efac;
        }
        .title { font-size: clamp(15px, 2vw, 21px); font-weight: 750; line-height: 1.25; letter-spacing: -0.02em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .time { font-family: "JetBrains Mono", Consolas, monospace; font-size: 13px; color: #99d5c9; }
        .bars { display: flex; align-items: flex-end; gap: 4px; height: 22px; margin: 2px 0; }
        .bars i { display: block; width: 4px; border-radius: 3px; background: linear-gradient(to top, #0d7a5f, #bef264); animation: eq 0.9s ease-in-out infinite alternate; }
        .bars[data-paused="true"] i { animation-play-state: paused; height: 4px !important; }
        .bars i:nth-child(1){height:9px;animation-delay:.0s} .bars i:nth-child(2){height:18px;animation-delay:.15s}
        .bars i:nth-child(3){height:13px;animation-delay:.3s} .bars i:nth-child(4){height:21px;animation-delay:.1s}
        .bars i:nth-child(5){height:11px;animation-delay:.25s} .bars i:nth-child(6){height:17px;animation-delay:.4s}
        .bars i:nth-child(7){height:8px;animation-delay:.2s}  .bars i:nth-child(8){height:15px;animation-delay:.35s}
        @keyframes eq { from { transform: scaleY(0.35); } to { transform: scaleY(1); } }
        .btns { display: flex; gap: 8px; pointer-events: auto; margin-top: 4px; }
        button {
          border: 1px solid rgba(110,231,183,0.4); background: rgba(255,255,255,0.1); color: #fff;
          padding: 6px 13px; border-radius: 9px; font: 600 12.5px system-ui, sans-serif; cursor: pointer;
        }
        button.primary { background: #0d7a5f; border-color: #10b981; }
        button:hover { background: rgba(52,211,153,0.28); }
      </style>
      <div class="deck">
        <div class="disc-wrap"><div class="disc" id="disc"></div></div>
        <div class="meta">
          <span class="badge" id="badge">● VINYL AUDIO-ONLY · GPU SAVER</span>
          <div class="title" id="title"></div>
          <div class="bars" id="bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
          <div class="time" id="clock">00:00</div>
          <div class="btns">
            <button class="primary" id="playBtn"></button>
            <button id="exitBtn">${vi ? "Hiện lại Video" : "Restore Video"}</button>
          </div>
        </div>
      </div>
    `;

    const discEl = shadow.getElementById("disc")!;
    const barsEl = shadow.getElementById("bars")!;
    const titleEl = shadow.getElementById("title")!;
    const clockEl = shadow.getElementById("clock")!;
    const badgeEl = shadow.getElementById("badge")!;
    const playBtn = shadow.getElementById("playBtn")!;
    const exitBtn = shadow.getElementById("exitBtn")!;

    const syncDeck = () => {
      if (!m.isConnected) {
        cleanup();
        return;
      }
      const r = m.getBoundingClientRect();
      // Keep bottom 44px clear so native video timeline/ad skip buttons remain clickable!
      const h = Math.max(0, r.height - (r.height > 180 ? 44 : 0));
      if (r.width < 80 || h < 60) {
        host.style.display = "none";
        return;
      }
      host.style.display = "block";
      host.style.left = `${r.left}px`;
      host.style.top = `${r.top}px`;
      host.style.width = `${r.width}px`;
      host.style.height = `${h}px`;

      const paused = m.paused || m.ended;
      discEl.setAttribute("data-paused", String(paused));
      barsEl.setAttribute("data-paused", String(paused));
      titleEl.textContent = (document.title || m.title || "Audio Stream").replace(/ - YouTube$/i, "");
      const dur = Number.isFinite(m.duration) && m.duration > 0 ? ` / ${fmtTime(m.duration)}` : "";
      const loopTag =
        st.loopA !== null && st.loopB !== null
          ? ` · 🔁 ${fmtTime(st.loopA)}–${fmtTime(st.loopB)}`
          : "";
      clockEl.textContent = `${fmtTime(m.currentTime)}${dur} · ${m.playbackRate}×${loopTag}`;
      badgeEl.textContent = vi
        ? "● ĐĨA NHẠC VINYL · TIẾT KIỆM GPU"
        : "● VINYL AUDIO-ONLY · GPU SAVER";
      playBtn.textContent = paused ? (vi ? "▶ Phát" : "▶ Play") : (vi ? "⏸ Tạm dừng" : "⏸ Pause");
    };

    playBtn.onclick = (ev) => {
      ev.stopPropagation();
      if (m.paused) void m.play().catch(() => {});
      else m.pause();
      syncDeck();
    };
    exitBtn.onclick = (ev) => {
      ev.stopPropagation();
      cleanup();
    };

    const raf = window.setInterval(syncDeck, 250);
    window.addEventListener("scroll", syncDeck, true);
    window.addEventListener("resize", syncDeck);

    function cleanup() {
      clearInterval(raf);
      window.removeEventListener("scroll", syncDeck, true);
      window.removeEventListener("resize", syncDeck);
      host.remove();
      m.style.opacity = prevOpacity;
      st.vinyl = false;
      st.vinylHost = undefined;
      st.vinylClean = undefined;
    }

    st.vinyl = true;
    st.vinylHost = host;
    st.vinylClean = cleanup;
    document.documentElement.append(host);
    syncDeck();
  }

  function snapshotFrame(m: HTMLMediaElement) {
    if (!(m instanceof HTMLVideoElement) || !m.videoWidth || !m.videoHeight)
      throw Error("unsupported");
    const canvas = document.createElement("canvas");
    canvas.width = m.videoWidth;
    canvas.height = m.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("unsupported");
    ctx.drawImage(m, 0, 0, canvas.width, canvas.height);
    let dataUrl: string;
    try {
      dataUrl = canvas.toDataURL("image/png");
    } catch {
      throw Error("protected");
    }
    const stamp = fmtTime(m.currentTime).replace(/:/g, "m") + "s";
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `khietlabs-frame-${stamp}.png`;
    a.click();
  }

  // Global A-B loop enforcement
  document.addEventListener(
    "timeupdate",
    (e) => {
      if (!(e.target instanceof HTMLMediaElement)) return;
      const st = extras.get(e.target);
      if (
        st &&
        st.loopA !== null &&
        st.loopB !== null &&
        st.loopB > st.loopA + 0.25 &&
        e.target.currentTime >= st.loopB
      ) {
        e.target.currentTime = st.loopA;
      }
    },
    true,
  );

  async function apply(m: HTMLMediaElement, action: Action) {
    if (excluded()) throw Error("excluded");
    const st = getExtra(m);
    if (action.op === "speed" && between(action.value, 0.25, 4))
      m.playbackRate = action.value;
    else if (action.op === "volume" && between(action.value, 0, 1)) {
      m.volume = action.value;
      if (action.value > 0) m.muted = false;
    } else if (action.op === "mute") m.muted = !m.muted;
    else if (action.op === "pip" && m instanceof HTMLVideoElement) {
      if (document.pictureInPictureElement === m)
        await document.exitPictureInPicture();
      else await m.requestPictureInPicture();
    } else if (action.op === "vinyl") {
      toggleVinyl(m);
    } else if (action.op === "cinema") {
      toggleCinema(m);
    } else if (action.op === "markA") {
      st.loopA = Math.round(m.currentTime * 10) / 10;
      if (st.loopB !== null && st.loopB <= st.loopA + 0.25) st.loopB = null;
    } else if (action.op === "markB") {
      const now = Math.round(m.currentTime * 10) / 10;
      if (st.loopA === null) st.loopA = Math.max(0, now - 5);
      if (now > st.loopA + 0.25) st.loopB = now;
    } else if (action.op === "clearLoop") {
      st.loopA = null;
      st.loopB = null;
    } else if (action.op === "snapshot") {
      snapshotFrame(m);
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
      "display:flex;align-items:center;gap:4px;padding:5px 7px;border-radius:999px;background:rgba(6,33,38,0.92);border:1px solid rgba(52,211,153,0.45);box-shadow:0 10px 26px rgba(0,0,0,0.4);color:white;font:600 12.5px system-ui,sans-serif;backdrop-filter:blur(8px)";
    const vi = locale(settings, navigator.language) === "vi";
    const btnStyle =
      "min-width:28px;height:28px;padding:0 7px;border:0;border-radius:999px;background:rgba(255,255,255,0.1);color:white;font:inherit;cursor:pointer";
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
            ? "Tốc độ 1×"
            : "Reset 1×"
          : delta > 0
            ? vi
              ? "Nhanh hơn"
              : "Faster"
            : vi
              ? "Chậm hơn"
              : "Slower";
      button.style.cssText = btnStyle;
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
    for (const [icon, op, tip] of [
      ["💿", "vinyl", vi ? "Chế độ Đĩa nhạc Vinyl" : "Vinyl Audio-Only Mode"],
      ["🌙", "cinema", vi ? "Tắt đèn Rạp phim" : "Cinema Dimmer"],
    ] as const) {
      const b = document.createElement("button");
      b.textContent = icon;
      b.title = tip;
      b.style.cssText = btnStyle;
      b.onclick = () => {
        const m = active();
        if (m) void apply(m, { op }).catch(() => {});
      };
      box.append(b);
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
