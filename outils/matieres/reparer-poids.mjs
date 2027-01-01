// Les os des habitants, réparés (D73). Chez le corps de femme, les mains pendent contre les hanches : le calcul automatique des poids
// (habitants.py) avait accroché quelques sommets du pantalon, de la veste et de la jupe à la main, et quelques sommets de la manche à la
// cuisse. Bras baissés, rien ne se voyait ; bras levés, le vêtement s'étirait de la hanche à la main.
//   · Un vrai avant-bras (ou une vraie main) est un grand morceau d'un seul tenant : on n'y garde que les os du bras.
//   · Un petit morceau accroché à la main n'en est pas un : il prend les os du sommet sain le plus proche, dans le même vêtement.
// À lancer après habitants.py : node outils/matieres/reparer-poids.mjs. Le refaire ne change plus rien ;
// « --lisser » adoucit en plus le dessous des bras (une seule fois, sur un fichier neuf).
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'; import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const SAUT = 110;   // sur 255 : d'un sommet à son voisin
export const GRAND = 40;   // sommets d'un vrai morceau d'avant-bras, même de loin
const avant = (os) => os >= 9 && os % 3 !== 0, duBras = (os) => os >= 9;

export function lire(b) {
  const n = b.readUInt32LE(10), h = JSON.parse(b.subarray(14, 14 + n)), o = b.subarray(14 + n), lots = [];
  for (const c of h.corps) for (const niveau of ['pres', 'loin']) {
    const [d, combien] = c[niveau].sommets, [di, ni, t] = c[niveau].indices;
    const V = Array.from({ length: combien }, (_, i) => { const k = d + i * h.pas; return { k, p: [0, 2, 4].map((j) => (o.readInt16LE(k + j) / 32767) * h.echelle), z: o[k + 6], w: o[k + 7], os: [o[k + 12], o[k + 13]] }; });
    const F = Array.from({ length: ni }, (_, i) => (t === 2 ? o.readUInt16LE(di + i * 2) : o.readUInt32LE(di + i * 4))); lots.push({ taille: c.taille, niveau, V, F });
  }
  return { o, lots };
}
const part = (v) => (avant(v.os[0]) ? v.w : 0) + (avant(v.os[1]) ? 255 - v.w : 0), tient = (v) => part(v) > 12;

// Les triangles qui relient un avant-bras à autre chose qu'un bras : ceux qui s'étirent.
export function etires({ V, F }) {
  let n = 0; for (let i = 0; i < F.length; i += 3) { const T = [V[F[i]], V[F[i + 1]], V[F[i + 2]]]; if (T.some(tient) && T.some((v) => !tient(v) && !duBras(v.w >= 128 ? v.os[0] : v.os[1]))) n += 1; } return n;
}
export function reparer({ V, F }, lisse = false) {
  const premier = new Map(), P = V.map((v, i) => { const k = `${v.z}:${v.p.map((x) => x.toFixed(4))}`; if (!premier.has(k)) premier.set(k, i); return premier.get(k); });
  const par = P.slice(), racine = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let i = 0; i < F.length; i += 3) { const T = [P[F[i]], P[F[i + 1]], P[F[i + 2]]]; for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) if (tient(V[T[a]]) && tient(V[T[b]])) par[racine(T[a])] = racine(T[b]); }
  const G = new Map(); V.forEach((v, i) => { if (!tient(v)) return; const r = racine(P[i]); if (!G.has(r)) G.set(r, []); G.get(r).push(v); });
  const sains = V.filter((v) => !tient(v) && !avant(v.os[v.w >= 128 ? 0 : 1])); let changes = 0; const faits = [];
  for (const l of G.values()) for (const v of l) {
    if (l.length >= GRAND) { if (duBras(v.os[0]) && !duBras(v.os[1]) && v.w < 255 && avant(v.os[0])) { faits.push([v, [v.os[0], v.os[0]], 255]); } else if (!duBras(v.os[0]) && v.w > 0) faits.push([v, [v.os[1], v.os[1]], 255]); continue; }
    let m = null, dm = 1e9; for (const s of sains) { if (s.z !== v.z) continue; const d = (s.p[0] - v.p[0]) ** 2 + (s.p[1] - v.p[1]) ** 2 + (s.p[2] - v.p[2]) ** 2; if (d < dm) { dm = d; m = s; } } if (m) faits.push([v, [...m.os], m.w]);
  }
  // Sous le bras, le passage du torse au bras se fait en douceur : là où il saute d'un sommet à l'autre, on prend la moyenne des voisins.
  const bras = (v) => (duBras(v.os[0]) ? v.w : 0) + (duBras(v.os[1]) ? 255 - v.w : 0), voisins = new Map(), brusques = new Set();
  for (const [v, os, w] of faits.splice(0)) { if (v.os[0] === os[0] && v.os[1] === os[1] && v.w === w) continue; v.os = os; v.w = w; changes += 1; }
  for (let i = 0; i < F.length; i += 3) { const T = [P[F[i]], P[F[i + 1]], P[F[i + 2]]], q = T.map((x) => bras(V[x])); for (const a of T) { if (!voisins.has(a)) voisins.set(a, new Set()); for (const b of T) if (b !== a) voisins.get(a).add(b); } if (Math.max(...q) - Math.min(...q) > SAUT) for (const a of T) brusques.add(a); }
  for (const a of [...brusques]) for (const b of voisins.get(a)) brusques.add(b);
  const simple = (v) => v.os.every((x) => x === 0 || x === 1 || x === 9 || x === 12), doux = [...brusques].filter((i) => simple(V[i])), val = new Map(doux.map((i) => [i, bras(V[i])]));
  for (let k = 0; k < 12; k += 1) for (const i of doux) { const l = [...voisins.get(i)]; val.set(i, (val.get(i) + l.reduce((x, j) => x + (val.get(j) ?? bras(V[j])), 0) / l.length) / 2); }
  if (lisse) V.forEach((v, i) => { if (!val.has(P[i])) return; const tronc = v.os.find((x) => x < 9) ?? 1, b = v.p[0] < 0 ? 9 : 12; faits.push([v, [b, tronc], Math.round(val.get(P[i]))]); });
  for (const [v, os, w] of faits) { if (v.os[0] === os[0] && v.os[1] === os[1] && v.w === w) continue; v.os = os; v.w = w; changes += 1; } return changes;
}
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const f = process.argv.slice(2).find((x) => !x.startsWith('--')) ?? fileURLToPath(new URL('../../src/monde/matieres/habitants.bin', import.meta.url)), b = readFileSync(f), { o, lots } = lire(b);
  for (const l of lots) { const av = etires(l), n = reparer(l, process.argv.includes('--lisser')); for (const v of l.V) { o[v.k + 7] = v.w; o[v.k + 12] = v.os[0]; o[v.k + 13] = v.os[1]; } console.log(`corps de ${l.taille} m, ${l.niveau} : ${n} sommets réparés, triangles étirés ${av} → ${etires(l)}`); }
  writeFileSync(f, b);
}
