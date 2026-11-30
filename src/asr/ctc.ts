// ─────────────────────────────────────────────────────────────
// Pure helpers for the on-device Omnilingual ASR (CTC) model.
// Same steps as sherpa-onnx's reference decoder:
//   audio (16 kHz mono) → zero-mean / unit-variance → model →
//   logits [1, T, V] → argmax per frame → merge repeats → drop blank (0)
// ─────────────────────────────────────────────────────────────

export const SAMPLE_RATE = 16_000;
/** The model was trained on clips up to 40 s; we window at 30 s. */
export const MAX_CHUNK_SECONDS = 30;

/** tokens.txt: "<symbol> <id>" per line; a line with only an id is the space token. */
export function parseTokens(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    const m = line.match(/^(.*)\s(\d+)$/);
    if (!m) continue;
    const sym = m[1] === '' ? ' ' : m[1];
    out[Number(m[2])] = sym;
  }
  return out;
}

/** Zero-mean, unit-variance normalisation (eps as in the reference). */
export function normalise(samples: Float32Array, eps = 1e-5): Float32Array {
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= samples.length || 1;
  let v = 0;
  for (let i = 0; i < samples.length; i++) v += (samples[i] - mean) ** 2;
  v /= samples.length || 1;
  const s = Math.sqrt(v + eps);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = (samples[i] - mean) / s;
  return out;
}

/** Greedy CTC decoding over row-major logits [T, V]. */
export function greedyDecode(logits: Float32Array, frames: number, vocab: number, tokens: string[], blank = 0): string {
  let prev = -1;
  let text = '';
  for (let t = 0; t < frames; t++) {
    let best = 0;
    let bestVal = -Infinity;
    const base = t * vocab;
    for (let v = 0; v < vocab; v++) {
      const x = logits[base + v];
      if (x > bestVal) {
        bestVal = x;
        best = v;
      }
    }
    if (best !== blank && best !== prev) {
      const sym = tokens[best] ?? '';
      if (!/^<.*>$/.test(sym) || sym.length === 1) text += sym;
    }
    prev = best;
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** Split long audio into ≤ MAX_CHUNK_SECONDS windows, cutting at the quietest point near each boundary. */
export function chunk(samples: Float32Array, sr = SAMPLE_RATE, maxSec = MAX_CHUNK_SECONDS): Float32Array[] {
  const max = Math.floor(maxSec * sr);
  if (samples.length <= max) return [samples];
  const out: Float32Array[] = [];
  const win = Math.floor(0.02 * sr);
  let start = 0;
  while (samples.length - start > max) {
    // search the last 3 s of the window for the lowest-energy 20 ms frame
    let cut = start + max;
    let bestEnergy = Infinity;
    for (let p = start + max - 3 * sr; p < start + max - win; p += win) {
      let e = 0;
      for (let i = p; i < p + win; i++) e += samples[i] * samples[i];
      if (e < bestEnergy) {
        bestEnergy = e;
        cut = p + Math.floor(win / 2);
      }
    }
    out.push(samples.subarray(start, cut));
    start = cut;
  }
  out.push(samples.subarray(start));
  return out;
}

/** Peak level (0–1) and RMS, for the recording meter and "too quiet" warnings. */
export function levels(samples: Float32Array): { peak: number; rms: number } {
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
    sum += samples[i] * samples[i];
  }
  return { peak, rms: Math.sqrt(sum / (samples.length || 1)) };
}

/** Linear-interpolation resampler (used in tests and as a fallback). */
export function resampleLinear(samples: Float32Array, from: number, to = SAMPLE_RATE): Float32Array {
  if (from === to) return samples;
  const ratio = from / to;
  const n = Math.floor(samples.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * ratio;
    const i0 = Math.floor(x);
    const i1 = Math.min(i0 + 1, samples.length - 1);
    out[i] = samples[i0] + (samples[i1] - samples[i0]) * (x - i0);
  }
  return out;
}

/** Minimal PCM WAV reader (8/16/32-bit int, 32-bit float), downmixed to mono. */
export function parseWav(buf: ArrayBuffer): { sampleRate: number; samples: Float32Array } {
  const dv = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let o = 12;
  let fmt = { format: 1, channels: 1, sampleRate: 16000, bits: 16 };
  while (o + 8 <= dv.byteLength) {
    const id = tag(o);
    const size = dv.getUint32(o + 4, true);
    if (id === 'fmt ') {
      fmt = { format: dv.getUint16(o + 8, true), channels: dv.getUint16(o + 10, true), sampleRate: dv.getUint32(o + 12, true), bits: dv.getUint16(o + 22, true) };
    } else if (id === 'data') {
      const bytes = fmt.bits / 8;
      const frames = Math.floor(size / (bytes * fmt.channels));
      const out = new Float32Array(frames);
      for (let f = 0; f < frames; f++) {
        let acc = 0;
        for (let c = 0; c < fmt.channels; c++) {
          const p = o + 8 + (f * fmt.channels + c) * bytes;
          acc +=
            fmt.format === 3 ? dv.getFloat32(p, true)
            : fmt.bits === 16 ? dv.getInt16(p, true) / 32768
            : fmt.bits === 32 ? dv.getInt32(p, true) / 2147483648
            : (dv.getUint8(p) - 128) / 128;
        }
        out[f] = acc / fmt.channels;
      }
      return { sampleRate: fmt.sampleRate, samples: out };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error('WAV file has no data chunk');
}
