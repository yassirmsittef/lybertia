// Les arbres du Monde (D60, D67, D70) : neuf espèces, et trois maillages chacune (près, moyen, l'image de loin). Module pur : des listes de
// nombres (x, y, z ; normale ou place dans l'image ; sorte : 0 l'écorce, 2 les feuilles, 3 les aiguilles, 4 l'image de loin), 5 unités de haut.
import { hasard } from './relief.js';

// Une carte : un petit rectangle de feuillage (le nuancier y découpe les feuilles). c : son centre, u et v : ses demi-côtés.
function carte(s, c, u, v, part, g) { const p = (a, b) => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b, c[2] + u[2] * a + v[2] * b, (a + 1) / 2, (b + 1) / 2, g, part]; s.push(...p(-1, -1), ...p(1, -1), ...p(1, 1), ...p(-1, -1), ...p(1, 1), ...p(-1, 1)); return s; }
const al = (i, k) => hasard(i, k, 71) / 1023;
// Une branche : un tube qui s'affine le long d'une ligne de points.
function tube(s, pts, r0, r1, n = 7) {
  const A = pts.map((p, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], d = unite([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), u = unite(Math.abs(d[1]) > 0.9 ? [1 - d[0] * d[0], -d[0] * d[1], -d[0] * d[2]] : [d[2], 0, -d[0]]), v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], r = r0 + (r1 - r0) * (k / (pts.length - 1)); return Array.from({ length: n }, (_, i) => { const t = (i / n) * 6.2832, c = Math.cos(t), q = Math.sin(t), m = [u[0] * c + v[0] * q, u[1] * c + v[1] * q, u[2] * c + v[2] * q]; return [p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r, ...m, 0]; }); });
  for (let k = 0; k + 1 < A.length; k += 1) for (let i = 0; i < n; i += 1) { const j = (i + 1) % n; s.push(...A[k][i], ...A[k + 1][j], ...A[k][j], ...A[k][i], ...A[k + 1][i], ...A[k + 1][j]); }
  return s;
}
const unite = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const ligne = (p, d, l, n, g, leve = 0.1) => { const r = [p]; let q = unite(d); for (let k = 0; k < n; k += 1) { q = unite([q[0] + (al(g, k) - 0.5) * 0.45, q[1] + (al(g, k + 40) - 0.5) * 0.35 + leve, q[2] + (al(g, k + 80) - 0.5) * 0.45]); const a = r.at(-1); r.push([a[0] + (q[0] * l) / n, a[1] + (q[1] * l) / n, a[2] + (q[2] * l) / n]); } return r; };
// Un rameau posé : sa base en p, sa pointe vers d, sa largeur l. fin : il a deux cartes, croisées.
function poserRameau(s, p, d, l, part, g, tour) {
  const v = unite(d), u0 = unite(Math.abs(v[1]) > 0.92 ? [1, 0, 0] : [v[2], 0, -v[0]]), w = [v[1] * u0[2] - v[2] * u0[1], v[2] * u0[0] - v[0] * u0[2], v[0] * u0[1] - v[1] * u0[0]], c = Math.cos(tour), q = Math.sin(tour), u = u0.map((x, i) => x * c + w[i] * q); return carte(s, p.map((x, i) => x + v[i] * l * 0.5), u.map((x) => x * l * 0.5), v.map((x) => x * l * 0.5), part, g);
}
// Un brin : un morceau pris au bord du rameau photographié, là où l'on voit le ciel entre les feuilles ; il ploie vers sa pointe. Le rameau
// entier est presque plein : posé tel quel, il faisait une plaque. BRINS : variante (0 ou 1), coin (x, y) et côté, dans l'image du rameau.
const BRINS = [[0, 0.00, 0.06, 0.36], [0, 0.10, 0.60, 0.36], [0, 0.66, 0.26, 0.34], [0, 0.56, 0.52, 0.36], [0, 0.34, 0.50, 0.34], [1, 0.02, 0.06, 0.36], [1, 0.12, 0.56, 0.38], [1, 0.58, 0.62, 0.36], [1, 0.64, 0.04, 0.36], [1, 0.34, 0.60, 0.32]];
function poserCourbe(s, p, d, l, part, g, tour, ploie = 0.35) {
  const [image, x0, y0, cote] = part === 2 ? BRINS[Math.floor(g * 1023) % BRINS.length] : [g >= 0.5 ? 1 : 0, 0, 0, 1], miroir = Math.floor(g * 4093) & 1, numero = image ? 0.5 + g * 0.5 : g * 0.499;
  const v = unite(d), u0 = unite(Math.abs(v[1]) > 0.92 ? [1, 0, 0] : [v[2], 0, -v[0]]), w0 = [v[1] * u0[2] - v[2] * u0[1], v[2] * u0[0] - v[0] * u0[2], v[0] * u0[1] - v[1] * u0[0]], c = Math.cos(tour), q = Math.sin(tour), u = u0.map((x, i) => x * c + w0[i] * q), w = w0.map((x, i) => x * c - u0[i] * q), P = (a, b) => { const creux = 0.10 * a * a * l, bas = ploie * b * b * l * 0.5; return [p[0] + v[0] * b * l + u[0] * a * l * 0.5 + w[0] * creux, p[1] + v[1] * b * l + u[1] * a * l * 0.5 + w[1] * creux - bas, p[2] + v[2] * b * l + u[2] * a * l * 0.5 + w[2] * creux, x0 + (cote * ((miroir ? -a : a) + 1)) / 2, y0 + cote * b, numero, part]; };
  for (const h of [0, 0.5]) s.push(...P(-1, h), ...P(1, h), ...P(1, h + 0.5), ...P(-1, h), ...P(1, h + 0.5), ...P(-1, h + 0.5)); return s;
}
function feuillu(loin) {
  // Un fût qui continue jusqu'à la cime ; des branches maîtresses de plus en plus courtes ; beaucoup de petits rameaux, jamais de grande plaque.
  const s = [], tronc = ligne([0, -0.15, 0], [0.03, 1, 0.02], 3.9, 9, 3, 0.35); tube(s, tronc.slice(0, 8), 0.165, 0.045, loin ? 5 : 9); let g = 10; const bouts = [], K = 12;
  for (let k = 0; k < K; k += 1) {
    const u = k / (K - 1), a = k * 2.39996 + 0.4, e = tronc[Math.min(8, 3 + Math.round(u * 5))], l = (1.55 - 0.85 * u) * (0.85 + 0.3 * al(k, 1)), b = ligne(e, [Math.cos(a), 0.18 + 0.95 * u + 0.3 * al(k, 2), Math.sin(a)], l, 4, g += 1, 0.10); tube(s, b, 0.066 - 0.03 * u, 0.016, loin ? 3 : 6); bouts.push([b[2], a, 0.75], [b[3], a, 0.9], [b[4], a, 1]);
    for (let q = 0; q < 3; q += 1) { const t = a + (q - 1) * 1.05 + (al(g, q) - 0.5) * 0.6, c = ligne(b[1 + q], [Math.cos(t), 0.15 + 0.8 * al(g, q + 5), Math.sin(t)], (0.72 + 0.4 * al(g, q + 9)) * (1 - 0.35 * u), 3, g += 1, 0.08); if (!loin) tube(s, c, 0.024, 0.007, 4); bouts.push([c[1], t, 0.75], [c[2], t, 0.9], [c[3], t, 1]); }
  }
  bouts.forEach(([p, a, k], i) => { const n = loin ? 4 : 17; for (let q = 0; q < n; q += 1) { const t = a + (al(i, q + 20) - 0.5) * 5.2, h = (al(i, q + 32) - 0.30) * 2.4, e = loin ? 0.30 : 0.36, ou = [p[0] + (al(i, q + 50) - 0.5) * e, p[1] + (al(i, q + 60) - 0.5) * e, p[2] + (al(i, q + 70) - 0.5) * e]; poserCourbe(s, ou, [Math.cos(t), h, Math.sin(t)], (loin ? 0.52 : 0.22 + 0.12 * al(i, q + 33)) * k, 2, al(i, q + 37), al(i, q + 41) * 3.1); } });
  return s;
}
function sapin(loin) {
  const s = tube([], [[0, -0.15, 0], [0.02, 1.6, 0.01], [0, 3.3, 0.02], [0, 4.9, 0]], 0.13, 0.012, loin ? 5 : 8), E = loin ? 12 : 21;
  for (let k = 0; k < E; k += 1) { const u = k / (E - 1), y = 0.55 + u * 4.15, n = loin ? 5 : 7 - Math.floor(u * 2.5); for (let i = 0; i < n; i += 1) { const a = (i / n) * 6.2832 + k * 0.83 + al(k, i) * 0.4, l = (1.5 * (1 - u) ** 0.82 + 0.16) * (0.82 + 0.36 * al(k * 9 + i, 6)), d = [Math.cos(a), -0.28 + u * 0.75, Math.sin(a)]; poserRameau(s, [0, y, 0], d, l * (loin ? 1.15 : 1), 3, al(k * 9 + i, 8), 0.12); if (!loin) poserRameau(s, [0, y - 0.04, 0], [d[0], d[1] - 0.16, d[2]], l * 0.86, 3, al(k * 9 + i, 9), 1.35); } }
  poserRameau(s, [0, 4.3, 0], [0, 1, 0], 0.85, 3, 0.3, 0); poserRameau(s, [0, 4.3, 0], [0, 1, 0], 0.85, 3, 0.6, 1.57); return s;
}
// Un feuillu à régler : fut (sa hauteur), r (son épaisseur), K branches à partir de depart, longues de long(u), qui montent de monte(u) ; des
// rameaux de taille feuille, nb par bout ; droit : combien le fût s'écarte de l'aplomb (1 : il erre ; un peuplier, presque pas) ; pend : les rameaux tombent (un saule).
function feuilluDe(o, loin) {
  const s = [], N = 9, tronc = ligne([0, -0.15, 0], [o.penche ?? 0.03, 1, 0.02], o.fut, N, o.graine, 0.35).map(([x, y, z]) => [x * (o.droit ?? 1), y, z * (o.droit ?? 1)]); tube(s, tronc.slice(0, N), o.r, o.r * 0.28, loin ? 5 : 9); let g = o.graine * 7; const bouts = [];
  for (let k = 0; k < o.K; k += 1) {
    const u = k / Math.max(1, o.K - 1), a = k * 2.39996 + o.graine, e = tronc[Math.min(N - 1, o.depart + Math.round(u * (N - 1 - o.depart)))], l = o.long(u) * (0.85 + 0.3 * al(k, g + 1)), b = ligne(e, [Math.cos(a), o.monte(u) + 0.3 * al(k, g + 2), Math.sin(a)], l, 4, g += 1, o.leve ?? 0.08); tube(s, b, o.r * 0.4 * (1 - 0.5 * u), 0.014, loin ? 3 : 6); bouts.push([b[2], a, 0.75], [b[3], a, 0.9], [b[4], a, 1]);
    for (let q = 0; q < 3; q += 1) { const t = a + (q - 1) * 1.05 + (al(g, q) - 0.5) * 0.6, c = ligne(b[1 + q], [Math.cos(t), o.monte(u) * 0.7 + 0.5 * al(g, q + 5), Math.sin(t)], l * (0.42 + 0.22 * al(g, q + 9)), 3, g += 1, o.leve ?? 0.08); if (!loin) tube(s, c, o.r * 0.14, 0.006, 4); bouts.push([c[2], t, 0.85], [c[3], t, 1]); }
  }
  bouts.forEach(([p, a, k], i) => {
    if (o.pend) { const n = loin ? 1 : 3; for (let q = 0; q < n; q += 1) { const t = a + (al(i, q + 20) - 0.5) * 2.4, L = o.feuille * (loin ? 1.5 : 1); let c = [p[0], p[1] + 0.05, p[2]]; const etages = Math.max(1, Math.min(loin ? 2 : 4, Math.floor((c[1] - 0.5) / (L * 0.7)))); for (let e = 0; e < etages; e += 1) { const d = [Math.cos(t) * (e ? 0.12 : 0.6), e ? -1 : -0.35, Math.sin(t) * (e ? 0.12 : 0.6)], l = unite(d); poserRameau(s, c, d, L, 2, al(i, q + 37 + e), al(i, q + 41 + e) * 3.1); c = c.map((x, m) => x + l[m] * L * 0.7); } } return; }
    const n = o.aiguilles ? (loin ? 2 : Math.round(o.nb * 2.3)) : loin ? 4 : Math.round(o.nb * 4.4); for (let q = 0; q < n; q += 1) { const t = a + (al(i, q + 20) - 0.5) * 3.6, h = o.aiguilles ? 0.25 + al(i, q + 30) * 0.9 : (al(i, q + 30) - 0.30) * (o.plat ?? 2.4), e = o.feuille * (o.aiguilles ? 0.42 : 0.72), ou = [p[0] + (al(i, q + 50) - 0.5) * e, p[1] + (al(i, q + 60) - 0.5) * e, p[2] + (al(i, q + 70) - 0.5) * e]; poserCourbe(s, ou, [Math.cos(t), h, Math.sin(t)], (o.aiguilles ? (loin ? 1.35 : 0.54 + 0.32 * al(i, q + 33)) : loin ? 0.86 : 0.36 + 0.20 * al(i, q + 33)) * o.feuille * k, o.aiguilles ? 3 : 2, al(i, q + 37), al(i, q + 41) * 3.1); }
  });
  return s;
}
export const COTE_IMAGE = 5.6;   // l'image de loin couvre 5,6 × 5,6 (en unités de l'arbre), de −0,2 à 5,4 en hauteur
const imageLointaine = () => { const s = [], L = COTE_IMAGE / 2, p = (x, y) => [x * L, (y + 1) * L - 0.2, 0, (x + 1) / 2, (y + 1) / 2, 0, 4]; s.push(...p(-1, -1), ...p(1, -1), ...p(1, 1), ...p(-1, -1), ...p(1, 1), ...p(-1, 1)); return s; };

// Chaque espèce : ses maillages, ce que le nuancier doit savoir (aiguilles, conique, cime : hauteur, rayon, demi-hauteur ; ecorce, blanche ;
// teinte, fleur : couleur et part des feuilles qui en portent), sa taille et l'épaisseur de son tronc.
const espece = (nom, f, o) => Object.freeze({ nom, mailles: [f(false), f(true), imageLointaine()], aiguilles: 0, conique: 0, cime: [3.1, 1.75, 1.6], ecorce: [0.95, 0.95, 0.95], blanche: 0, teinte: [1, 1, 1], fleur: [0, 0, 0, 0], taille: [1.7, 1.9], tronc: 0.13, ...o });
export const ESPECES = Object.freeze([
  espece('sapin', sapin, { aiguilles: 1, conique: 1, ecorce: [0.75, 0.6, 0.5], taille: [2.1, 2.3], tronc: 0.11 }),
  espece('chene', feuillu, {}),
  espece('bouleau', (l) => feuilluDe({ graine: 4, fut: 4.5, droit: 0.45, r: 0.085, K: 15, depart: 3, long: (u) => 0.95 - 0.5 * u, monte: (u) => 0.75 + 0.9 * u, leve: -0.04, feuille: 0.46, nb: 3 }, l), { cime: [3.2, 1.15, 1.9], ecorce: [1.1, 1.1, 1.05], blanche: 1, teinte: [1.14, 1.12, 0.78], taille: [1.9, 1.7], tronc: 0.08 }),
  espece('peuplier', (l) => feuilluDe({ graine: 6, fut: 4.6, droit: 0.16, r: 0.105, K: 24, depart: 1, long: (u) => 0.72 - 0.35 * Math.abs(u - 0.35), monte: () => 2.6, leve: 0.1, feuille: 0.50, nb: 4 }, l), { cime: [2.8, 0.85, 2.5], teinte: [0.86, 0.98, 0.84], taille: [2.6, 2.2], tronc: 0.08 }),
  espece('pin', (l) => feuilluDe({ graine: 9, fut: 3.9, penche: 0.16, r: 0.14, K: 13, depart: 6, long: (u) => 1.75 - 0.9 * u, monte: (u) => 0.32 + 0.5 * u, leve: 0.05, feuille: 0.62, nb: 4, aiguilles: true }, l), { aiguilles: 1, cime: [4.0, 2.1, 0.95], ecorce: [1.0, 0.72, 0.56], teinte: [0.95, 1.05, 0.85], taille: [2.0, 1.6], tronc: 0.11 }),
  espece('cerisier', (l) => feuilluDe({ graine: 11, fut: 2.9, penche: -0.08, r: 0.14, K: 11, depart: 3, long: (u) => 1.75 - 0.75 * u, monte: (u) => 0.45 + 0.7 * u, leve: 0.03, feuille: 0.52, nb: 4 }, l), { cime: [2.7, 1.95, 1.3], ecorce: [0.72, 0.60, 0.58], fleur: [0.86, 0.50, 0.58, 0.93], taille: [1.35, 0.9], tronc: 0.12 }),
  espece('saule', (l) => feuilluDe({ graine: 13, fut: 3.0, r: 0.2, K: 13, depart: 4, long: (u) => 1.6 - 0.6 * u, monte: (u) => 0.75 + 0.5 * u, leve: -0.02, feuille: 0.62, nb: 3, pend: true }, l), { cime: [2.6, 2.1, 1.9], teinte: [1.12, 1.16, 0.86], taille: [1.9, 1.2], tronc: 0.16 }),
  espece('erable', (l) => feuilluDe({ graine: 17, fut: 3.6, r: 0.15, K: 13, depart: 3, long: (u) => 1.55 - 0.7 * u, monte: (u) => 0.35 + 0.95 * u, feuille: 0.56, nb: 4 }, l), { cime: [3.0, 1.8, 1.7], teinte: [1, 0.96, 0.9], fleur: [0.42, 0.10, 0.018, 0.72], taille: [1.6, 1.4], tronc: 0.12 }),
  espece('buisson', (l) => feuilluDe({ graine: 21, fut: 0.9, r: 0.06, K: 14, depart: 1, long: () => 1.15, monte: (u) => 0.5 + 1.3 * u, feuille: 0.62, nb: 4 }, l), { cime: [0.85, 1.25, 0.95], teinte: [0.82, 0.95, 0.82], taille: [0.7, 0.6], tronc: 0.05 }),
]);
export const NUMERO_ESPECE = Object.freeze(Object.fromEntries(ESPECES.map((e, k) => [e.nom, k])));
// Quelle espèce pousse ici : des bosquets d'une même espèce, quelques-unes mêlées ; les saules près de l'eau, les sapins en altitude.
export function especeEn(gi, gj, altitude) {
  if (altitude + hasard(gi >> 3, gj >> 3, 65) * 0.12 > 110) return 0;
  const r = hasard(gi, gj, 91) / 1023; if (altitude < 1.8 && r < 0.34) return 6;
  const bosquet = hasard(gi >> 3, gj >> 3, 92) / 1023, t = r < 0.72 ? bosquet : hasard(gi, gj, 93) / 1023;
  return t < 0.40 ? 1 : t < 0.56 ? 2 : t < 0.66 ? 3 : t < 0.78 ? 4 : t < 0.84 ? 5 : t < 0.95 ? 7 : 8;
}
