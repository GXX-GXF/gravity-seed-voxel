// audio.js — every sound in the game is synthesised here with WebAudio: a mined block, a placed
// block, a harvested seed, the gravity flip, a shard, the gate and the two endings. No files.

export function createAudio() {
  let context = null;
  let master = null;
  let noiseBuffer = null;

  function ensure() {
    if (!context) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.3;
      master.connect(context.destination);
      const frames = Math.floor(context.sampleRate * 0.5);
      noiseBuffer = context.createBuffer(1, frames, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (context.state === 'suspended') context.resume();
    return context;
  }

  /** One oscillator note that glides from `start` to `end` over `duration` seconds. */
  function note(start, end, duration, { type = 'sine', gain = 0.4, delay = 0, filter = 0 } = {}) {
    const ctx = ensure();
    if (!ctx) return;
    const at = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, at);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, end), at + duration);
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    if (filter > 0) {
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(filter, at);
      lowpass.frequency.exponentialRampToValueAtTime(Math.max(80, filter * 0.35), at + duration);
      oscillator.connect(lowpass).connect(envelope);
    } else {
      oscillator.connect(envelope);
    }
    envelope.connect(master);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  }

  /** A filtered burst of noise, the body of a dig or a placement. */
  function noise(duration, { gain = 0.3, frequency = 900, q = 1.2, delay = 0 } = {}) {
    const ctx = ensure();
    if (!ctx || !noiseBuffer) return;
    const at = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(frequency, at);
    band.frequency.exponentialRampToValueAtTime(Math.max(120, frequency * 0.55), at + duration);
    band.Q.value = q;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(band).connect(envelope).connect(master);
    source.start(at);
    source.stop(at + duration + 0.02);
  }

  return {
    unlock: ensure,
    /** Mining: a gritty chip, metallic for stone, soft for turf and leaf, grainy for sand. */
    mine(key) {
      if (key === 'stone' || key === 'crystal') {
        noise(0.11, { gain: 0.34, frequency: 1750, q: 2.4 });
        note(210, 120, 0.09, { type: 'square', gain: 0.1 });
      } else if (key === 'sand') {
        noise(0.16, { gain: 0.28, frequency: 1400, q: 0.7 });
      } else {
        noise(0.12, { gain: 0.26, frequency: 760, q: 1.1 });
        note(160, 110, 0.1, { type: 'triangle', gain: 0.08 });
      }
    },
    /** Placing: a short knock with a little wood in it. */
    place() {
      noise(0.07, { gain: 0.24, frequency: 620, q: 1.6 });
      note(320, 210, 0.1, { type: 'triangle', gain: 0.16 });
    },
    /** Harvesting a seed pod: a bright pluck. */
    harvest() {
      note(620, 880, 0.13, { type: 'triangle', gain: 0.22 });
      note(880, 1180, 0.16, { type: 'sine', gain: 0.14, delay: 0.05 });
    },
    /** The flip: a deep drop under a rising shimmer, so up and down are both in the sound. */
    flip(upward) {
      const base = upward ? 150 : 210;
      note(base, upward ? 70 : 58, 0.7, { type: 'sine', gain: 0.5, filter: 900 });
      note(upward ? 240 : 300, upward ? 960 : 700, 0.55, { type: 'triangle', gain: 0.16, delay: 0.04 });
      noise(0.5, { gain: 0.2, frequency: 1500, q: 0.6 });
    },
    /** A shard taken: three clean rising notes. */
    shard() {
      note(760, 760, 0.16, { type: 'sine', gain: 0.24 });
      note(1010, 1010, 0.2, { type: 'sine', gain: 0.2, delay: 0.07 });
      note(1520, 1520, 0.26, { type: 'sine', gain: 0.16, delay: 0.14 });
    },
    /** The gate unsealing. */
    gate() {
      note(330, 660, 0.4, { type: 'triangle', gain: 0.2 });
      note(495, 990, 0.5, { type: 'sine', gain: 0.16, delay: 0.08 });
      noise(0.5, { gain: 0.14, frequency: 2400, q: 1.4 });
    },
    /** Winning: a warm major arpeggio that settles. */
    win() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((frequency, index) => {
        note(frequency, frequency, 0.55, { type: 'triangle', gain: 0.2, delay: index * 0.11 });
      });
      note(262, 262, 1.1, { type: 'sine', gain: 0.16 });
    },
    /** Falling into the void. */
    fall() {
      note(420, 60, 1.05, { type: 'sine', gain: 0.34, filter: 700 });
      noise(0.9, { gain: 0.16, frequency: 500, q: 0.5 });
    },
  };
}
