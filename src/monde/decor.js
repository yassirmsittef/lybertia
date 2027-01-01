// Le décor du Monde (D69) : ce qui entoure les bâtiments et les remplit. Module pur : des listes d'objets (objets.js), toujours les
// mêmes pour les mêmes bâtiments. Rien ici n'est dans l'état du Pays : c'est un décor, comme l'herbe et les arbres.
//   { objet, x, y, z, rot, ech, teinte } ; rot : le même angle que celui des bâtiments (x' = c·x + s·z, z' = −s·x + c·z).
import { PLACES } from './places.js';
const alea = (a, b, c) => { let h = Math.imul(Math.round(a) | 0, 374761393) + Math.imul(Math.round(b) | 0, 668265263) + Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// Deux rectangles posés au sol ({ x, z, w, d, rot }) se recouvrent-ils ? De combien (m) ; 0 : non.
export function recouvre(a, b) {
  let m = Infinity; const A = [Math.cos(a.rot ?? 0), Math.sin(a.rot ?? 0)], B = [Math.cos(b.rot ?? 0), Math.sin(b.rot ?? 0)];
  for (const [u, v] of [[A[0], -A[1]], [A[1], A[0]], [B[0], -B[1]], [B[1], B[0]]]) {
    const demi = (o, [c, s]) => (o.w / 2) * Math.abs(c * u - s * v) + (o.d / 2) * Math.abs(s * u + c * v), p = demi(a, A) + demi(b, B) - Math.abs((b.x - a.x) * u + (b.z - a.z) * v); if (p <= 0) return 0; m = Math.min(m, p);
  }
  return m;
}
// Vers où regarde la porte d'un bâtiment d'une ville (en m) : sa rue (cote, relief.js), ou, au cœur, le dos au milieu de la ville. c : la ville, en dm.
export const porteEnVille = (b, c) => { const dx = b.x - c.x / 10, dz = b.z - c.z / 10; return b.cote != null ? [[b.x + 99, b.z], [b.x, b.z - 99], [b.x - 99, b.z], [b.x, b.z + 99]][b.cote] : Math.abs(dx) > Math.abs(dz) ? [b.x - Math.sign(dx) * 99, b.z] : [b.x, b.z - Math.sign(dz || 1) * 99]; };
// Ce qu'un bâtiment demande de laisser libre devant lui : ses murs, le passage de sa porte, ses deux jardinières (entreeDe).
export const gardesDe = (b, [porte, ...bacs]) => [{ x: b.x, z: b.z, w: b.w, d: b.d, rot: b.rot ?? 0, mur: true }, { x: porte.x + Math.sin(porte.rot), z: porte.z + Math.cos(porte.rot), w: 1.7, d: 2, rot: porte.rot }, ...bacs.map((o) => ({ x: o.x, z: o.z, w: 1.5 * o.ech, d: 1.5 * o.ech, rot: o.rot }))];
// La largeur d'un feuillage, du tronc au bord, pour un arbre de taille 1 (arbres.js ; tests/decor.test.js la mesure).
export const FEUILLAGES = Object.freeze({ chene: 1.7, bouleau: 1.2, peuplier: 0.7, pin: 1.95, cerisier: 1.85, erable: 1.5 });
export const TRAME = 36, CHAUSSEE = 4;   // une ville : une rue tous les 36 m, 8 m de chaussée
const TOILES = [[0.62, 0.60, 0.55], [0.36, 0.42, 0.46], [0.60, 0.42, 0.30], [0.38, 0.45, 0.36]], CARROSSERIES = [[0.86, 0.87, 0.88], [0.10, 0.11, 0.12], [0.55, 0.57, 0.60], [0.13, 0.19, 0.32], [0.45, 0.08, 0.07], [0.30, 0.33, 0.32], [0.74, 0.72, 0.66], [0.16, 0.30, 0.27]];
const vers = (b, x, z, rot = b.rot ?? 0) => { const c = Math.cos(rot), s = Math.sin(rot); return [b.x + c * x + s * z, b.z - s * x + c * z]; };

// Le toit d'un immeuble : des machines, la sortie de l'escalier, un garde-corps.
export function toiture(b) {
  const r = [], [rond = 0, effile = 0, torsion = 0] = b.forme ?? [], L = b.w * (1 - effile), P = b.d * (1 - effile), y = (b.y ?? 0) + b.h, g = Math.round((b.graine ?? 0) * 37) + Math.round(b.x) * 7 + Math.round(b.z), petit = Math.min(L, P); if (petit < 4.2) return r;
  const rot = (b.rot ?? 0) + torsion, B = { ...b, rot }, ajouter = (objet, x, z, a = 0, ech = 1) => { const [X, Z] = vers(B, x, z); r.push({ objet, x: X, y, z: Z, rot: rot + a, ech }); };
  if (petit > 7) ajouter('edicule', -L * 0.20, -P * 0.18, alea(g, 1, 1) < 0.5 ? 0 : Math.PI / 2, 0.92); ajouter('clim', L * (petit > 7 ? 0.20 : 0), P * 0.16, alea(g, 2, 1) < 0.5 ? 0 : Math.PI / 2, petit > 7 ? 1 : 0.72);
  if (petit > 9) { ajouter('clim', L * 0.22, -P * 0.20, Math.PI / 2, 0.9); if (alea(g, 3, 1) < 0.6) ajouter('clim', -L * 0.18, P * 0.24, 0, 0.8); }
  if (rond) { const R = petit / 2 - 0.25, n = Math.max(6, Math.round((2 * Math.PI * R) / 2)); for (let k = 0; k < n; k += 1) { const a = (k / n) * 2 * Math.PI; ajouter('gardecorps', Math.cos(a) * R, Math.sin(a) * R, -a + Math.PI / 2, (Math.PI * R) / n); } }
  else for (const [l, p, a] of [[L, P, 0], [P, L, Math.PI / 2]]) { const n = Math.max(1, Math.round((l - 0.5) / 2)), e = (l - 0.5) / (2 * n); for (const s of [-1, 1]) for (let k = 0; k < n; k += 1) { const t = -l / 2 + 0.25 + e * (2 * k + 1), q = s * (p / 2 - 0.25); ajouter('gardecorps', a ? q : t, a ? t : q, a, e); } }
  return r;
}
// L'entrée, au milieu de la façade la plus proche de la porte.
export function entreeDe(b, porte) {
  const rot = b.rot ?? 0, c = Math.cos(rot), s = Math.sin(rot), dx = porte[0] - b.x, dz = porte[1] - b.z, lx = c * dx - s * dz, lz = s * dx + c * dz, rond = (b.forme?.[0] ?? 0) > 0.5, y = b.y ?? 0;
  const a = rond ? Math.atan2(lx, lz) : Math.abs(lx) / b.w > Math.abs(lz) / b.d ? (lx > 0 ? Math.PI / 2 : -Math.PI / 2) : lz > 0 ? 0 : Math.PI, d = rond ? Math.min(b.w, b.d) / 2 - 0.22 : (Math.abs(Math.sin(a)) > 0.5 ? b.w : b.d) / 2 - 0.06, [x, z] = vers(b, Math.sin(a) * d, Math.cos(a) * d);
  return [{ objet: 'entree', x, y, z, rot: rot + a, ech: 1 }, ...[-1, 1].map((q) => { const [X, Z] = vers(b, Math.sin(a) * (d + 1.1) + Math.cos(a) * 2.9 * q, Math.cos(a) * (d + 1.1) - Math.sin(a) * 2.9 * q); return { objet: 'jardiniere', x: X, y, z: Z, rot: rot + a, ech: 0.62 }; })];
}
// L'intérieur d'une salle : ce qu'on y fait décide de ses meubles. La table du milieu, des coins où s'asseoir, des livres, des bureaux.
export function meublesDeSalle(s, genre, { plancher = 0.82, plafond = 9.4 } = {}) {
  const r = [], rot = -s.a, B = { x: s.x, z: s.z, rot }, g = Math.round(s.x * 3 + s.z * 7), c0 = Math.cos(rot), s0 = Math.sin(rot), px = s.seuil[0] - s.x, pz = s.seuil[1] - s.z, porte = [c0 * px - s0 * pz, s0 * px + c0 * pz], teinte = TOILES[g & 3];
  const mettre = (objet, x, z, a = 0, ech = 1, y = plancher, t = teinte) => { if (y < 4 && Math.hypot(x - porte[0], z - porte[1]) < 4.6) return; const [X, Z] = vers(B, x, z); r.push({ objet, x: X, y, z: Z, rot: rot + a, ech, teinte: t }); };
  const chaises = genre === 'agora' ? 0 : 8; const siege = ['chaise', 'chaise-coque', 'fauteuil-bureau'][((g % 3) + 3) % 3], sofa = g & 1 ? 'canape' : 'canape-cuir', plantes = ['plante-ficus', 'plante-palme', 'plante-haute']; mettre('table', 0, 0, 0, 1.45); for (let k = 0; k < chaises; k += 1) { const a = (k / chaises) * 2 * Math.PI + 0.2; mettre(siege, Math.sin(a) * 2.25, Math.cos(a) * 2.25, a + Math.PI + (alea(g, k, 5) - 0.5) * 0.3); }
  if (genre === 'agora') for (const [R, n] of [[3.2, 10], [4.4, 14]]) for (let k = 0; k < n; k += 1) { const a = ((k + 0.5) / n) * 2 * Math.PI; mettre(R < 4 ? 'chaise-coque' : 'chaise', Math.sin(a) * R, Math.cos(a) * R, a + Math.PI); }
  for (const [qx, qz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { mettre(sofa, qx * 8.9, qz * 10.9, qz > 0 ? Math.PI : 0); if (qx * qz > 0) mettre(sofa, qx * 10.9, qz * 7.9, qx > 0 ? -Math.PI / 2 : Math.PI / 2); else for (const q of [7.2, 8.8]) mettre('fauteuil', qx * 10.7, qz * q, qx > 0 ? -Math.PI / 2 : Math.PI / 2); mettre(plantes[(((g + qx + 2 * qz) % 3) + 3) % 3], qx * 11, qz * 11, 0, 1.15); mettre('tapis', qx * 8.9, qz * 8.4, qx * qz > 0 ? 0 : Math.PI / 2, 0.95, plancher, [[0.48, 0.24, 0.20], [0.22, 0.32, 0.40], [0.36, 0.40, 0.28]][((g % 3) + 3) % 3]); mettre('table-basse', qx * 8.9, qz * 8.6, 0, 1); mettre('lampe-pied', qx * 10.9, qz * 9.6, 0, 1); }
  const murs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (const [mx, mz] of murs) for (const k of [-4.2, -1.4, 1.4, 4.2]) {
    if (Math.hypot(mx * 11.5 - porte[0], mz * 11.5 - porte[1]) < 5) continue; const x = mx * 11.5 + mz * k, z = mz * 11.5 + mx * k, a = mz ? (mz > 0 ? Math.PI : 0) : mx > 0 ? -Math.PI / 2 : Math.PI / 2;
    if (genre === 'bibliotheque') { mettre(Math.abs(k) > 2 ? 'etagere' : 'archives', x, z, a); continue; }
    if (['laboratoire', 'atelier', 'marche'].includes(genre)) { mettre('bureau', x - mx * 0.35, z - mz * 0.35, a, 1); mettre('fauteuil-bureau', x - mx * 1.25, z - mz * 1.25, a + Math.PI + (alea(k * 10, g, 9) - 0.5)); }
  }
  for (const x of [-7, 0, 7]) for (const z of [-7, 0, 7]) if (x || z || genre === 'agora') mettre('luminaire', x, z, 0, 1.7, plafond - 2.72); else mettre('grappe', 0, 0, 0, 2.6, plafond);
  return r;
}
// Ce qui existe en plusieurs versions, et ce qui les mêle : toujours le même tirage au même endroit.
export const GARES = Object.freeze([['voiture', 20], ['citadine', 20], ['berline', 17], ['suv', 16], ['fourgon', 7], ['pickup', 6], ['sportive', 4], ['taxi', 6], ['scooter', 4]]), BANCS = Object.freeze(['banc', 'banc-droit', 'banc-pierre', 'banc-double']);
const tirer = (liste, u) => { const total = liste.reduce((a, [, p]) => a + p, 0); let t = u * total; for (const [n, p] of liste) { t -= p; if (t < 0) return n; } return liste.at(-1)[0]; };
// Chaque ville a son allure : ses lampadaires, ses bancs, ses arbres.
const STYLES = [{ lampadaire: 'lampadaire', haut: 5.1, banc: ['banc', 'banc-double'], arbres: ['chene', 'bouleau', 'cerisier'] }, { lampadaire: 'lampadaire-moderne', haut: 5, banc: ['banc-droit', 'banc-pierre'], arbres: ['bouleau', 'pin', 'erable'] }, { lampadaire: 'lampadaire-globe', haut: 3.9, banc: ['banc-double', 'banc'], arbres: ['cerisier', 'chene', 'peuplier'] }];
// Une ville : ses rues en trame, des lampadaires, des bancs, des voitures garées, des arbres sur les trottoirs.
// coeur : au-delà, des quartiers de maisons ; moins de voitures, pas de feux ni de terrasses. gardes : ce qu'il faut laisser libre
// (gardesDe) ; rien ne s'y pose, et un arbre ne pousse jamais dans un mur.
export function rues(cite, { rayon = 200, coeur = 200, gardes = [] } = {}) {
  const cases = new Map(); for (const q of gardes) { const k = `${Math.floor(q.x / 20)},${Math.floor(q.z / 20)}`; if (!cases.has(k)) cases.set(k, []); cases.get(k).push(q); }
  const autour = (x, z) => { const l = [], i = Math.floor(x / 20), j = Math.floor(z / 20); for (let a = -1; a <= 1; a += 1) for (let b = -1; b <= 1; b += 1) l.push(...(cases.get(`${i + a},${j + b}`) ?? [])); return l; };
  const gene = (objet, x, z, rot, ech = 1) => { const [w, d] = PLACES[objet] ?? [0.5, 0.5], o = { x, z, w: w * ech, d: d * ech, rot }; return autour(x, z).some((q) => recouvre(o, q) > 0); };
  const place = (x, z) => Math.min(9, ...autour(x, z).filter((q) => q.mur).map((q) => Math.hypot(Math.max(0, Math.abs(x - q.x) - q.w / 2), Math.max(0, Math.abs(z - q.z) - q.d / 2))));   // du tronc au mur le plus proche
  const decor = [], lampes = [], arbres = [], X = cite.x, Z = cite.z, y = cite.y, N = Math.ceil(rayon / TRAME) + 1, style = STYLES[Math.floor(alea(X, Z, 3) * STYLES.length)];
  const bati = (i, j) => Math.hypot(i, j) * TRAME <= rayon - 16;   // un îlot de la ville (relief.js) : une rue borde toujours au moins un îlot
  for (let i = -N; i < N; i += 1) for (let j = -N; j <= N; j += 1) for (const axe of [0, 1]) {
    // Un tronçon : entre deux carrefours, le long de l'axe (i + ½)·36.
    const ax = (i + 0.5) * TRAME, m = j * TRAME, P = (d, l) => (axe ? [X + m + l, Z + ax + d] : [X + ax + d, Z + m + l]), g = (k) => alea(Math.round(X + i * 91 + axe * 7), Math.round(Z + j * 57), k); if (!bati(i, j) && !bati(i + 1, j)) continue; const bas = Math.hypot(ax, m) > coeur;
    const long = axe ? Math.PI / 2 : 0, face = (s) => (axe ? (s > 0 ? Math.PI : 0) : s > 0 ? -Math.PI / 2 : Math.PI / 2), poser = (objet, d, l, rot = 0, ech = 1, teinte) => { const [x, z] = P(d, l); if (Math.abs(d) > CHAUSSEE && gene(objet, x, z, rot, ech)) return null; decor.push({ objet, x, y, z, rot, ech, ...(teinte ? { teinte } : {}) }); return [x, z]; };
    const essence = style.arbres[Math.floor(g(301) * style.arbres.length)], voulu = g(310) < (bas ? 0.05 : 0.10) ? (g(311) < 0.5 ? 1 : -1) : 0, arret = voulu && !gene('abribus', ...P(voulu * 5.15, 1.2), face(voulu)) ? voulu : 0;
    for (const s of [-1, 1]) {
      if (arret === s) { poser('abribus', s * 5.15, 1.2, face(s)); if (g(312) < 0.55) poser('bus', s * 2.62, 0.3, long + (s > 0 ? 0 : Math.PI), 1, [[0.80, 0.82, 0.84], [0.72, 0.16, 0.12], [0.16, 0.36, 0.52]][Math.floor(g(313) * 3)]); } else for (const l of [-8.1, -2.7, 2.7, 8.1]) if (g(l * 10 + s * 3 + 40) < (bas ? 0.2 : 0.36)) {
        const u = g(l * 7 + s + 90), quoi = tirer(GARES, g(l * 13 + s * 5 + 400)); const teinte = quoi === 'taxi' ? [0.93, 0.68, 0.10] : quoi === 'fourgon' && u < 0.6 ? [0.88, 0.88, 0.87] : CARROSSERIES[Math.floor(u * CARROSSERIES.length)]; if (quoi === 'scooter') for (const q of [-1.1, 0, 1.1]) poser(g(q * 9 + l) < 0.6 ? 'scooter' : 'moto', s * 3.0, l + q, long + (s * Math.PI) / 2 + 0.12, 1, CARROSSERIES[Math.floor(g(q * 3 + l + 60) * CARROSSERIES.length)]); else poser(quoi, s * 2.95, l, long + (s > 0 ? 0 : Math.PI), 1, teinte);
      }
      for (const l of [-9.5, 0, 9.5]) {
        if (l === 0 ? s > 0 : s < 0) { if (l === 0) for (const q of arret === s ? [-2.4, -3.2] : [0, -2.4, -3.2]) { const o = poser(style.lampadaire, s * 4.75, q, face(s), style.lampadaire === 'lampadaire' ? 1.15 : 1); if (o) { lampes.push([o[0], y + style.haut, o[1]]); break; } } if (l === 0) continue; }
        const [x, z] = P(s * 4.4, l); if ((arret === s && Math.abs(l) <= 6) || gene('', x, z, 0)) continue;
        const veut = (1.3 + g(l + s * 5 + 7) * 0.4) * (essence === 'peuplier' ? 1.3 : essence === 'cerisier' ? 0.85 : 1), peut = (place(x, z) - 0.05) / FEUILLAGES[essence]; arbres.push(peut >= 0.95 || essence === 'peuplier' ? [x, y, z, Math.min(veut, peut), essence] : [x, y, z, Math.min(1.75, (place(x, z) - 0.05) / FEUILLAGES.peuplier), 'peuplier']);
      }
      if (arret === s) continue;
      if (g(s + 200) < 0.34) { for (const l of [4.6, 5.4, 6.2, 4.2]) if (poser(style.banc[g(s + 205) < 0.6 ? 0 : 1], s * 5.0, l, face(s))) break; } else if (!bas && g(s + 206) < 0.16) poser('terrasse', s * 5.3, 4.8, long + g(s + 207) * 0.5, 1, [[0.70, 0.20, 0.16], [0.82, 0.78, 0.68], [0.20, 0.34, 0.30]][Math.floor(g(s + 208) * 3)]);
      if (g(s + 230) < 0.4) poser(g(s + 231) < 0.35 ? 'poubelle-tri' : 'poubelle', s * 4.7, 2.2, face(s), 0.9);
      if (g(s + 240) < 0.16) { poser('arceaux', s * 5.0, -4.6, long + Math.PI / 2, 1); for (const q of [-0.62, 0.22]) if (g(s + q * 10 + 250) < 0.7) poser(['velo', 'velo-ville', 'vtt'][Math.floor(g(s + q * 7 + 260) * 3)], s * 5.0, -4.6 + q, long + Math.PI / 2, 1, CARROSSERIES[Math.floor(g(q * 5 + s + 270) * CARROSSERIES.length)]); }
      else if (g(s + 241) < 0.14) poser(['boite-lettres', 'bouche-incendie', 'horodateur', 'jardiniere-ronde', 'jardiniere'][Math.floor(g(s + 242) * 5)], s * 4.85, -4.4, face(s), g(s + 242) > 0.8 ? 0.7 : 1);
      // Aux carrefours : un feu et le nom des rues ; des bornes au bord du passage.
      if (s > 0 && !bas) poser('feu-tricolore', s * 4.55, axe ? -12.3 : -13.4, long + Math.PI); else if (s < 0 && g(281) < 0.5) poser('panneau-rue', s * 4.8, 13.4, long);
      if (!bas && g(s + 290) < 0.35) for (const l of [11.3, 12.5]) poser('borne', s * 4.5, l);
    }
  }
  // Au milieu de la ville, là où rien n'est bâti : une place, sa fontaine, ses bancs, un kiosque.
  decor.push({ objet: 'fontaine', x: X, y, z: Z, rot: 0, ech: 1 }); for (let k = 0; k < 8; k += 1) { const a = (k / 8) * 2 * Math.PI + 0.39, b = [Math.cos(a), Math.sin(a)]; decor.push({ objet: k % 2 ? 'jardiniere-ronde' : style.banc[(k >> 1) % 2], x: X + b[0] * 6.2, y, z: Z + b[1] * 6.2, rot: -a - Math.PI / 2, ech: 1 }); if (k % 2) arbres.push([X + b[0] * 9.6, y, Z + b[1] * 9.6, 1.25, 'cerisier']); }
  decor.push({ objet: 'kiosque', x: X + 10.2, y, z: Z - 1, rot: 1.2, ech: 1 }, { objet: 'terrasse', x: X - 9.8, y, z: Z + 2.2, rot: 0.4, ech: 1, teinte: [0.82, 0.78, 0.68] }, { objet: 'terrasse', x: X - 10.2, y, z: Z - 1.6, rot: 1.1, ech: 1, teinte: [0.82, 0.78, 0.68] });
  return { decor, lampes, arbres };
}
// Un jardin de ville, sur un îlot laissé libre (D111) : { x, z, y, graine, cour } ; cour : la petite cour d'une maison.
export function jardin({ x, z, y, graine: g, cour = false }) {
  const decor = [], arbres = [], a = (k) => alea(x * 10, z * 10 + g, k), poser = (objet, u, w, rot = 0, ech = 1, teinte) => decor.push({ objet, x: x + u, y, z: z + w, rot, ech, ...(teinte ? { teinte } : {}) }), planter = (u, w, e, essence) => arbres.push([x + u, y, z + w, e, essence]), ESSENCES = ['chene', 'cerisier', 'bouleau', 'erable', 'pin'], e1 = ESSENCES[Math.floor(a(1) * 5)], e2 = ESSENCES[Math.floor(a(2) * 5)];
  if (cour) { planter(a(3) * 2 - 1, a(4) * 2 - 1, 1.1 + a(5) * 0.5, e1); poser('haie', 0, 3.9, 0, 1.2); poser('haie', 0, -3.9, 0, 1.2); if (a(6) < 0.6) poser('banc', 2.4, 1, -Math.PI / 2); else poser('terrasse', 2.4, 0.4, 0.4, 1, [0.82, 0.78, 0.68]); if (a(7) < 0.5) poser('rocher', -2.6, -2, a(8) * 6); return { decor, arbres }; }
  // Au milieu : une fontaine, un kiosque, un grand arbre et son banc rond, ou des rochers.
  const coeur = Math.floor(a(9) * 4); if (coeur === 0) poser('fontaine', 0, 0); else if (coeur === 1) poser('kiosque', 0, 0, a(10) * 6); else if (coeur === 2) { planter(0, 0, 2.1, 'chene'); poser('banc-rond', 0, 0, 0, 1.15); } else for (const [u, w, e] of [[0, 0, 1.6], [1.8, 1.1, 1], [-1.4, 1.5, 0.8]]) poser('rocher', u, w, a(11 + u) * 6, e);
  // Des haies tout autour, ouvertes au milieu de chaque côté ; des bancs face au milieu ; des arbres aux coins.
  for (let q = 0; q < 4; q += 1) { const c = Math.round(Math.cos((q * Math.PI) / 2)), s = Math.round(Math.sin((q * Math.PI) / 2)), en = (l, d) => [c * l + s * d, -s * l + c * d]; for (const l of [-8.6, -6.3, -4, 4, 6.3, 8.6]) poser('haie', ...en(l, 10.2), (q * Math.PI) / 2, 1.04); for (const l of [-3.4, 3.4]) if (a(20 + q * 3 + l) < 0.8) poser(BANCS[Math.floor(a(30 + q) * 4)], ...en(l, 6.4), (q * Math.PI) / 2 + Math.PI); if (a(40 + q) < 0.7) poser('jardiniere-ronde', ...en(0, 7.4)); planter(...en(7.6, 7.6), 1.3 + a(50 + q) * 0.5, q & 1 ? e2 : e1); }
  poser('lampadaire-globe', 5, 0, 0); poser('lampadaire-globe', -5, 0, 0); return { decor, arbres };
}
// Les jardins de la grande place : un par pelouse, tournés vers le centre, entre les rangées d'arbres. libre(x, z, r) : rien n'est bâti là.
export function jardinsDeLaPlace(libre) {
  const decor = [], arbres = [];
  for (const [rayon, n] of [[115, 12], [153, 12]]) for (let k = 0; k < n; k += 1) {
    const a = ((k + 0.5) / n) * Math.PI * 2, x = Math.cos(a) * rayon, z = Math.sin(a) * rayon; if (!libre(x, z, 15)) continue;
    const j = jardin({ x: 0, z: 0, y: 0, graine: rayon * 100 + k * 37 }), c = Math.cos(-a), s = Math.sin(-a), en = (u, w) => [x + c * u + s * w, z - s * u + c * w];
    for (const o of j.decor) { const [X, Z] = en(o.x, o.z); decor.push({ ...o, x: X, z: Z, rot: o.rot - a }); }
    for (const [u, y, w, e, essence] of j.arbres) arbres.push([...en(u, w), e, essence]);
  }
  return { decor, arbres };
}
// Le mobilier de la grande place, varié lui aussi. k : le rang autour du cercle.
export const bancDeLaPlace = (k, rayon) => BANCS[Math.floor(alea(k, rayon, 21) * BANCS.length)];
// Un chantier : des échafaudages autour de ce qui monte, étage par étage, et une grue au coin.
export function chantier(o, cote, y = 0) {
  const r = [], n = Math.max(1, Math.round(cote / 2.5)), e = cote / (n * 2.5), etages = Math.max(1, Math.min(6, Math.round((o.h ?? 8) / 4)));
  for (let q = 0; q < 4; q += 1) { const a = (q * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), d = cote / 2 + 0.75; for (let k = 0; k < n; k += 1) for (let f = 0; f < etages; f += 1) { const l = (-n / 2 + k + 0.5) * 2.5 * e; r.push({ objet: 'echafaudage', x: o.x + c * l + s * d, y: y + f * 4, z: o.z - s * l + c * d, rot: a, ech: e }); } }
  r.push({ objet: 'grue', x: o.x + cote / 2 + 4, y, z: o.z + cote / 2 + 4, rot: Math.PI * 1.25 + alea(o.x, o.z, 4) * 0.8, ech: Math.max(0.6, Math.min(1.2, ((o.h ?? 8) + 14) / 26)) });
  return r;
}
