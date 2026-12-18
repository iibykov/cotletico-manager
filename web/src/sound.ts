// Synthetic stadium bed. All nodes are local and start only on a user gesture.
export class StadiumAudio {
  ctx = new AudioContext();
  master = this.ctx.createGain();
  swell = this.ctx.createGain();
  constructor() {
    const c = this.ctx;
    this.master.connect(c.destination);
    this.master.gain.value = 0.18;
    this.swell.connect(this.master);
    this.swell.gain.value = 0.12;
    for (const [hz, q] of [
      [330, 0.9],
      [660, 1.3],
      [1450, 1.8],
      [2700, 1.2],
    ]) {
      const src = c.createBufferSource(),
        filter = c.createBiquadFilter();
      const buffer = c.createBuffer(
        2,
        Math.round(c.sampleRate * 3.7),
        c.sampleRate,
      );
      for (let j = 0; j < 2; j++) {
        const data = buffer.getChannelData(j);
        for (let n = 0; n < data.length; n++) data[n] = 2 * Math.random() - 1;
      }
      src.buffer = buffer;
      src.loop = true;
      filter.type = "bandpass";
      filter.frequency.value = hz;
      filter.Q.value = q;
      src.connect(filter).connect(this.swell);
      src.start();
    }
    void c.resume();
  }
  volume(level: number) {
    this.master.gain.setTargetAtTime(level * 0.003, this.ctx.currentTime, 0.05);
  }
  whistle(delay: number) {
    const c = this.ctx,
      osc = c.createOscillator(),
      gain = c.createGain(),
      now = c.currentTime + delay;
    osc.frequency.setValueAtTime(2640, now);
    osc.frequency.linearRampToValueAtTime(2830, now + 0.08);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.3);
  }
  react(kinds: string[]) {
    const c = this.ctx,
      now = c.currentTime,
      vol = this.swell.gain;
    if (
      kinds.some((k) => ["free", "red", "penalty", "half", "end"].includes(k))
    )
      this.whistle(0);
    if (kinds.includes("end")) {
      this.whistle(0.32);
      this.whistle(0.64);
    }
    const goal = kinds.some((k) => ["own", "goal", "converted"].includes(k));
    const chance = kinds.some((k) =>
      [
        "save",
        "missed",
        "disallowed",
        "woodwork",
        "clearance",
        "wide",
      ].includes(k),
    );
    if (!goal && !chance) return;
    vol.cancelScheduledValues(now);
    vol.setValueAtTime(vol.value, now);
    vol.linearRampToValueAtTime(goal ? 1.45 : 0.64, now + 0.19);
    vol.setTargetAtTime(0.12, now + (goal ? 1.25 : 0.32), 0.58);
    if (goal) this.whistle(0.82);
  }
  close() {
    void this.ctx.close();
  }
}
