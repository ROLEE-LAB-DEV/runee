// Regenerate Android's WAV files from the Web Audio score: node tools/render-sfx.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ATTACK_SECONDS, EFFECT_GAIN, EFFECT_NOTES, MIN_NOTE_GAIN } from '../app/core/sfx.js';

const SAMPLE_RATE = 24000;
const TAU = 2 * Math.PI;
const destination = new URL('../app/assets/sfx/', import.meta.url);

export function renderWav(notes) {
  const end = Math.max(...notes.map(([at, , length]) => at + length));
  const frames = new Float64Array(Math.ceil(end * SAMPLE_RATE));

  for (const [at, hz, length, gain, wave, to = hz] of notes) {
    const rate = Math.log(to / hz) / length;
    for (let i = Math.ceil(at * SAMPLE_RATE); i < frames.length; i++) {
      const time = i / SAMPLE_RATE - at;
      if (time >= length) break;
      const cycles = rate === 0 ? hz * time : hz * Math.expm1(rate * time) / rate;
      const phase = TAU * cycles;
      const envelope = time < ATTACK_SECONDS
        ? MIN_NOTE_GAIN * (gain / MIN_NOTE_GAIN) ** (time / ATTACK_SECONDS)
        : gain * (MIN_NOTE_GAIN / gain) ** ((time - ATTACK_SECONDS) / (length - ATTACK_SECONDS));
      let sample = Math.sin(phase);
      if (wave === 'triangle') {
        const frequency = hz * Math.exp(rate * time);
        // The odd harmonics alternate in sign. Keep them below Nyquist.
        let sign = -1;
        for (let harmonic = 3; harmonic * frequency < SAMPLE_RATE / 2; harmonic += 2) {
          sample += sign * Math.sin(harmonic * phase) / harmonic ** 2;
          sign *= -1;
        }
        sample *= 8 / Math.PI ** 2;
      }
      frames[i] += sample * envelope * EFFECT_GAIN;
    }
  }

  const wav = Buffer.alloc(44 + frames.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  frames.forEach((sample, i) => {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2);
  });
  return wav;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  mkdirSync(destination, { recursive: true });
  for (const [kind, notes] of Object.entries(EFFECT_NOTES)) {
    writeFileSync(new URL(kind + '.wav', destination), renderWav(notes));
  }
}
