// ─────────────────────────────────────────────────────────────
// Synthetic family-filled forms for demos and seeding.
// Every form is watermarked SPECIMEN and carries no government
// emblem, so it can never pass as a real document. The generator
// knows where it drew each region, which gives the ground-truth
// boxes the template locator is checked against in tests.
// ─────────────────────────────────────────────────────────────

import type { BBox } from '../engine/contract';
import type { MedicalRecord } from '../domain/types';
import type { BoxLabel, FormType } from './types';

export const FORM_W = 1000;
export const FORM_H = 1400;

export interface GeneratedForm {
  formType: FormType;
  svg: string;
  dataUrl: string;
  width: number;
  height: number;
  truth: { label: BoxLabel; bbox: BBox }[];
  rchOnForm: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Deterministic pseudo-random numbers from a string seed (same form every time). */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function signaturePath(rand: () => number, x: number, y: number, w: number, h: number): string {
  let d = `M ${x} ${y + h * 0.6}`;
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    const px = x + (w * i) / steps;
    const py = y + h * (0.15 + rand() * 0.75);
    const cx = px - w / steps / 2;
    const cy = y + h * rand();
    d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)}`;
  }
  return d;
}

function thumbprint(cx: number, cy: number, rand: () => number): string {
  const rings: string[] = [];
  for (let i = 1; i <= 11; i++) {
    const rx = 8 + i * 5.5 + rand() * 2;
    const ry = 12 + i * 7.5 + rand() * 2;
    rings.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="#3b2f63" stroke-width="3.2" opacity="${(0.45 + rand() * 0.4).toFixed(2)}" stroke-dasharray="${(18 + rand() * 30).toFixed(0)} ${(3 + rand() * 6).toFixed(0)}"/>`);
  }
  return rings.join('');
}

export function generateForm(record: MedicalRecord, formType: Exclude<FormType, 'OTHER'>): GeneratedForm {
  const rand = seeded(`${record.recordId}:${formType}`);
  const useThumb = formType === 'CBAC';
  const title = formType === 'CBAC' ? 'Community Based Assessment Checklist (CBAC)' : 'Birth Care — Proof of Home Visit';
  const items =
    formType === 'CBAC'
      ? ['Family members screened this week', 'Danger signs explained to family', 'IFA tablets received', 'ORS demonstrated', 'Next visit date explained', 'Family consents to record keeping']
      : ['Newborn weighed in front of family', 'Cord care explained', 'Breastfeeding observed', 'Kangaroo Mother Care shown', 'Danger signs explained', 'Next HBNC visit date given'];

  // RCH box: 12 cells
  const rchX = 150;
  const rchY = 330;
  const cell = 52;
  const rchCells = record.rchId
    .split('')
    .map(
      (d, i) =>
        `<rect x="${rchX + i * cell}" y="${rchY}" width="${cell - 4}" height="62" fill="none" stroke="#444" stroke-width="2"/>` +
        `<text x="${rchX + i * cell + 24}" y="${rchY + 45}" font-family="cursive" font-size="34" fill="#1e3a8a" text-anchor="middle" transform="rotate(${(rand() * 6 - 3).toFixed(1)} ${rchX + i * cell + 24} ${rchY + 30})">${d}</text>`,
    )
    .join('');
  const rchBox: BBox = [rchX - 12, rchY - 12, 12 * cell + 20, 86];

  // Signature / thumbprint
  const sigArea = { x: 80, y: 1050, w: 400, h: 230 };
  const sigInk = useThumb
    ? thumbprint(sigArea.x + 200, sigArea.y + 120, rand)
    : `<path d="${signaturePath(rand, sigArea.x + 40, sigArea.y + 50, 320, 130)}" fill="none" stroke="#1e3a8a" stroke-width="4" stroke-linecap="round"/>`;
  const sigBox: BBox = useThumb ? [sigArea.x + 115, sigArea.y + 15, 170, 210] : [sigArea.x + 30, sigArea.y + 40, 340, 150];

  // ASHA stamp
  const st = { cx: 760, cy: 1170, r: 105 };
  const rot = (rand() * 24 - 12).toFixed(1);
  const stamp = `<g transform="rotate(${rot} ${st.cx} ${st.cy})" opacity="0.78">
    <circle cx="${st.cx}" cy="${st.cy}" r="${st.r}" fill="none" stroke="#1d4ed8" stroke-width="6"/>
    <circle cx="${st.cx}" cy="${st.cy}" r="${st.r - 16}" fill="none" stroke="#1d4ed8" stroke-width="2.5"/>
    <text x="${st.cx}" y="${st.cy - 22}" font-family="sans-serif" font-weight="bold" font-size="24" fill="#1d4ed8" text-anchor="middle">ASHA WORKER</text>
    <text x="${st.cx}" y="${st.cy + 10}" font-family="sans-serif" font-size="22" fill="#1d4ed8" text-anchor="middle">${esc(record.village.toUpperCase())}</text>
    <text x="${st.cx}" y="${st.cy + 40}" font-family="monospace" font-size="18" fill="#1d4ed8" text-anchor="middle">${esc(record.ashaWorkerId)}</text>
  </g>`;
  const stampBox: BBox = [st.cx - st.r - 12, st.cy - st.r - 12, 2 * st.r + 24, 2 * st.r + 24];

  const lines = Array.from({ length: 40 }, (_, i) => `<line x1="0" y1="${i * 35 + 8}" x2="${FORM_W}" y2="${i * 35 + 8 + rand() * 4}" stroke="#e8e1cf" stroke-width="1"/>`).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FORM_W}" height="${FORM_H}" viewBox="0 0 ${FORM_W} ${FORM_H}">
  <rect width="${FORM_W}" height="${FORM_H}" fill="#fbf8f0"/>${lines}
  <text x="${FORM_W / 2}" y="760" font-family="sans-serif" font-size="120" font-weight="bold" fill="#b91c1c" opacity="0.08" text-anchor="middle" transform="rotate(-30 ${FORM_W / 2} 760)">SPECIMEN</text>
  <text x="${FORM_W - 40}" y="50" font-family="sans-serif" font-size="18" fill="#b91c1c" text-anchor="end">SPECIMEN · SYNTHETIC DEMO FORM</text>
  <text x="${FORM_W / 2}" y="120" font-family="serif" font-size="36" font-weight="bold" fill="#222" text-anchor="middle">${esc(title)}</text>
  <text x="${FORM_W / 2}" y="160" font-family="sans-serif" font-size="20" fill="#555" text-anchor="middle">Area: ${esc(record.village)} · ASHA: ${esc(record.ashaWorkerId)}</text>
  <text x="80" y="235" font-family="sans-serif" font-size="22" fill="#333">Mother's name:</text>
  <text x="250" y="235" font-family="cursive" font-size="34" fill="#1e3a8a">${esc(record.motherName)}</text>
  <text x="600" y="235" font-family="sans-serif" font-size="22" fill="#333">Date:</text>
  <text x="670" y="235" font-family="cursive" font-size="30" fill="#1e3a8a">${esc(record.visitDate)}</text>
  <text x="80" y="300" font-family="sans-serif" font-size="22" fill="#333">RCH ID (12 digits):</text>
  ${rchCells}
  ${items
    .map(
      (it, i) => `<rect x="80" y="${480 + i * 80}" width="34" height="34" fill="none" stroke="#444" stroke-width="2"/>
  <path d="M ${86} ${498 + i * 80} l 10 12 l 20 -26" fill="none" stroke="#1e3a8a" stroke-width="4"/>
  <text x="135" y="${506 + i * 80}" font-family="sans-serif" font-size="24" fill="#333">${esc(it)}</text>`,
    )
    .join('')}
  <rect x="${sigArea.x}" y="${sigArea.y}" width="${sigArea.w}" height="${sigArea.h}" fill="none" stroke="#999" stroke-dasharray="6 6"/>
  <text x="${sigArea.x}" y="${sigArea.y - 14}" font-family="sans-serif" font-size="20" fill="#333">Family member signature / thumb impression</text>
  ${sigInk}
  <text x="${st.cx}" y="${st.cy - st.r - 30}" font-family="sans-serif" font-size="20" fill="#333" text-anchor="middle">ASHA stamp</text>
  ${stamp}
</svg>`;

  return {
    formType,
    svg,
    dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    width: FORM_W,
    height: FORM_H,
    truth: [
      { label: 'signature_or_thumbprint', bbox: sigBox },
      { label: 'rch_id_box', bbox: rchBox },
      { label: 'asha_stamp', bbox: stampBox },
    ],
    rchOnForm: record.rchId,
  };
}
