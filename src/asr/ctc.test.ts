import { describe, expect, it } from 'vitest';
import { chunk, greedyDecode, levels, normalise, parseTokens, parseWav, resampleLinear, SAMPLE_RATE } from './ctc';

describe('tokens', () => {
  it('parses symbols, the bare-id space line and specials', () => {
    const t = parseTokens('<s> 0\n<pad> 1\n</s> 2\n<unk> 3\n 4\na 5\nబ 6\n');
    expect(t[0]).toBe('<s>');
    expect(t[4]).toBe(' ');
    expect(t[5]).toBe('a');
    expect(t[6]).toBe('బ');
  });
});

describe('greedy CTC', () => {
  const tokens = ['<s>', '<pad>', '</s>', '<unk>', ' ', 'h', 'i'];
  const V = tokens.length;
  const frames = (ids: number[]) => {
    const l = new Float32Array(ids.length * V).fill(-5);
    ids.forEach((id, t) => (l[t * V + id] = 5));
    return l;
  };
  it('merges repeats, drops blanks and keeps doubled letters separated by blank', () => {
    expect(greedyDecode(frames([0, 5, 5, 0, 6, 6, 4, 5, 0, 5]), 10, V, tokens)).toBe('hi hh');
  });
  it('drops special tokens and trims spaces', () => {
    expect(greedyDecode(frames([4, 3, 5, 6, 4, 4]), 6, V, tokens)).toBe('hi');
  });
});

describe('audio helpers', () => {
  it('normalises to zero mean and unit variance', () => {
    const x = normalise(new Float32Array([1, 2, 3, 4, 5]));
    const mean = x.reduce((a, b) => a + b, 0) / x.length;
    const v = x.reduce((a, b) => a + (b - mean) ** 2, 0) / x.length;
    expect(Math.abs(mean)).toBeLessThan(1e-6);
    expect(v).toBeCloseTo(1, 3);
  });
  it('resamples 48 kHz to 16 kHz', () => {
    expect(resampleLinear(new Float32Array(48000), 48000).length).toBe(SAMPLE_RATE);
  });
  it('chunks long audio into ≤ 30 s windows without losing samples', () => {
    const x = new Float32Array(75 * SAMPLE_RATE).map((_, i) => Math.sin(i / 10) * (i % 16000 < 800 ? 0.001 : 0.5));
    const parts = chunk(x);
    expect(parts.every((p) => p.length <= 30 * SAMPLE_RATE)).toBe(true);
    expect(parts.reduce((a, p) => a + p.length, 0)).toBe(x.length);
  });
  it('reports levels', () => {
    expect(levels(new Float32Array([0, 0.5, -1])).peak).toBe(1);
  });
  it('reads a 16-bit stereo WAV and downmixes', () => {
    const n = 4;
    const buf = new ArrayBuffer(44 + n * 4);
    const dv = new DataView(buf);
    const w = (o: number, s: string) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, 8000, true);
    dv.setUint32(28, 32000, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) { dv.setInt16(44 + i * 4, 16384, true); dv.setInt16(46 + i * 4, 0, true); }
    const r = parseWav(buf);
    expect(r.sampleRate).toBe(8000);
    expect(r.samples.length).toBe(n);
    expect(r.samples[0]).toBeCloseTo(0.25, 3);
  });
});
