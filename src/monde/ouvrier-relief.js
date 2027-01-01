// L'ouvrier du relief (D60) : il calcule le terrain du Pays hors du fil de la page, depuis la même règle que le Relais
// (relief.js). Il rend deux grilles : la hauteur du sol (m), et la matière { pente x, pente z, forêt, sol bâti }.
import { altitudeCm, citeEn, foret } from './relief.js';

export function grille(pas, demi = 4800) {
  const n = Math.round((2 * demi) / pas) + 1, hauteurs = new Float32Array(n * n), matiere = new Uint8Array(n * n * 4);
  for (let j = 0, o = 0; j < n; j += 1) for (let i = 0; i < n; i += 1, o += 1) hauteurs[o] = altitudeCm(Math.round((i * pas - demi) * 10), Math.round((j * pas - demi) * 10)) / 100;
  for (let j = 0, o = 0; j < n; j += 1) for (let i = 0; i < n; i += 1, o += 1) {
    const x = Math.round((i * pas - demi) * 10), z = Math.round((j * pas - demi) * 10), h = hauteurs[o];
    const gx = (hauteurs[o + (i < n - 1 ? 1 : 0)] - hauteurs[o - (i > 0 ? 1 : 0)]) / (2 * pas), gz = (hauteurs[o + (j < n - 1 ? n : 0)] - hauteurs[o - (j > 0 ? n : 0)]) / (2 * pas), l = Math.hypot(gx, 1, gz);
    matiere[o * 4] = Math.round(127.5 - (gx / l) * 127.5); matiere[o * 4 + 1] = Math.round(127.5 - (gz / l) * 127.5);
    matiere[o * 4 + 2] = h > -0.4 ? foret(x, z, Math.round(h * 100)) >> 2 : 0;
    matiere[o * 4 + 3] = citeEn(x, z, 150) ? 255 : 0;
  }
  return { n, pas, demi, hauteurs, matiere };
}
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  for (const pas of [32, 8]) { const g = grille(pas); globalThis.postMessage(g, [g.hauteurs.buffer, g.matiere.buffer]); }
}
