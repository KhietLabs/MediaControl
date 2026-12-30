import { audioChain } from "./audio";
import { shape, type AudioShape } from "./core";
type Session = {
  stream: MediaStream;
  context: AudioContext;
  apply: (s: AudioShape) => void;
  settings: AudioShape;
};
const sessions = new Map<number, Session>();
async function stop(id: number) {
  const s = sessions.get(id);
  if (s) {
    sessions.delete(id);
    s.stream.getTracks().forEach((t) => t.stop());
    await s.context.close();
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== "mixer" || sender.id !== chrome.runtime.id || sender.tab)
    return;
  (async () => {
    const id = msg.tab as number;
    if (msg.op === "list") return [...sessions.keys()];
    if (msg.op === "stop") {
      await stop(id);
      return;
    }
    const s = sessions.get(id);
    if (msg.op === "status") return s?.settings ?? null;
    if (!shape(msg.shape)) throw Error("shape");
    if (s) {
      s.apply(msg.shape);
      s.settings = msg.shape;
      return s.settings;
    }
    if (msg.op !== "start") throw Error("inactive");
    const capture = navigator.mediaDevices.getUserMedia({
      video: false,
      audio: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: msg.stream,
        },
      } as MediaTrackConstraints,
    });
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let timer: number | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(Error("audio-timeout")), 5000);
    });
    try {
      stream = await Promise.race([capture, deadline]);
      context = new AudioContext();
      const apply = audioChain(
        context,
        context.createMediaStreamSource(stream),
      );
      apply(msg.shape);
      await Promise.race([context.resume(), deadline]);
      if (context.state !== "running") throw Error("audio");
      sessions.set(id, { stream, context, apply, settings: msg.shape });
      stream.getAudioTracks()[0].addEventListener(
        "ended",
        () => {
          void chrome.runtime.sendMessage({
            to: "worker",
            op: "ended",
            tab: id,
          });
        },
        { once: true },
      );
      return msg.shape;
    } catch (error) {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      else
        void capture.then(
          (late) => late.getTracks().forEach((t) => t.stop()),
          () => {},
        );
      if (context) await context.close();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  })().then(
    (value) => reply({ ok: true, value }),
    () => reply({ ok: false }),
  );
  return true;
});
