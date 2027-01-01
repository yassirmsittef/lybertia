// Le corps humain du Monde (D61) : ses volumes, ses zones et ses teintes. Module pur, partagé par le Monde (instancié, la
// couleur calculée dans le nuancier) et par l'atelier du corps (D62 : un maillage déjà teinté, maillageHumain).
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export const PEAUX = ['#eccab4', '#e6bfa1', '#dfae8a', '#d69f78', '#c28861', '#a86f4c', '#8d5a3c', '#73472f', '#593624', '#42271b'].map(hex), CHEVEUX = ['#17120f', '#2c1d14', '#4a2f1d', '#6d4526', '#9a6a38', '#c79a5b', '#8c3b1e', '#8a8783'].map(hex);
export const COIFFURES = ['rase', 'courte', 'longue', 'chignon', 'boucles'], TENUES = ['quotidien', 'robe', 'manteau', 'costume'];
// Une forme ronde menée de section en section : [y, rayon x, rayon z, décalage z].
export function loft(sortie, sections, cx = 0, n = 14) {
  const pt = (k, i) => { const [y, rx, rz, dz = 0] = sections[k], a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * rx, y, Math.sin(a) * rz + dz]; };
  const nor = (k, i) => { const a = pt(Math.max(0, k - 1), i), b = pt(Math.min(sections.length - 1, k + 1), i), c = pt(k, i - 0.5), d = pt(k, i + 0.5), v = cross(sub(b, a), sub(d, c)); return Math.hypot(...v) < 1e-9 ? [0, k ? 1 : -1, 0] : norm(v); };
  for (let k = 0; k + 1 < sections.length; k += 1) for (let i = 0; i < n; i += 1) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) sortie.push(...pt(k + a, i + b), ...nor(k + a, i + b));
  return sortie;
}
// Une boule étirée ; garder(x, y, z) : n'en garder qu'une partie (une chevelure laisse le visage libre).
export function ovale(sortie, cx, cy, cz, rx, ry, rz, n = 10, m = 7, garder = null) {
  const pt = (i, j) => { const a = (i / n) * Math.PI * 2, b = (j / m) * Math.PI, v = [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]; return [cx + v[0] * rx, cy + v[1] * ry, cz + v[2] * rz, ...norm([v[0] / rx, v[1] / ry, v[2] / rz])]; };
  for (let j = 0; j < m; j += 1) for (let i = 0; i < n; i += 1) {
    if (garder) { const c = pt(i + 0.5, j + 0.5); if (!garder(c[0], c[1], c[2])) continue; }
    for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) sortie.push(...pt(i + a, j + b));
  }
  return sortie;
}
// Un corps de 2 m (pieds à 0, il regarde vers +z), jambes pendues à la hanche (0,96 m), bras pendus à l'épaule (1,52 m). Les
// zones : 0 le haut, 1 la peau, 2 le bas, 3 à 6 les cheveux (courts, longs, chignon, boucles), 7 les chaussures, 8 et 9 les
// yeux, 10 le liseré des IA, 11 la robe, 12 le manteau, 13 la bouche, 14 la chemise du costume, 15 les sourcils.
const visageLibre = (x, y, z) => z < 0.03 || y > 1.925 - Math.abs(x) * 0.25;
export function corpsComplet() {
  const b = [], aj = (f, os, zone) => b.push([f, os, zone]);
  aj(loft([], [[0.9, 0, 0], [0.91, 0.14, 0.1], [0.98, 0.175, 0.118], [1.1, 0.152, 0.104], [1.22, 0.15, 0.102], [1.4, 0.18, 0.122], [1.5, 0.196, 0.114], [1.555, 0.178, 0.098], [1.59, 0.12, 0.08], [1.615, 0.066, 0.064], [1.62, 0, 0]]), 0, 0);
  aj(ovale(loft(loft([], [[1.59, 0, 0], [1.6, 0.058, 0.058], [1.72, 0.053, 0.056, 0.004]]), [[1.7, 0, 0, 0.035], [1.708, 0.034, 0.036, 0.045], [1.735, 0.056, 0.07, 0.026], [1.775, 0.071, 0.09, 0.012], [1.83, 0.08, 0.098, 0.004], [1.89, 0.084, 0.102, -0.002], [1.945, 0.073, 0.09, -0.006], [1.985, 0.042, 0.055, -0.008], [2, 0, 0, -0.008]], 0, 18), 0, 1.822, 0.104, 0.012, 0.024, 0.015, 8, 6), 0, 1);
  for (const c of [-1, 1]) {
    aj(ovale([], c * 0.083, 1.845, -0.002, 0.01, 0.027, 0.017, 6, 5), 0, 1);
    aj(ovale([], c * 0.032, 1.857, 0.087, 0.0155, 0.0095, 0.011, 8, 6), 0, 8); aj(ovale([], c * 0.032, 1.857, 0.0945, 0.0078, 0.0082, 0.005, 7, 5), 0, 9);
    aj(ovale([], c * 0.033, 1.882, 0.0925, 0.02, 0.0036, 0.007, 6, 4), 0, 15);
    const os = c < 0 ? [1, 3] : [2, 4];
    aj(loft([], [[0.06, 0, 0], [0.03, 0.082, 0.09], [-0.12, 0.088, 0.096], [-0.42, 0.06, 0.068], [-0.5, 0.056, 0.064], [-0.62, 0.058, 0.07, -0.008], [-0.84, 0.042, 0.048], [-0.9, 0.044, 0.054]], 0, 10), os[0], 2);
    aj(loft(loft([], [[-0.96, 0, 0, 0.05], [-0.955, 0.045, 0.125, 0.05], [-0.925, 0.046, 0.12, 0.045], [-0.9, 0.04, 0.075, 0.02], [-0.87, 0.036, 0.05, 0.004], [-0.86, 0, 0]], 0, 10), [[-0.862, 0, 0], [-0.865, 0.034, 0.04], [-0.9, 0.034, 0.04], [-0.905, 0, 0]], 0, 8), os[0], 7);
    aj(loft([], [[0.058, 0, 0], [0.05, 0.03, 0.036], [0.025, 0.05, 0.056], [-0.03, 0.057, 0.062], [-0.26, 0.042, 0.046], [-0.32, 0.039, 0.043], [-0.42, 0.038, 0.042], [-0.59, 0.031, 0.034], [-0.6, 0, 0]], 0, 9), os[1], 0);
    aj(ovale(loft([], [[-0.58, 0.022, 0.024], [-0.64, 0.024, 0.03], [-0.7, 0.02, 0.041, 0.004], [-0.76, 0.015, 0.036, 0.006], [-0.81, 0.011, 0.026, 0.006], [-0.825, 0, 0, 0.006]], 0, 9), -c * 0.004, -0.69, 0.045, 0.01, 0.032, 0.011, 6, 5), os[1], 1);
  }
  aj(ovale([], 0, 1.782, 0.096, 0.023, 0.0062, 0.009, 8, 5), 0, 13);
  aj(ovale([], 0, 1.88, -0.008, 0.094, 0.13, 0.113, 18, 13, visageLibre), 0, 3);
  aj(loft([], [[1.97, 0, 0, -0.03], [1.95, 0.07, 0.05, -0.045], [1.85, 0.098, 0.055, -0.065], [1.7, 0.105, 0.05, -0.08], [1.5, 0.115, 0.04, -0.105], [1.4, 0.09, 0.025, -0.115], [1.385, 0, 0, -0.115]], 0, 12), 0, 4);
  aj(ovale([], 0, 1.965, -0.088, 0.048, 0.046, 0.046), 0, 5);
  const boucles = []; for (let i = 0; i < 46; i += 1) { const y = 1 - 1.35 * ((i + 0.5) / 46), a = i * 2.39996, q = Math.sqrt(Math.max(0, 1 - y * y)), p = [Math.sin(a) * q * 0.092, 1.885 + y * 0.118, Math.cos(a) * q * 0.108 - 0.01]; if (visageLibre(...p)) ovale(boucles, ...p, 0.032, 0.032, 0.032, 6, 4); }
  aj(boucles, 0, 6);
  aj(loft([], [[1.622, 0.056, 0.056], [1.625, 0.066, 0.066], [1.631, 0.069, 0.069], [1.637, 0.066, 0.066], [1.64, 0.056, 0.056]], 0, 18), 0, 10);
  for (const c of [-1, 1]) aj(ovale([], c * 0.081, 1.88, 0.032, 0.0035, 0.011, 0.0035, 6, 5), 0, 10);
  aj(loft([], [[1.13, 0.156, 0.108], [1.0, 0.185, 0.132], [0.8, 0.235, 0.19], [0.56, 0.29, 0.245], [0.555, 0.28, 0.235], [0.8, 0.2, 0.15]], 0, 20), 0, 11);
  aj(loft([], [[1.56, 0.185, 0.1], [1.5, 0.222, 0.13], [1.35, 0.205, 0.138], [1.12, 0.178, 0.128], [0.95, 0.205, 0.15], [0.62, 0.235, 0.19], [0.615, 0.225, 0.18], [0.95, 0.19, 0.135]], 0, 20), 0, 12);
  aj(ovale(ovale([], 0, 1.47, 0.094, 0.045, 0.11, 0.026, 8, 7), 0, 1.595, 0, 0.07, 0.016, 0.068, 10, 5), 0, 14);
  return b;
}

// Le même corps, déjà teinté, au format des plans (src/monde/plans.js) : choix = { couleur, peau (1 à 10), cheveux, coiffure,
// tenue, ia }. Les couleurs suivent les mêmes règles que le nuancier du Monde.
export function maillageHumain({ couleur = '#4f7ea8', peau = 4, cheveux = '#2c1d14', coiffure = 'courte', tenue = 'quotidien', ia = false } = {}) {
  const c = hex(couleur), p = PEAUX[peau - 1] ?? PEAUX[3], h = hex(cheveux), co = COIFFURES.indexOf(coiffure), te = TENUES.indexOf(tenue), f = [], fois = (a, k, plus = 0) => a.map((x) => x * k + plus);
  for (const [flotteurs, os, z] of corpsComplet()) {
    if ((z >= 3 && z <= 6 && co === 0) || (z === 4 && co !== 2) || (z === 5 && co !== 3) || (z === 6 && co !== 4) || (z === 10 && !ia) || (z === 11 && te !== 1) || (z === 12 && te !== 2) || (z === 14 && te !== 3)) continue;
    const teinte = z === 1 ? p : z === 2 ? (te === 1 ? p : te === 3 ? [0.13, 0.14, 0.17] : fois(c, 0.28, 0.035)) : (z >= 3 && z <= 6) || z === 15 ? h : z === 7 ? [0.12, 0.1, 0.09] : z === 8 ? [0.95, 0.95, 0.95] : z === 9 ? [0.16, 0.12, 0.09]
      : z === 10 ? fois(c, 0.7, 0.3) : z === 12 ? fois(c, 0.62) : z === 13 ? [p[0] * 0.78, p[1] * 0.5, p[2] * 0.48] : z === 14 ? [0.93, 0.93, 0.93] : te === 3 && z === 0 ? [0.15, 0.16, 0.2] : c;
    const [pivot, angle, phase, rythme] = { 1: [[-0.105, 0.96, 0], 0.55, 0, 1], 2: [[0.105, 0.96, 0], 0.55, Math.PI, 1], 3: [[-0.208, 1.515, 0], 0.44, Math.PI, 1], 4: [[0.208, 1.515, 0], 0.44, 0, 6] }[os] ?? [[0, 0, 0], 0, 0, 0];
    for (let i = 0; i < flotteurs.length; i += 6) {
      const q = [flotteurs[i] + (os ? pivot[0] : 0), flotteurs[i + 1] + (os ? pivot[1] : 0), flotteurs[i + 2]];
      f.push(...q, flotteurs[i + 3], flotteurs[i + 4], flotteurs[i + 5], ...teinte, 1, 0, 0, 0, 0, ...q, 1, ...pivot, 10 * rythme, angle, phase);
    }
  }
  return new Float32Array(f);
}
