import { type AudioShape } from "./core";
export function audioChain(context: BaseAudioContext, source: AudioNode) {
  const filters = (["lowshelf", "peaking", "highshelf"] as const).map(
    (type, i) => {
      const f = context.createBiquadFilter();
      f.type = type;
      f.frequency.value = [180, 1800, 4800][i];
      f.Q.value = 0.8;
      return f;
    },
  );
  const gain = context.createGain(),
    compressor = context.createDynamicsCompressor(),
    limiter = context.createDynamicsCompressor();
  compressor.knee.value = 12;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.18;
  limiter.threshold.value = -1;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.09;
  const chain = [
    source,
    ...filters,
    compressor,
    gain,
    limiter,
    context.destination,
  ];
  chain.slice(0, -1).forEach((node, i) => node.connect(chain[i + 1]));
  return (s: AudioShape) => {
    const t = context.currentTime;
    [s.bass, s.mid, s.treble].forEach((db, i) =>
      filters[i].gain.setTargetAtTime(db, t, 0.012),
    );
    gain.gain.setTargetAtTime(s.gain, t, 0.012);
    compressor.threshold.setTargetAtTime(s.compress ? -20 : 0, t, 0.012);
    compressor.ratio.setTargetAtTime(s.compress ? 4 : 1, t, 0.012);
  };
}
