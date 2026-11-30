// Main-thread client for the on-device ASR worker, plus microphone
// capture and audio-file decoding. Audio stays in this tab's memory.

import type { AsrWorkerOut } from './asr.worker';
import { levels, SAMPLE_RATE } from './ctc';

export type AsrStatus =
  | { state: 'idle' }
  | { state: 'missing'; message: string }
  | { state: 'loading'; loaded: number; total: number | null; phase: 'download' | 'init' }
  | { state: 'ready'; loadMs: number; threads: number; fromCache: boolean }
  | { state: 'error'; message: string };

export interface Transcript {
  text: string;
  ms: number;
  audioSec: number;
  chunks: number;
}

let worker: Worker | null = null;
let status: AsrStatus = { state: 'idle' };
const listeners = new Set<(s: AsrStatus) => void>();
const pending = new Map<number, { resolve: (t: Transcript) => void; reject: (e: Error) => void }>();
let nextId = 1;

function setStatus(s: AsrStatus) {
  status = s;
  listeners.forEach((l) => l(s));
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./asr.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<AsrWorkerOut>) => {
    const m = e.data;
    if (m.type === 'progress') setStatus({ state: 'loading', loaded: m.loaded, total: m.total, phase: m.phase });
    else if (m.type === 'ready') setStatus({ state: 'ready', loadMs: m.loadMs, threads: m.threads, fromCache: m.fromCache });
    else if (m.type === 'missing') setStatus({ state: 'missing', message: m.message });
    else if (m.type === 'result') {
      pending.get(m.id)?.resolve({ text: m.text, ms: m.ms, audioSec: m.audioSec, chunks: m.chunks });
      pending.delete(m.id);
    } else if (m.type === 'error') {
      if (m.id != null) {
        pending.get(m.id)?.reject(new Error(m.message));
        pending.delete(m.id);
      } else setStatus({ state: 'error', message: m.message });
    }
  };
  return worker;
}

export const asrStatus = () => status;
export function onAsrStatus(fn: (s: AsrStatus) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function loadAsr(): void {
  if (status.state === 'ready' || status.state === 'loading') return;
  setStatus({ state: 'loading', loaded: 0, total: null, phase: 'download' });
  getWorker().postMessage({ type: 'load' });
}

export function transcribe(samples: Float32Array): Promise<Transcript> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    // Copy so the caller's buffer stays usable; transfer the copy.
    const copy = new Float32Array(samples);
    getWorker().postMessage({ type: 'transcribe', id, samples: copy }, [copy.buffer]);
  });
}

// ── Audio in ─────────────────────────────────────────────────

async function toMono16k(buffer: AudioBuffer): Promise<Float32Array> {
  const frames = Math.ceil((buffer.duration * SAMPLE_RATE));
  const off = new OfflineAudioContext(1, Math.max(1, frames), SAMPLE_RATE);
  const src = off.createBufferSource();
  src.buffer = buffer; // multi-channel input is down-mixed to the 1-channel context
  src.connect(off.destination);
  src.start();
  return (await off.startRendering()).getChannelData(0).slice();
}

/** Decode any audio file the browser understands (WAV, MP3, M4A, OGG…) to 16 kHz mono. */
export async function decodeFile(file: File): Promise<Float32Array> {
  const ctx = new AudioContext();
  try {
    return await toMono16k(await ctx.decodeAudioData(await file.arrayBuffer()));
  } finally {
    void ctx.close();
  }
}

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('ashamitra-tap', Tap);`;

export interface Recording {
  /** Current input level 0–1, for the meter. */
  level: () => number;
  seconds: () => number;
  stop: () => Promise<Float32Array>;
  cancel: () => void;
}

/** Record from the microphone with the browser's local echo/noise suppression. */
export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'ashamitra-tap');
  const parts: Float32Array[] = [];
  let total = 0;
  let last = 0;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    parts.push(e.data);
    total += e.data.length;
    last = levels(e.data).peak;
  };
  src.connect(node);
  const close = () => {
    src.disconnect();
    node.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
  return {
    level: () => last,
    seconds: () => total / ctx.sampleRate,
    cancel: close,
    stop: async () => {
      close();
      const all = new Float32Array(total);
      let o = 0;
      for (const p of parts) {
        all.set(p, o);
        o += p.length;
      }
      const buf = new AudioBuffer({ length: Math.max(1, all.length), numberOfChannels: 1, sampleRate: ctx.sampleRate });
      buf.copyToChannel(all, 0);
      return toMono16k(buf);
    },
  };
}
