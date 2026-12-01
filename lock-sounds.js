let audioContext;
let master;
let grain;
let latestTick = -Infinity;

export async function prepareLockAudio() {
  try {
    const AudioEngine = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioEngine) return false;
    if (!audioContext || audioContext.state === "closed") {
      audioContext = new AudioEngine();
      master = audioContext.createGain();
      master.gain.value = 0.7;
      master.connect(audioContext.destination);
      const length = Math.ceil(audioContext.sampleRate * 0.1);
      grain = audioContext.createBuffer(1, length, audioContext.sampleRate);
      const samples = grain.getChannelData(0);
      for (let index = 0; index < length; index += 1) {
        samples[index] = Math.random() * 2 - 1;
      }
      latestTick = -Infinity;
    }
    if (audioContext.state !== "running") await audioContext.resume();
    return audioContext.state === "running";
  } catch {
    return false;
  }
}

function envelope(at, length, peak, attack) {
  const gain = audioContext.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(master);
  return gain;
}

function tone(at, length, frequency, peak, type = "sine", attack = 0.005) {
  const oscillator = audioContext.createOscillator();
  const gain = envelope(at, length, peak, attack);
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  oscillator.connect(gain);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  oscillator.start(at);
  oscillator.stop(at + length + 0.005);
}

function metal(at, length, frequency, peak) {
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = envelope(at, length, peak, 0.002);
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(frequency, at);
  filter.Q.value = 1.35;
  source.buffer = grain;
  source.connect(filter);
  filter.connect(gain);
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  source.start(at, 0, length);
}

function latch(at, strength) {
  metal(at, 0.04, 2110, 0.1 * strength);
  tone(at, 0.075, 506, 0.07 * strength, "triangle");
  tone(at + 0.03, 0.09, 283, 0.065 * strength, "triangle");
  metal(at + 0.031, 0.05, 860, 0.12 * strength);
}

const effects = {
  tick(at) {
    if (at - latestTick < 0.046) return;
    latestTick = at;
    metal(at, 0.025, 2850, 0.055);
    tone(at, 0.043, 1031, 0.025, "triangle");
  },
  turn(at) {
    metal(at, 0.052, 1270, 0.068);
    tone(at, 0.086, 317, 0.068, "triangle");
    latch(at + 0.07, 0.65);
  },
  open(at) {
    latch(at, 1);
    // A rising D major voicing leaves a soft bell tail after the latch releases.
    [293.66, 369.99, 440, 587.33].forEach((note, index) => {
      const onset = at + 0.105 + index * 0.085;
      tone(onset, 0.93 + index * 0.08, note, 0.088 - index * 0.01, "sine", 0.014);
      tone(onset, 0.47, note * 2.01, 0.022, "sine", 0.009);
      tone(onset, 0.24, note * 3.78, 0.01);
    });
  },
  wrong(at) {
    [0, 0.055, 0.12].forEach((offset, index) => {
      metal(at + offset, 0.041, 1850 - index * 370, 0.06);
      tone(at + offset, 0.063, 242 - index * 31, 0.043, "triangle");
    });
  },
};

export async function playLockSound(kind) {
  const effect = Object.hasOwn(effects, kind) ? effects[kind] : null;
  if (!effect) return;
  try {
    if (audioContext?.state !== "running" && !await prepareLockAudio()) return;
    effect(audioContext.currentTime + 0.008);
  } catch {
    // Audio may become unavailable while the device is on a call or locked.
  }
}
