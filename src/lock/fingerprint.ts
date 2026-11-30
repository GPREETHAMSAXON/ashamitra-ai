// ─────────────────────────────────────────────────────────────
// Tamper evidence + similarity for locked form photos.
//   sha256    — exact fingerprint of the stored image bytes
//   vector    — 256-d perceptual fingerprint (16×16 grayscale,
//               mean-centred, L2-normalised). A stand-in for a
//               multimodal embedding; same shape LanceDB stores.
// ─────────────────────────────────────────────────────────────

export const VECTOR_SIDE = 16;
export const VECTOR_DIM = VECTOR_SIDE * VECTOR_SIDE;

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** RGBA pixels (side×side) → normalised perceptual vector. Pure; unit-tested. */
export function vectorFromRgba(rgba: ArrayLike<number>, side = VECTOR_SIDE): number[] {
  const gray: number[] = [];
  for (let i = 0; i < side * side; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    gray.push((0.299 * r + 0.587 * g + 0.114 * b) / 255);
  }
  const mean = gray.reduce((a, b) => a + b, 0) / gray.length;
  const centred = gray.map((v) => v - mean);
  const norm = Math.sqrt(centred.reduce((a, v) => a + v * v, 0)) || 1;
  return centred.map((v) => Math.round((v / norm) * 10000) / 10000);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read this image.'));
    img.src = src;
  });
}

/** Browser only: rasterise an image data URL and compute its vector. */
export async function imageVector(dataUrl: string): Promise<number[]> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = VECTOR_SIDE;
  canvas.height = VECTOR_SIDE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, VECTOR_SIDE, VECTOR_SIDE);
  return vectorFromRgba(ctx.getImageData(0, 0, VECTOR_SIDE, VECTOR_SIDE).data);
}

/** Browser only: read an uploaded photo, downscale to ≤ maxSide, re-encode as JPEG. */
export async function readPhoto(file: File, maxSide = 1400): Promise<{ dataUrl: string; width: number; height: number }> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file (JPG or PNG).');
  const src = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
  const img = await loadImage(src);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * scale);
  const height = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(img, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), width, height };
}
