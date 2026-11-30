// ─────────────────────────────────────────────────────────────
// On-device speech-to-text worker.
// Model: Meta Omnilingual ASR CTC 300M v2 (int8), Apache-2.0, as
// exported by sherpa-onnx. Runtime: onnxruntime-web (WebAssembly),
// with its .wasm served from this app — no CDN, no API, no upload.
// The model is read from the app's own /models folder and cached
// in Cache Storage so later sessions work fully offline.
// ─────────────────────────────────────────────────────────────

/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { chunk, greedyDecode, normalise, parseTokens, SAMPLE_RATE } from './ctc';

// Where the model files live. Default: served by this app from public/models (npm run fetch:asr).
// A hosted deploy can point VITE_ASR_MODEL_URL at a CORS-enabled host it controls; only the
// model weights are downloaded from there, never patient audio.
export const MODEL_DIR = ((import.meta.env.VITE_ASR_MODEL_URL as string | undefined) || '/models/omnilingual-300m').replace(/\/+$/, '');
const CACHE = 'ashamitra-asr-v1';

type In = { type: 'load' } | { type: 'transcribe'; id: number; samples: Float32Array };
export type AsrWorkerOut =
  | { type: 'progress'; loaded: number; total: number | null; phase: 'download' | 'init' }
  | { type: 'ready'; loadMs: number; threads: number; fromCache: boolean }
  | { type: 'missing'; message: string }
  | { type: 'result'; id: number; text: string; ms: number; audioSec: number; chunks: number }
  | { type: 'error'; id?: number; message: string };

const post = (m: AsrWorkerOut) => (self as unknown as Worker).postMessage(m);

let session: ort.InferenceSession | null = null;
let tokens: string[] = [];
let loading: Promise<void> | null = null;

ort.env.wasm.wasmPaths = { wasm: ortWasm, mjs: ortMjs };
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;

async function fetchCached(url: string, onProgress?: (loaded: number, total: number | null) => void): Promise<{ bytes: Uint8Array; fromCache: boolean }> {
  const cache = 'caches' in self ? await caches.open(CACHE) : null;
  const hit = await cache?.match(url);
  if (hit) return { bytes: new Uint8Array(await hit.arrayBuffer()), fromCache: true };

  const res = await fetch(url);
  if (!res.ok || !res.body) throw Object.assign(new Error(`HTTP ${res.status} for ${url}`), { status: res.status });
  const total = Number(res.headers.get('content-length')) || null;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const bytes = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) {
    bytes.set(p, o);
    o += p.length;
  }
  await cache?.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => undefined);
  return { bytes, fromCache: false };
}

async function load(): Promise<void> {
  const t0 = performance.now();
  // Cheap existence check so a missing model gives setup instructions, not a stack trace.
  const head = await fetch(`${MODEL_DIR}/tokens.txt`, { method: 'HEAD' }).catch(() => null);
  const cached = 'caches' in self && (await (await caches.open(CACHE)).match(`${MODEL_DIR}/model.int8.onnx`));
  // SPA hosts answer unknown paths with index.html (200), so an HTML reply also means "not there".
  const present = !!head && head.ok && !(head.headers.get('content-type') ?? '').includes('text/html');
  if (!cached && !present) {
    post({ type: 'missing', message: 'On-device speech model not found. Locally: run "npm run fetch:asr" once, then reload. Hosted deploys: set VITE_ASR_MODEL_URL to where the model is served. Sample and typed input work without it.' });
    throw new Error('missing');
  }
  const tok = await fetchCached(`${MODEL_DIR}/tokens.txt`);
  tokens = parseTokens(new TextDecoder().decode(tok.bytes));
  const model = await fetchCached(`${MODEL_DIR}/model.int8.onnx`, (loaded, total) => post({ type: 'progress', loaded, total, phase: 'download' }));
  post({ type: 'progress', loaded: 1, total: 1, phase: 'init' });
  session = await ort.InferenceSession.create(model.bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  post({ type: 'ready', loadMs: performance.now() - t0, threads: ort.env.wasm.numThreads as number, fromCache: model.fromCache });
}

async function transcribe(id: number, samples: Float32Array) {
  if (!session) throw new Error('Model not loaded');
  const t0 = performance.now();
  const parts = chunk(samples);
  const texts: string[] = [];
  for (const part of parts) {
    if (part.length < SAMPLE_RATE * 0.3) continue; // ignore < 0.3 s tails
    const x = normalise(part);
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, x.length]) });
    const lg = out[session.outputNames[0]];
    const [, T, V] = lg.dims as number[];
    texts.push(greedyDecode(lg.data as Float32Array, T, V, tokens));
  }
  post({ type: 'result', id, text: texts.join(' ').trim(), ms: performance.now() - t0, audioSec: samples.length / SAMPLE_RATE, chunks: parts.length });
}

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      loading ??= load().catch((err) => {
        loading = null;
        throw err;
      });
      await loading;
    } else if (m.type === 'transcribe') {
      await transcribe(m.id, m.samples);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message !== 'missing') post({ type: 'error', id: m.type === 'transcribe' ? m.id : undefined, message });
  }
};
