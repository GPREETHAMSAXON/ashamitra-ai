// Picks the Stage 2 engine. OS1 when VITE_OS1_URL is configured,
// otherwise the built-in RuleEngine. If OS1 fails, fall back so a
// field visit is never blocked.

import type { ExtractionEngine, ExtractionRequest, ExtractionResult } from './contract';
import { OS1Engine } from './os1Engine';
import { RuleEngine } from './ruleEngine';

const ruleEngine = new RuleEngine();
const os1Url = import.meta.env.VITE_OS1_URL as string | undefined;
const os1 = os1Url ? new OS1Engine(os1Url) : null;

export const engineLabel = os1 ? `OS1 @ ${os1Url} (fallback: RuleEngine)` : `RuleEngine v${ruleEngine.version}`;

export async function runExtraction(req: ExtractionRequest): Promise<ExtractionResult & { fallbackReason?: string }> {
  if (os1) {
    try {
      return await os1.extract(req);
    } catch (err) {
      const r = await ruleEngine.extract(req);
      return { ...r, fallbackReason: err instanceof Error ? err.message : String(err) };
    }
  }
  return ruleEngine.extract(req);
}

export function activeEngines(): ExtractionEngine[] {
  return os1 ? [os1, ruleEngine] : [ruleEngine];
}
