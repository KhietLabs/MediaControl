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

type Palette = [string, string, string];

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

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  let h = 0,
    s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

function hashPalette(seedText: string): Palette {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const base = Math.abs(h) % 360;
  return [
    `hsl(${base}, 88%, 58%)`,
    `hsl(${(base + 48) % 360}, 90%, 54%)`,
    `hsl(${(base + 295) % 360}, 84%, 60%)`,
  ];
}

function samplePixelsToPalette(data: Uint8ClampedArray, fallbackSeed: string): Palette {
  // 12 hue buckets (30 deg each) weighted by vibrance so LED glow is always rich & vivid
  const buckets = Array.from({ length: 12 }, (_, i) => ({
    idx: i,
    weight: 0,
    hSum: 0,
    sSum: 0,
    lSum: 0,
    count: 0,
  }));
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (l < 10 || l > 93 || s < 14) continue;
    const b = buckets[Math.floor(h / 30) % 12];
    const vibrance = (s / 100) * (1 - Math.abs(l - 52) / 60);
    b.weight += Math.max(0.05, vibrance);
    b.hSum += h;
    b.sSum += s;
    b.lSum += l;
    b.count++;
  }
  const ranked = buckets.filter((b) => b.count > 0).sort((a, b) => b.weight - a.weight);
  if (!ranked.length) return hashPalette(fallbackSeed);
  const picked = [ranked[0], ranked[1] ?? ranked[0], ranked[2] ?? ranked[0]];
  return picked.map((b, idx) => {
    const avgH = (Math.round(b.hSum / b.count) + (idx === 1 && ranked.length < 2 ? 42 : idx === 2 && ranked.length < 3 ? 310 : 0)) % 360;
    const vividS = Math.min(96, Math.max(72, Math.round(b.sSum / b.count) + 16));
    const vividL = Math.min(66, Math.max(50, Math.round(b.lSum / b.count)));
    return `hsl(${avgH}, ${vividS}%, ${vividL}%)`;
  }) as Palette;
}

function findTrackMeta(m: HTMLMediaElement): { title: string; artist: string; artwork: string } {
  const ms = navigator.mediaSession?.metadata;
  let artwork = "";
  if (ms?.artwork?.length) {
    const last = ms.artwork[ms.artwork.length - 1];
    if (last?.src) artwork = last.src;
  }
  if (!artwork && /(^|\.)youtube\.com$/i.test(location.hostname)) {
    const vid = new URLSearchParams(location.search).get("v");
    if (vid && /^[\w-]{6,20}$/.test(vid)) {
      artwork = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
    }
  }
  if (!artwork && m instanceof HTMLVideoElement && m.poster) {
    artwork = m.poster;
  }
  if (!artwork) {
    const og = document
      .querySelector<HTMLMetaElement>('meta[property="og:image"], meta[name="twitter:image"]')
      ?.getAttribute("content");
    if (og && /^https?:\/\//i.test(og)) artwork = og;
  }
  const rawDocTitle = (document.title || "").replace(/\s*[-·|]\s*(YouTube|Spotify|SoundCloud|Apple Music).*$/i, "").trim();
  const title = (ms?.title || rawDocTitle || m.getAttribute("aria-label") || m.title || "Audio Stream").slice(0, 110);
  const artist = (ms?.artist || ms?.album || location.hostname.replace(/^www\./, "")).slice(0, 80);
  return { title, artist, artwork };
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
    encrypted = new WeakSet<HTMLMediaElement>(),
    artPaletteCache = new Map<string, Palette>();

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
    const meta = findTrackMeta(m);
    return {
      id: ids.get(m)!,
      title: meta.title,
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
    box.style.setProperty("box-shadow", "0 24px 90px rgba(0,0,0,0.88)", "important");
    cinemaElevated = box;
    cinemaTarget = m;

    const bg = document.createElement("div");
    bg.style.cssText =
      "all:initial!important;position:fixed!important;inset:0!important;background:rgba(3,8,12,0.87)!important;backdrop-filter:blur(4px)!important;z-index:2147483640!important;cursor:pointer!important;transition:opacity .25s!important";
    bg.title = "Click anywhere to exit Cinema mode";
    bg.onclick = () => stopCinema();
    document.documentElement.append(bg);
    cinemaBackdrop = bg;
  }

  async function computeLivePalette(m: HTMLMediaElement, artworkUrl: string, seed: string): Promise<Palette> {
    const canvas = document.createElement("canvas");
    canvas.width = 28;
    canvas.height = 28;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return hashPalette(seed);

    // 1. Try live video frame first for real-time Ambilight scene sync!
    if (m instanceof HTMLVideoElement && m.readyState >= 2 && m.videoWidth > 0) {
      try {
        ctx.drawImage(m, 0, 0, 28, 28);
        const px = ctx.getImageData(0, 0, 28, 28).data;
        const pal = samplePixelsToPalette(px, seed);
        if (pal) return pal;
      } catch {
        /* cross-origin MSE stream; fall through to cover artwork */
      }
    }

    // 2. Sample album cover / thumbnail artwork via CORS-anonymous Image
    if (artworkUrl) {
      const cached = artPaletteCache.get(artworkUrl);
      if (cached) return cached;
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => reject(Error("timeout")), 2500);
          img.onload = () => {
            clearTimeout(timer);
            resolve();
          };
          img.onerror = () => {
            clearTimeout(timer);
            reject(Error("cors"));
          };
          img.src = artworkUrl;
        });
        ctx.drawImage(img, 0, 0, 28, 28);
        const px = ctx.getImageData(0, 0, 28, 28).data;
        const pal = samplePixelsToPalette(px, seed);
        artPaletteCache.set(artworkUrl, pal);
        return pal;
      } catch {
        /* fall back to deterministic harmonic triad */
      }
    }
    return hashPalette(seed);
  }

  function toggleVinyl(m: HTMLMediaElement) {
    const st = getExtra(m);
    if (st.vinyl) {
      st.vinylClean?.();
      st.vinyl = false;
      return;
    }

    const isVideo = m instanceof HTMLVideoElement;
    const prevOpacity = isVideo ? m.style.opacity : "";
    if (isVideo && m.getBoundingClientRect().width >= 160) {
      m.style.setProperty("opacity", "0.02", "important");
    }

    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "closed" });
    const vi = locale(settings, navigator.language) === "vi";

    let moodIndex = 0; // 0 = Auto Chameleon Sync, 1 = Cyberpunk Neon, 2 = Sunset GT, 3 = Emerald Studio
    const MOODS: { name: string; colors: Palette | null }[] = [
      { name: vi ? "🌈 Tự hòa màu ảnh bìa" : "🌈 Auto Cover Sync", colors: null },
      { name: "🔮 Cyberpunk LED", colors: ["hsl(292, 92%, 60%)", "hsl(190, 95%, 54%)", "hsl(338, 92%, 58%)"] },
      { name: "🔥 Sunset GT LED", colors: ["hsl(16, 95%, 58%)", "hsl(42, 96%, 55%)", "hsl(335, 88%, 56%)"] },
      { name: "🌲 Emerald Studio", colors: ["hsl(160, 88%, 48%)", "hsl(82, 88%, 62%)", "hsl(188, 86%, 50%)"] },
    ];

    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          position: fixed;
          z-index: 2147483643;
          pointer-events: none;
          --c1: #ff4d79;
          --c2: #7c3aed;
          --c3: #06b6d4;
        }
        /* Outer Diffused Ambilight Car-LED Halo bleeding onto surrounding page */
        .ambilight-halo {
          position: absolute;
          inset: -26px;
          border-radius: 28px;
          background: conic-gradient(from 0deg, var(--c1), var(--c2), var(--c3), var(--c1));
          filter: blur(34px);
          opacity: 0.62;
          animation: ledSpin 7s linear infinite;
          pointer-events: none;
          z-index: 0;
          transition: background 0.9s ease;
        }
        .ambilight-halo[data-paused="true"] { opacity: 0.28; animation-play-state: paused; }

        /* Chasing Interior Car-LED Neon Bezel */
        .led-frame {
          position: relative;
          width: 100%;
          height: 100%;
          border-radius: 16px;
          padding: 2.5px;
          box-sizing: border-box;
          overflow: hidden;
          z-index: 1;
          box-shadow: 0 22px 60px rgba(0,0,0,0.72);
        }
        .led-beam {
          position: absolute;
          inset: -60%;
          background: conic-gradient(
            from 0deg,
            var(--c1) 0deg,
            var(--c2) 95deg,
            var(--c3) 190deg,
            rgba(255,255,255,0.12) 265deg,
            var(--c1) 360deg
          );
          animation: ledSpin 4.2s linear infinite;
        }
        .led-beam[data-paused="true"] { animation-play-state: paused; }
        @keyframes ledSpin { to { transform: rotate(360deg); } }

        .deck {
          position: relative;
          width: 100%;
          height: 100%;
          box-sizing: border-box;
          border-radius: 14px;
          background: #070b10;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: clamp(18px, 4.2vw, 46px);
          padding: clamp(14px, 3vw, 28px) clamp(18px, 4vw, 36px);
          color: #ffffff;
          font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
          overflow: hidden;
        }

        /* Blurred Album-Art + Fluid Chameleon Aurora Mesh */
        .art-backdrop {
          position: absolute;
          inset: -25%;
          background-size: cover;
          background-position: center;
          filter: blur(42px) saturate(1.9) brightness(0.38);
          transform: scale(1.18);
          opacity: 0.85;
          transition: background-image 0.8s ease;
          z-index: 0;
        }
        .aurora {
          position: absolute;
          inset: 0;
          background:
            radial-gradient(circle at 22% 28%, color-mix(in srgb, var(--c1) 48%, transparent) 0%, transparent 58%),
            radial-gradient(circle at 80% 30%, color-mix(in srgb, var(--c2) 44%, transparent) 0%, transparent 56%),
            radial-gradient(circle at 58% 84%, color-mix(in srgb, var(--c3) 42%, transparent) 0%, transparent 60%);
          mix-blend-mode: screen;
          animation: auroraFloat 8s ease-in-out infinite alternate;
          z-index: 1;
        }
        @keyframes auroraFloat {
          from { transform: scale(1) translate3d(-2%, -1%, 0); }
          to   { transform: scale(1.09) translate3d(2%, 2%, 0); }
        }

        /* Turntable Platter + Tonearm */
        .platter-stage {
          position: relative;
          z-index: 2;
          flex: none;
          width: min(230px, 43%);
          aspect-ratio: 1 / 1;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .platter-glow {
          position: absolute;
          inset: -10%;
          border-radius: 50%;
          background: radial-gradient(circle, color-mix(in srgb, var(--c1) 52%, transparent), color-mix(in srgb, var(--c2) 28%, transparent) 55%, transparent 74%);
          filter: blur(16px);
          animation: pulseGlow 2.4s ease-in-out infinite alternate;
        }
        @keyframes pulseGlow {
          from { transform: scale(0.95); opacity: 0.7; }
          to   { transform: scale(1.06); opacity: 1; }
        }

        .disc {
          position: relative;
          width: 100%;
          height: 100%;
          border-radius: 50%;
          background:
            radial-gradient(circle, transparent 0 43%, rgba(0,0,0,0.85) 43.2% 45.5%, transparent 45.8%),
            repeating-radial-gradient(circle, #181c22 0 1.8px, #0a0d10 1.8px 4.2px);
          box-shadow:
            0 20px 48px rgba(0,0,0,0.78),
            0 0 0 2px rgba(255,255,255,0.12),
            0 0 28px color-mix(in srgb, var(--c1) 38%, transparent);
          animation: vinylSpin 4.8s linear infinite;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .disc[data-paused="true"] { animation-play-state: paused; }
        @keyframes vinylSpin { to { transform: rotate(360deg); } }

        /* Center Album-Art Label inside the Vinyl */
        .cover-label {
          width: 45%;
          height: 45%;
          border-radius: 50%;
          background-color: #16222a;
          background-image: linear-gradient(135deg, var(--c1), var(--c2), var(--c3));
          background-size: cover;
          background-position: center;
          box-shadow: 0 0 0 3px rgba(255,255,255,0.22), inset 0 0 14px rgba(0,0,0,0.45);
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        /* Authentic Vinyl Spindle Hole */
        .spindle {
          width: 15%;
          height: 15%;
          border-radius: 50%;
          background: #06090d;
          box-shadow: 0 0 0 2.5px rgba(255,255,255,0.55);
        }

        /* Stationary Anisotropic Light Sheen across Grooves */
        .sheen {
          position: absolute;
          inset: 0;
          border-radius: 50%;
          pointer-events: none;
          background: conic-gradient(
            from 32deg,
            transparent 0deg,
            rgba(255,255,255,0.16) 22deg,
            transparent 48deg,
            transparent 180deg,
            rgba(255,255,255,0.14) 202deg,
            transparent 230deg
          );
        }

        /* Minimalist Pivoting Metallic Tonearm */
        .tonearm {
          position: absolute;
          top: -4%;
          right: -6%;
          width: 34%;
          height: 68%;
          pointer-events: none;
          transform-origin: 78% 14%;
          transform: rotate(20deg);
          transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
          filter: drop-shadow(0 6px 10px rgba(0,0,0,0.65));
        }
        .tonearm[data-paused="true"] {
          transform: rotate(2deg);
        }

        /* Track Info & Reactive Equalizer Column */
        .meta {
          position: relative;
          z-index: 2;
          min-width: 0;
          max-width: 410px;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .pill-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
        }
        .badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 11px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 750;
          letter-spacing: 0.07em;
          text-transform: uppercase;
          background: rgba(255,255,255,0.11);
          border: 1px solid color-mix(in srgb, var(--c1) 65%, rgba(255,255,255,0.25));
          color: #ffffff;
          backdrop-filter: blur(10px);
        }
        .led-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: var(--c1);
          box-shadow: 0 0 10px var(--c1);
        }
        .title {
          font-size: clamp(16px, 2.2vw, 23px);
          font-weight: 800;
          line-height: 1.22;
          letter-spacing: -0.025em;
          text-shadow: 0 2px 14px rgba(0,0,0,0.55);
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .artist {
          font-size: 13px;
          font-weight: 600;
          color: rgba(255,255,255,0.76);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* Chameleon Gradient Spectrum Wave */
        .bars {
          display: flex;
          align-items: flex-end;
          gap: 4px;
          height: 24px;
          margin: 3px 0;
        }
        .bars i {
          display: block;
          width: 4.5px;
          border-radius: 99px;
          background: linear-gradient(to top, var(--c2), var(--c1), var(--c3));
          box-shadow: 0 0 10px color-mix(in srgb, var(--c1) 50%, transparent);
          animation: eqBounce 0.82s ease-in-out infinite alternate;
        }
        .bars[data-paused="true"] i {
          animation-play-state: paused;
          height: 4px !important;
        }
        .bars i:nth-child(1){height:10px;animation-delay:.00s}
        .bars i:nth-child(2){height:21px;animation-delay:.12s}
        .bars i:nth-child(3){height:15px;animation-delay:.26s}
        .bars i:nth-child(4){height:24px;animation-delay:.08s}
        .bars i:nth-child(5){height:13px;animation-delay:.22s}
        .bars i:nth-child(6){height:20px;animation-delay:.36s}
        .bars i:nth-child(7){height:9px;animation-delay:.18s}
        .bars i:nth-child(8){height:22px;animation-delay:.31s}
        .bars i:nth-child(9){height:14px;animation-delay:.14s}
        .bars i:nth-child(10){height:18px;animation-delay:.28s}
        .bars i:nth-child(11){height:11px;animation-delay:.06s}
        .bars i:nth-child(12){height:16px;animation-delay:.24s}
        @keyframes eqBounce {
          from { transform: scaleY(0.28); }
          to   { transform: scaleY(1); }
        }

        .time {
          font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
          font-size: 12.5px;
          color: rgba(255,255,255,0.84);
        }
        .btns {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          pointer-events: auto;
          margin-top: 4px;
        }
        button {
          border: 1px solid rgba(255,255,255,0.24);
          background: rgba(255,255,255,0.11);
          backdrop-filter: blur(12px);
          color: #ffffff;
          padding: 6px 12px;
          border-radius: 10px;
          font: 650 12px "Inter", "Segoe UI", system-ui, sans-serif;
          cursor: pointer;
          transition: transform 0.14s, background 0.18s, border-color 0.18s;
        }
        button.primary {
          background: linear-gradient(135deg, color-mix(in srgb, var(--c1) 82%, #000), color-mix(in srgb, var(--c2) 82%, #000));
          border-color: rgba(255,255,255,0.42);
          box-shadow: 0 6px 18px color-mix(in srgb, var(--c1) 36%, transparent);
        }
        button:hover {
          background: rgba(255,255,255,0.22);
          transform: translateY(-1px);
        }
      </style>

      <div class="ambilight-halo" id="halo"></div>
      <div class="led-frame">
        <div class="led-beam" id="beam"></div>
        <div class="deck">
          <div class="art-backdrop" id="backdrop"></div>
          <div class="aurora"></div>

          <div class="platter-stage">
            <div class="platter-glow"></div>
            <div class="disc" id="disc">
              <div class="cover-label" id="coverLabel">
                <div class="spindle"></div>
              </div>
            </div>
            <div class="sheen"></div>
            <svg class="tonearm" id="tonearm" viewBox="0 0 100 180" fill="none">
              <circle cx="78" cy="24" r="14" fill="#1e293b" stroke="rgba(255,255,255,0.45)" stroke-width="2.5"/>
              <circle cx="78" cy="24" r="5" fill="#e2e8f0"/>
              <path d="M78 24 L66 112 Q63 132 45 148" stroke="#cbd5e1" stroke-width="4.5" stroke-linecap="round"/>
              <rect x="34" y="143" width="16" height="10" rx="2.5" transform="rotate(-36 34 143)" fill="#f8fafc"/>
            </svg>
          </div>

          <div class="meta">
            <div class="pill-row">
              <span class="badge"><span class="led-dot"></span><span id="badgeText">CHAMELEON VINYL · AMBILIGHT LED</span></span>
            </div>
            <div class="title" id="title"></div>
            <div class="artist" id="artist"></div>
            <div class="bars" id="bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
            <div class="time" id="clock">00:00</div>
            <div class="btns">
              <button class="primary" id="playBtn"></button>
              <button id="moodBtn"></button>
              <button id="exitBtn">${vi ? "✕ Tắt Đĩa nhạc" : "✕ Exit Vinyl"}</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const discEl = shadow.getElementById("disc")!;
    const tonearmEl = shadow.getElementById("tonearm")!;
    const haloEl = shadow.getElementById("halo")!;
    const beamEl = shadow.getElementById("beam")!;
    const coverLabelEl = shadow.getElementById("coverLabel")!;
    const backdropEl = shadow.getElementById("backdrop")!;
    const barsEl = shadow.getElementById("bars")!;
    const titleEl = shadow.getElementById("title")!;
    const artistEl = shadow.getElementById("artist")!;
    const clockEl = shadow.getElementById("clock")!;
    const playBtn = shadow.getElementById("playBtn")!;
    const moodBtn = shadow.getElementById("moodBtn")!;
    const exitBtn = shadow.getElementById("exitBtn")!;

    let lastArt = "";
    let lastSampleAt = 0;
    let autoColors: Palette = ["#ff4d79", "#7c3aed", "#06b6d4"];

    const applyColors = (pal: Palette) => {
      host.style.setProperty("--c1", pal[0]);
      host.style.setProperty("--c2", pal[1]);
      host.style.setProperty("--c3", pal[2]);
    };

    const refreshChameleon = async (meta: { title: string; artist: string; artwork: string }, force = false) => {
      const now = Date.now();
      const artChanged = meta.artwork !== lastArt;
      if (artChanged) {
        lastArt = meta.artwork;
        const cssUrl = meta.artwork ? `url("${meta.artwork.replace(/"/g, "%22")}")` : "";
        coverLabelEl.style.backgroundImage = cssUrl || "linear-gradient(135deg, var(--c1), var(--c2), var(--c3))";
        backdropEl.style.backgroundImage = cssUrl;
      }
      if (moodIndex !== 0) {
        applyColors(MOODS[moodIndex].colors!);
        return;
      }
      // Resample every 2.2s if live video (for real-time Ambilight scene color shifts!) or whenever track/art changes
      if (force || artChanged || (isVideo && now - lastSampleAt > 2200) || lastSampleAt === 0) {
        lastSampleAt = now;
        autoColors = await computeLivePalette(m, meta.artwork, meta.title + "|" + meta.artist);
        if (moodIndex === 0) applyColors(autoColors);
      }
    };

    const syncDeck = () => {
      if (!m.isConnected) {
        cleanup();
        return;
      }
      const r = isVideo ? m.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      if (isVideo && r.width >= 160 && r.height >= 120) {
        const h = Math.max(120, r.height - (r.height > 210 ? 44 : 0));
        host.style.display = "block";
        host.style.left = `${r.left}px`;
        host.style.top = `${r.top}px`;
        host.style.width = `${r.width}px`;
        host.style.height = `${h}px`;
      } else {
        // Floating Car-LED Turntable Dock for Spotify Web, SoundCloud, & <audio> players!
        const w = Math.min(540, window.innerWidth - 32);
        host.style.display = "block";
        host.style.right = "20px";
        host.style.bottom = "84px";
        host.style.left = "auto";
        host.style.top = "auto";
        host.style.width = `${w}px`;
        host.style.height = "248px";
      }

      const paused = m.paused || m.ended;
      for (const el of [discEl, tonearmEl, barsEl, haloEl, beamEl]) {
        el.setAttribute("data-paused", String(paused));
      }

      const meta = findTrackMeta(m);
      titleEl.textContent = meta.title;
      artistEl.textContent = meta.artist;
      void refreshChameleon(meta);

      const dur = Number.isFinite(m.duration) && m.duration > 0 ? ` / ${fmtTime(m.duration)}` : "";
      const loopTag =
        st.loopA !== null && st.loopB !== null
          ? ` · 🔁 ${fmtTime(st.loopA)}–${fmtTime(st.loopB)}`
          : "";
      clockEl.textContent = `${fmtTime(m.currentTime)}${dur} · ${m.playbackRate}×${loopTag}`;
      playBtn.textContent = paused ? (vi ? "▶ Phát" : "▶ Play") : (vi ? "⏸ Tạm dừng" : "⏸ Pause");
      moodBtn.textContent = MOODS[moodIndex].name;
    };

    playBtn.onclick = (ev) => {
      ev.stopPropagation();
      if (m.paused) void m.play().catch(() => {});
      else m.pause();
      syncDeck();
    };
    moodBtn.onclick = (ev) => {
      ev.stopPropagation();
      moodIndex = (moodIndex + 1) % MOODS.length;
      if (moodIndex === 0) applyColors(autoColors);
      else applyColors(MOODS[moodIndex].colors!);
      syncDeck();
    };
    exitBtn.onclick = (ev) => {
      ev.stopPropagation();
      cleanup();
    };

    const raf = window.setInterval(syncDeck, 260);
    window.addEventListener("scroll", syncDeck, true);
    window.addEventListener("resize", syncDeck);

    function cleanup() {
      clearInterval(raf);
      window.removeEventListener("scroll", syncDeck, true);
      window.removeEventListener("resize", syncDeck);
      host.remove();
      if (isVideo) m.style.opacity = prevOpacity;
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
      "display:flex;align-items:center;gap:4px;padding:5px 7px;border-radius:999px;background:rgba(8,14,20,0.92);border:1px solid rgba(255,255,255,0.22);box-shadow:0 10px 28px rgba(0,0,0,0.5);color:white;font:600 12.5px system-ui,sans-serif;backdrop-filter:blur(10px)";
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
      ["💿", "vinyl", vi ? "Đĩa nhạc LED hòa màu" : "Chameleon LED Vinyl"],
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
