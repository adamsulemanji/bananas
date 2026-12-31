// Sound effects, made on the spot so there's nothing to download.
type Sound = 'place' | 'shuffle' | 'dump' | 'nope' | 'peel' | 'win';

const MUTE_KEY = 'bananagrams_muted';
let audio: AudioContext | null = null;

export const isMuted = (): boolean =>
  typeof window !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';

export function setMuted(muted: boolean): void {
  localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
}

// A short burst of filtered noise: a tile knocking on the table.
function knock(context: AudioContext, delay: number, pitch: number, volume: number) {
  const length = 0.05;
  const buffer = context.createBuffer(1, context.sampleRate * length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 6;
  }
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  filter.Q.value = 1.5;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(context.currentTime + delay);
}

// A soft plucked note, like a toy xylophone.
function note(context: AudioContext, delay: number, frequency: number, volume = 0.16) {
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + 0.36);
}

const SOUNDS: Record<Sound, (context: AudioContext) => void> = {
  place: (c) => knock(c, 0, 1500 + Math.random() * 700, 0.9),
  shuffle: (c) => {
    for (let i = 0; i < 7; i++) knock(c, i * 0.035, 1200 + Math.random() * 1400, 0.45);
  },
  dump: (c) => [0, 0.09, 0.16, 0.23].forEach((t, i) => knock(c, t, i ? 1900 : 700, 0.8)),
  nope: (c) => [0, 0.1].forEach((t) => note(c, t, 165, 0.12)),
  peel: (c) => [523, 659, 784].forEach((f, i) => note(c, i * 0.08, f)),
  win: (c) => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => note(c, i * 0.11, f)),
};

export function playSound(sound: Sound): void {
  if (isMuted()) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    SOUNDS[sound](audio);
  } catch {
    // Sound is a nicety; never let it break a move.
  }
}
