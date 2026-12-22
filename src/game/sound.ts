/**
 * Lightweight Web Audio synthesizer for game SFX (click, gem, bomb, apple, dice roll, crash boom, cashout).
 * Safe in browsers without audio permission or muted state.
 */

let audioCtx: AudioContext | null = null;
let mutedState = false;

function getCtx(): AudioContext | null {
  if (mutedState || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      audioCtx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted(): boolean {
  return mutedState;
}

export function setSoundMuted(muted: boolean): void {
  mutedState = muted;
}

function playTone(freq: number, endFreq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  } catch {
    // ignore audio errors
  }
}

export const sfx = {
  click: () => playTone(520, 320, 0.06, 'triangle', 0.045),
  gem: (step = 1) => playTone(440 + step * 55, 760 + step * 70, 0.16, 'sine', 0.07),
  apple: (step = 1) => playTone(480 + step * 45, 780 + step * 60, 0.15, 'triangle', 0.07),
  cashout: () => {
    playTone(523, 659, 0.11, 'sine', 0.07);
    setTimeout(() => playTone(659, 1046, 0.22, 'sine', 0.08), 80);
  },
  diceRoll: () => {
    for (let i = 0; i < 4; i++) {
      setTimeout(() => playTone(180 + Math.random() * 140, 110, 0.055, 'square', 0.03), i * 80);
    }
  },
  win: () => {
    playTone(440, 660, 0.12, 'triangle', 0.07);
    setTimeout(() => playTone(660, 880, 0.18, 'triangle', 0.075), 90);
  },
  lose: () => playTone(240, 75, 0.28, 'sawtooth', 0.07),
  crashBoom: () => {
    const ctx = getCtx();
    if (!ctx) return;
    try {
      const len = Math.floor(ctx.sampleRate * 0.45);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.14));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(75, ctx.currentTime + 0.42);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.24, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();
    } catch {
      // ignore
    }
  },
};
