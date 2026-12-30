import { build } from "esbuild";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { zipSync } from "fflate";

async function pack(browser) {
  const firefox = browser === "firefox";
  const dir = firefox ? ".test-output/firefox-unpacked" : "dist";
  await rm(dir, { recursive: true, force: true });
  await cp("public", dir, {
    recursive: true,
    filter: (file) => !firefox || path.basename(file) !== "mixer.html",
  });
  const manifest = JSON.parse(
    await readFile(path.join(dir, "manifest.json"), "utf8"),
  );
  if (firefox) {
    delete manifest.minimum_chrome_version;
    manifest.background = { scripts: ["worker.js"] };
    manifest.permissions = manifest.permissions.filter(
      (p) => !["offscreen", "tabCapture"].includes(p),
    );
    manifest.commands = {
      _execute_action: { suggested_key: { default: "Alt+Shift+M" } },
    };
    manifest.browser_specific_settings = {
      gecko: {
        id: "mediacontrol@softwarefactory.local",
        strict_min_version: "153.0",
        data_collection_permissions: { required: ["none"] },
      },
    };
    await writeFile(
      path.join(dir, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    for (const [language, description] of [
      [
        "en",
        "Control playback speed and volume with private, local site profiles.",
      ],
      [
        "vi",
        "Điều khiển tốc độ và âm lượng với cấu hình từng trang lưu trên máy.",
      ],
    ]) {
      const filename = path.join(dir, "_locales", language, "messages.json");
      const messages = JSON.parse(await readFile(filename, "utf8"));
      messages.description.message = description;
      await writeFile(filename, JSON.stringify(messages) + "\n");
    }
  }
  const sources = ["popup", "worker", "content"];
  if (!firefox) sources.push("mixer");
  await build({
    entryPoints: sources.map((name) => "src/" + name + ".ts"),
    outdir: dir,
    bundle: true,
    format: "iife",
    target: firefox ? "firefox153" : "chrome116",
    define: {
      MEDIA_MIXER: String(!firefox),
      ...(firefox ? { chrome: "browser" } : {}),
    },
    minify: true,
    legalComments: "none",
  });
  const entries = {};
  async function collect(folder) {
    const files = await readdir(folder, { withFileTypes: true });
    for (const file of files.sort((a, b) =>
      a.name.localeCompare(b.name, "en"),
    )) {
      const full = path.join(folder, file.name);
      if (file.isDirectory()) await collect(full);
      else
        entries[path.relative(dir, full).split(path.sep).join("/")] =
          new Uint8Array(await readFile(full));
    }
  }
  await collect(dir);
  await mkdir("release", { recursive: true });
  const archive = zipSync(entries, { level: 9, mtime: new Date(2020, 0, 1) });
  const filename =
    "MediaControl-" + manifest.version + (firefox ? "-firefox.xpi" : ".zip");
  await writeFile(path.join("release", filename), archive);
  console.log(
    filename,
    Object.keys(entries).length,
    "files;",
    archive.length,
    "bytes",
  );
}
await pack("chromium");
await pack("firefox");
