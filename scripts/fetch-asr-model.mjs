// One-time download of the on-device speech model into public/models.
// Source: sherpa-onnx's export of Meta Omnilingual ASR CTC 300M v2 (int8),
// Apache-2.0. Run: npm run fetch:asr   (≈280 MB download, ≈350 MB on disk)
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const NAME = 'sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-v2-int8-2026-02-05';
const URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`;
const ROOT = join(process.cwd(), 'public', 'models');
const DEST = join(ROOT, 'omnilingual-300m');
const TAR = join(ROOT, `${NAME}.tar.bz2`);

if (existsSync(join(DEST, 'model.int8.onnx')) && existsSync(join(DEST, 'tokens.txt'))) {
  console.log(`Already present: ${DEST}`);
  process.exit(0);
}
mkdirSync(ROOT, { recursive: true });

console.log(`Downloading ${URL}`);
const res = await fetch(URL);
if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`);
const total = Number(res.headers.get('content-length')) || 0;
let got = 0;
let lastPct = -1;
const body = Readable.fromWeb(res.body);
body.on('data', (c) => {
  got += c.length;
  const pct = total ? Math.floor((got / total) * 100) : -1;
  if (pct !== lastPct && pct % 5 === 0) {
    lastPct = pct;
    process.stdout.write(`\r  ${pct}%  ${(got / 1048576).toFixed(0)} MB`);
  }
});
await pipeline(body, createWriteStream(TAR));
console.log('\nExtracting…');
try {
  execFileSync('tar', ['-xjf', TAR, '-C', ROOT], { stdio: 'inherit' }); // Windows 10+ tar.exe supports .tar.bz2
} catch {
  console.error(`Could not extract with "tar". Extract ${TAR} manually (e.g. 7-Zip) into ${ROOT}, then rename the folder to omnilingual-300m.`);
  process.exit(1);
}
rmSync(DEST, { recursive: true, force: true });
renameSync(join(ROOT, NAME), DEST);
rmSync(TAR, { force: true });
rmSync(join(DEST, 'test_wavs'), { recursive: true, force: true });
console.log(`Ready: ${DEST}\n  ${readdirSync(DEST).join(', ')}`);
