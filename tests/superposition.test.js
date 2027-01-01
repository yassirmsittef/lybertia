// Rien ne se superpose dans les villes ni dans leurs bâtiments (D111) : tout ce qui a une taille connue (places.js), deux à deux.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAUSSEE, FEUILLAGES, entreeDe, gardesDe, jardin, jardinsDeLaPlace, porteEnVille, recouvre, rues, toiture } from '../src/monde/decor.js';
import { ESPECES } from '../src/monde/arbres.js';
import { genreEnVille, interieur, structure } from '../src/monde/interieurs.js';
import { PLACES } from '../src/monde/places.js';
import { BATIMENTS_CITES, CITES, COEUR_DM, JARDINS_CITES } from '../src/monde/relief.js';

const FORMES = [[0, 0.25, 0, 0], [1, 0.3, 0, 0], [0, 0.18, 0.9, 0], [1, 0.62, 0, 0]], TOLERE = 0.03;
const enMetres = (b) => ({ x: b.x / 10, z: b.z / 10, y: CITES[b.cite].niveau / 100, w: b.l / 10, d: b.p / 10, h: b.h / 10, graine: b.graine / 37, forme: b.h > 450 ? FORMES[b.forme] : [0, 0, 0, 0], cote: b.cote, maison: b.cote != null && b.l < 110 });
const emprise = (o, quoi) => { const p = PLACES[o.objet]; return p ? [{ quoi: `${o.objet} (${quoi})`, objet: o.objet, x: o.x, z: o.z, w: p[0] * o.ech, d: p[1] * o.ech, rot: o.rot, y0: o.y, y1: o.y + p[2] * o.ech }] : []; };
// Toutes les paires proches, par cases ; voulu(a, b) : ce qui se touche exprès.
function paires(l, voulu) {
  const C = 14, g = new Map(), r = new Map(); l.forEach((o, i) => { const k = `${Math.floor(o.x / C)},${Math.floor(o.z / C)}`; if (!g.has(k)) g.set(k, []); g.get(k).push(i); });
  l.forEach((o, i) => { for (let a = -1; a <= 1; a += 1) for (let b = -1; b <= 1; b += 1) for (const k of g.get(`${Math.floor(o.x / C) + a},${Math.floor(o.z / C) + b}`) ?? []) { const q = l[k]; if (k <= i || o.y1 <= q.y0 + 0.02 || q.y1 <= o.y0 + 0.02 || voulu(o, q)) continue; const p = recouvre(o, q); if (p > TOLERE) { const c = [o.quoi, q.quoi].sort().join(' × '), e = r.get(c) ?? [0, 0, '']; r.set(c, [e[0] + 1, Math.max(e[1], p), `${o.x.toFixed(1)}, ${o.z.toFixed(1)}`]); } } });
  return [...r].map(([c, [n, p, ou]]) => `${n} fois, ${p.toFixed(2)} m : ${c} (${ou})`);
}
const VELOS = new Set(['velo', 'velo-ville', 'vtt']), deux = (a, b, f) => f(a.objet, b.objet) || f(b.objet, a.objet);
const EXPRES = (a, b) => deux(a, b, (p, q) => (p === 'arceaux' && VELOS.has(q)) || (p === 'tronc' && q === 'banc-rond')) || (a.objet === 'rocher' && b.objet === 'rocher');   // un vélo à son arceau, un banc autour de son arbre, des rochers en tas

test('dans les cinq villes : bâtiments, toits, portes, arbres, voitures et mobilier, rien l’un dans l’autre', () => {
  for (const [k, c] of CITES.entries()) {
    const y = c.niveau / 100, l = [], arbres = [], gardes = [], villes = BATIMENTS_CITES.filter((b) => b.cite === k).map(enMetres);
    for (const b of villes) {
      const e = entreeDe(b, porteEnVille(b, c)), g = gardesDe(b, e); gardes.push(...g); l.push({ quoi: b.maison ? 'maison' : 'immeuble', bati: true, ...g[0], y0: y, y1: y + b.h }, { quoi: 'passage de porte', bati: true, ...g[1], y0: y, y1: y + 2 }, ...e.slice(1).flatMap((o) => emprise(o, 'porte')).map((o) => ({ ...o, bati: true })));
      if (b.maison) l.push({ quoi: 'toit', x: b.x, z: b.z, w: b.w + 1.1, d: b.d + 1.1, y0: y + b.h, y1: y + b.h + 2.5 }); else l.push(...toiture(b).filter((o) => o.objet !== 'gardecorps').flatMap((o) => emprise(o, 'toit')));
    }
    const r = rues({ x: c.x / 10, z: c.z / 10, y }, { rayon: c.rayon / 10, coeur: COEUR_DM / 10, gardes }); l.push(...r.decor.flatMap((o) => emprise(o, 'rue'))); arbres.push(...r.arbres); assert.ok(r.arbres.length > 600 && r.lampes.length > 100, `${c.nom} : ${r.arbres.length} arbres, ${r.lampes.length} lampadaires`);
    for (const j of JARDINS_CITES.filter((q) => q.cite === k)) { const q = jardin({ x: j.x / 10, z: j.z / 10, y, graine: j.graine, cour: j.cour }); l.push(...q.decor.flatMap((o) => emprise(o, j.cour ? 'cour' : 'jardin'))); arbres.push(...q.arbres); }
    for (const [x, , z] of arbres) l.push({ quoi: 'tronc', objet: 'tronc', x, z, w: 0.5, d: 0.5, y0: y, y1: y + 3 });
    assert.deepEqual(paires(l, (a, b) => (a.bati && b.bati && a.quoi !== b.quoi) || EXPRES(a, b)), [], c.nom);
    // Aucun feuillage n'entre dans un mur ; la largeur des feuillages est celle de leurs maillages.
    for (const [x, , z, e, essence] of arbres) for (const b of villes) { if (Math.abs(b.x - x) > 24 || Math.abs(b.z - z) > 24) continue; const d = Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w / 2), Math.max(0, Math.abs(z - b.z) - b.d / 2)); assert.ok(d >= FEUILLAGES[essence] * e, `${c.nom} : ${essence} à ${x.toFixed(1)}, ${z.toFixed(1)} : ${(FEUILLAGES[essence] * e - d).toFixed(2)} m dans un mur`); }
  }
  for (const e of ESPECES) if (FEUILLAGES[e.nom]) { const m = e.mailles[0], r = []; for (let i = 0; i < m.length; i += 7) r.push(Math.hypot(m[i], m[i + 2])); r.sort((a, b) => a - b); assert.ok(r[Math.floor(r.length * 0.99)] <= FEUILLAGES[e.nom], e.nom); }
});
test('dans les bâtiments : aucun meuble dans un autre, à aucun étage', () => {
  const l = []; let n = 0;
  for (const b of BATIMENTS_CITES) { const o = enMetres(b), S = structure(o, entreeDe(o, porteEnVille(o, CITES[b.cite]))[0], 0), g = genreEnVille(b); interieur(S, g).decor.forEach((d, k) => { const m = d.filter((q) => q.objet !== 'tapis' && q.y < S.etage(k) + 0.3).flatMap((q) => emprise(q, g)); n += m.length; l.push(...paires(m, () => false).map((q) => `${o.x}, ${o.z}, étage ${k} : ${q}`)); }); }
  assert.ok(n > 100_000, String(n)); assert.deepEqual(l, []);
});
test('sur la grande place : les jardins, leurs arbres et le mobilier des allées', () => {
  const j = jardinsDeLaPlace(() => true), l = [...j.decor.flatMap((o) => emprise(o, 'place')), ...j.arbres.map(([x, z]) => ({ quoi: 'tronc', objet: 'tronc', x, z, w: 0.5, d: 0.5, y0: 0, y1: 3 }))];
  for (const [rayon, n] of [[94.5, 24], [134, 24]]) for (let k = 0; k < n; k += 1) { const a = ((k + 0.5) / n) * 2 * Math.PI; l.push({ quoi: 'mobilier de l’allée', x: Math.cos(a + 1.3 / rayon) * rayon, z: Math.sin(a + 1.3 / rayon) * rayon, w: 5, d: 1.4, rot: -a - Math.PI / 2, y0: 0, y1: 4 }); }
  assert.ok(CHAUSSEE > 0); assert.deepEqual(paires(l, EXPRES), []);
});
