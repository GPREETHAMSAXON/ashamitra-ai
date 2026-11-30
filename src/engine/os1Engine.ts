// ─────────────────────────────────────────────────────────────
// OS1Engine — HTTP adapter to your OS1 FastAPI server.
// Enabled when VITE_OS1_URL is set (e.g. http://localhost:8000).
// Keep the server on localhost / the same device so transcripts
// never leave it.
//
// Request/response mapping lives in toOs1Request / fromOs1Response.
// When the OS1 /v1/systemone schema is frozen, edit only those two
// functions — everything else already speaks the shared contract.
// ─────────────────────────────────────────────────────────────

import {
  capConfidence,
  type ExtractionEngine,
  type ExtractionRequest,
  type ExtractionResult,
  type FieldAnswer,
} from './contract';

/** Assumed OS1 wire format: state + typed questions → per-question distributions. */
interface Os1Request {
  state: { text: string; language: string; dialect?: string; date: string };
  questions: { id: string; type: string; text: string; options?: string[]; unit?: string; range?: [number, number] }[];
}

interface Os1Response {
  answers: {
    id: string;
    value: string | number | boolean | null;
    probability: number;
    distribution?: { label: string; p: number }[];
    span?: string;
  }[];
  model?: { name: string; version: string };
}

export function toOs1Request(req: ExtractionRequest): Os1Request {
  return {
    state: {
      text: req.state.transcript,
      language: req.state.language,
      dialect: req.state.dialect,
      date: req.state.visitDate,
    },
    questions: req.questions.map((q) => ({
      id: q.id,
      type: q.type,
      text: q.prompt,
      options: q.options,
      unit: q.unit,
      range: q.range,
    })),
  };
}

export function fromOs1Response(res: Os1Response): FieldAnswer[] {
  return res.answers.map((a) => ({
    id: a.id,
    value: a.value,
    confidence: capConfidence(a.probability),
    distribution: a.distribution,
    evidence: a.span,
    source: 'engine',
  }));
}

export class OS1Engine implements ExtractionEngine {
  readonly name = 'OS1';
  version = 'remote';

  constructor(private readonly baseUrl: string, private readonly timeoutMs = 5000) {}

  async extract(req: ExtractionRequest): Promise<ExtractionResult> {
    const t0 = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/v1/systemone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toOs1Request(req)),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`OS1 server returned ${res.status}`);
      const body = (await res.json()) as Os1Response;
      if (body.model?.version) this.version = body.model.version;
      return {
        answers: fromOs1Response(body),
        latencyMs: performance.now() - t0,
        engine: { name: body.model?.name ?? this.name, version: this.version },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
