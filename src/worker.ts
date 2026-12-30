import {
  change,
  flat,
  fresh,
  origin,
  shape,
  validate,
  type Player,
} from "./core";
let queue = Promise.resolve();
function ordered<T>(job: () => Promise<T>) {
  const result = queue.then(job);
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
const settings = async () => {
  const s = (await chrome.storage.local.get("settings")).settings;
  if (s === undefined) return fresh();
  try {
    return validate(s);
  } catch {
    return fresh();
  }
};
async function reconcile() {
  const matches =
    (await chrome.permissions.getAll()).origins?.filter((x) =>
      /^https?:\/\//.test(x),
    ) ?? [];
  const registered =
    (
      await chrome.scripting.getRegisteredContentScripts({
        ids: ["auto-media"],
      })
    ).length > 0;
  const script = {
    id: "auto-media",
    matches,
    allFrames: true,
    js: ["content.js"],
    runAt: "document_idle" as const,
  };
  if (!matches.length) {
    if (registered)
      await chrome.scripting.unregisterContentScripts({ ids: [script.id] });
  } else if (registered) await chrome.scripting.updateContentScripts([script]);
  else await chrome.scripting.registerContentScripts([script]);
}
for (const event of [chrome.permissions.onAdded, chrome.permissions.onRemoved])
  event.addListener(() => {
    void ordered(reconcile);
  });
chrome.runtime.onInstalled.addListener(() => {
  void ordered(reconcile);
});
chrome.runtime.onStartup.addListener(() => {
  void ordered(reconcile);
});
async function mixer(op: string, tab: number, extra = {}) {
  const response = await chrome.runtime.sendMessage({
    to: "mixer",
    op,
    tab,
    ...extra,
  });
  if (!response?.ok) throw Error("audio");
  return response.value;
}
async function hasMixer() {
  return (
    MEDIA_MIXER &&
    (
      await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      })
    ).length > 0
  );
}
async function closeIdle() {
  if (!(await mixer("list", 0)).length) await chrome.offscreen.closeDocument();
}
async function stop(tab: number) {
  if (await hasMixer()) {
    await mixer("stop", tab);
    await closeIdle();
  }
}
if (MEDIA_MIXER) {
  chrome.tabs.onUpdated.addListener((tab, change) => {
    if (change.status === "loading") void ordered(() => stop(tab));
  });
  chrome.tabs.onRemoved.addListener((tab) => {
    void ordered(() => stop(tab));
  });
}
async function target(tab: number, site: string) {
  const t = await chrome.tabs.get(tab);
  if (!t.url || !origin(site) || new URL(t.url).origin !== site)
    throw Error("access");
}
async function players(tab: number, site: string) {
  await target(tab, site);
  let frames;
  try {
    frames = await chrome.scripting.executeScript({
      target: { tabId: tab, allFrames: true },
      files: ["content.js"],
    });
  } catch {
    frames = await chrome.scripting.executeScript({
      target: { tabId: tab },
      files: ["content.js"],
    });
  }
  const groups = await Promise.all(
    frames.map(async (f) => {
      try {
        const res = await chrome.tabs.sendMessage(
          tab,
          { to: "player", op: "list" },
          { documentId: f.documentId },
        );
        return res.ok
          ? (res.value as Player[]).map((p) => ({
              ...p,
              documentId: f.documentId,
              frame: f.frameId,
            }))
          : [];
      } catch {
        return [];
      }
    }),
  );
  return {
    items: groups.flat(),
    documents: frames.map((f) => ({
      documentId: f.documentId,
      frame: f.frameId,
    })),
  };
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== "worker" || sender.id !== chrome.runtime.id) return;
  const trusted = sender.url === chrome.runtime.getURL("popup.html");
  const ended =
    msg.op === "ended" && sender.url === chrome.runtime.getURL("mixer.html");
  const protectedMedia = msg.op === "protected" && sender.tab?.id !== undefined;
  if (!trusted && !ended && !protectedMedia) return;
  ordered(async () => {
    const { tab, site, op } = msg;
    if (ended || protectedMedia) {
      await stop(protectedMedia ? sender.tab!.id! : tab);
      return;
    }
    if (op === "get") return settings();
    if (op === "write") {
      const next = change(await settings(), msg.kind, msg.value, site);
      await chrome.storage.local.set({ settings: next });
      if (msg.kind === "reset") {
        const origins = (await chrome.permissions.getAll()).origins ?? [];
        if (origins.length) await chrome.permissions.remove({ origins });
        await reconcile();
      }
      if (
        (await hasMixer()) &&
        ["reset", "exclude", "import"].includes(msg.kind)
      ) {
        for (const id of await mixer("list", 0)) {
          const url = (await chrome.tabs.get(id).catch(() => null))?.url;
          if (
            msg.kind === "reset" ||
            !url ||
            next.excluded.includes(new URL(url).origin)
          )
            await mixer("stop", id);
        }
        await closeIdle();
      }
      return next;
    }
    if (op === "register") {
      await reconcile();
      return;
    }
    await target(tab, site);
    if (op === "stop") {
      await stop(tab);
      return null;
    }
    if (op === "status")
      return (await hasMixer()) ? mixer("status", tab) : null;
    if ((await settings()).excluded.includes(site)) throw Error("excluded");
    if (op === "list") return players(tab, site);
    if (op === "action") {
      const res = await chrome.tabs.sendMessage(
        tab,
        { to: "player", op: "action", id: msg.id, action: msg.action },
        { documentId: msg.documentId },
      );
      if (!res?.ok) throw Error("gone");
      return res.value;
    }
    if (MEDIA_MIXER && (op === "start" || op === "adjust")) {
      if (!shape(msg.shape)) throw Error("shape");
      if (op === "adjust") return mixer("adjust", tab, { shape: msg.shape });
      const { items: list } = await players(tab, site);
      if (!list.length || list.some((m) => m.protected))
        throw Error("protected");
      if (!(await hasMixer()))
        await chrome.offscreen.createDocument({
          url: "mixer.html",
          reasons: [chrome.offscreen.Reason.USER_MEDIA],
          justification: "Play the user-enabled tab equalizer locally.",
        });
      try {
        if (await mixer("status", tab))
          return mixer("adjust", tab, { shape: msg.shape });
        const stream = await chrome.tabCapture.getMediaStreamId({
          targetTabId: tab,
        });
        return await mixer("start", tab, { stream, shape: msg.shape ?? flat });
      } finally {
        await closeIdle();
      }
    }
    throw Error("request");
  }).then(
    (value) => reply({ ok: true, value }),
    (error) =>
      reply({
        ok: false,
        error: error instanceof Error ? error.message : "request",
      }),
  );
  return true;
});
