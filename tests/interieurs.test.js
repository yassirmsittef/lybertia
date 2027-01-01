// L'intérieur des tours (D70) : on y entre par la porte, on monte à pied jusqu'en haut, et rien ne se traverse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { entreeDe } from '../src/monde/decor.js';
import { NOYAU, coupeDe, dansCoupe, genreDe, genreEnVille, interieur, structure } from '../src/monde/interieurs.js';
import { PLACES } from '../src/monde/places.js';
import { creerSolides } from '../src/monde/solides.js';
import { BATIMENTS_CITES, CITES } from '../src/monde/relief.js';

const FORMES = [[0, 0.25, 0, 0], [1, 0.3, 0, 0], [0, 0.18, 0.9, 0], [1, 0.62, 0, 0]];
const tours = [
  { x: 40, z: 30, w: 8, d: 8, h: 30, forme: [0, 0.2, 0, 0] }, { x: 40, z: 30, w: 8, d: 8, h: 32, forme: [1, 0.2, 0, 0] }, { x: -60, z: 20, w: 11, d: 11, h: 52, forme: [0, 0.35, 0.35, 0] }, { x: -60, z: 20, w: 11, d: 11, h: 48, forme: [1, 0.35, 0, 0] }, { x: 150, z: -20, w: 15, d: 15, h: 40, forme: [1, 0.12, 0, 0] },
  ...BATIMENTS_CITES.filter((_, k) => k % 23 === 0).map((b) => ({ x: b.x / 10, z: b.z / 10, y: CITES[b.cite].niveau / 100, w: b.l / 10, d: b.p / 10, h: b.h / 10, forme: b.h > 450 ? FORMES[b.forme] : [0, 0, 0, 0] })),
];
const monter = (b) => {
  const e = entreeDe(b, [b.x * 0.5 + 1, b.z * 0.5 - 2])[0], S = structure(b, e, 0.25), I = interieur(S, genreDe('', Math.round(b.x))), portes = I.portes.map((p) => ({ ...p })), dedans = creerSolides([...I.solides, ...portes]), monde = creerSolides([{ ...b, creux: e }], { ajouts: dedans.bruts });
  return { e, S, I, monde };
};
const marcheur = (monde, x, z, y) => { const sol = (X, Z, Y) => Math.max(b0, monde.dessus(X, Z, Y)); const b0 = y; return { ou: [x, z, y], vers(X, Z, pas = 0.06) { let [x1, z1, y1] = this.ou; const n = Math.ceil(Math.hypot(X - x1, Z - z1) / pas) * 2 + 4; for (let k = 0; k < n; k += 1) { const dx = X - x1, dz = Z - z1, l = Math.hypot(dx, dz); if (l < pas) break; const p = monde.avancer(x1, z1, (dx / l) * pas, (dz / l) * pas, { y: y1, sol: (a, c, h) => { const s = Math.max(b0, monde.dessus(a, c, h)); return h - s > 0.5 ? h : s; } }); x1 = p.x; z1 = p.z; const s = sol(x1, z1, y1); y1 = s; } this.ou = [x1, z1, y1]; return this; } }; };
const local = (o, rot, u, w) => [o.x + Math.cos(rot) * u + Math.sin(rot) * w, o.z - Math.sin(rot) * u + Math.cos(rot) * w];

test('dans chaque tour : on entre par la porte, et l’on monte à pied jusqu’au dernier étage', () => {
  for (const [i, b] of tours.entries()) {
    const { e, S, I, monde } = monter(b), y0 = b.y ?? 0, m = marcheur(monde, ...local(e, e.rot, 0, 4), y0); m.vers(...local(e, e.rot, 0, -1.4));
    assert.ok(dansCoupe(b, m.ou[0], m.ou[1], y0 + 1, 0.2), `tour ${i} : entré`); const N = S.noyau, A = 1.26, B = 0.36; m.vers(...local(N, N.rot, A, NOYAU.p + 0.75));
    for (let k = 0; k < S.n - 1; k += 1) { m.vers(...local(N, N.rot, A, -1.25)); m.vers(...local(N, N.rot, B, -1.25)); m.vers(...local(N, N.rot, B, NOYAU.p + 0.75)); assert.ok(Math.abs(m.ou[2] - S.etage(k + 1)) < 0.05, `tour ${i} (${JSON.stringify(b.forme)}, ${b.w} m) : étage ${k + 1} sur ${S.n - 1}, à ${m.ou[2].toFixed(2)} au lieu de ${S.etage(k + 1).toFixed(2)}`); m.vers(...local(N, N.rot, A, NOYAU.p + 0.75)); }
    assert.ok(I.etages.length === S.n && S.n >= (b.h < 12 ? 2 : 3), `tour ${i} : ${S.n} étages`);
  }
});
test('la façade arrête, des deux côtés et à tous les étages ; l’ascenseur fermé aussi', () => {
  for (const [i, b] of tours.entries()) {
    const { e, S, monde } = monter(b), y0 = b.y ?? 0;
    for (let k = 0; k < 16; k += 1) { const a = (k / 16) * 2 * Math.PI, loin = Math.hypot(b.w, b.d), p = [b.x + Math.sin(a) * loin, b.z + Math.cos(a) * loin]; if (Math.cos(a - e.rot) > 0.7) continue; const m = marcheur(monde, ...p, y0).vers(b.x, b.z); assert.ok(!dansCoupe(b, m.ou[0], m.ou[1], y0 + 1, 0.1), `tour ${i} : entré par le mur (${k})`); }
    for (const q of [0, Math.floor(S.n / 2), S.n - 1]) for (let k = 0; k < 12; k += 1) { const a = (k / 12) * 2 * Math.PI, y = S.etage(q), [x, z] = local(S.noyau, S.rot, 1.0, NOYAU.p + 0.7); if (!q && Math.cos(a - e.rot) > 0.5) continue; let X = x, Z = z; for (let t = 0; t < 400; t += 1) { const r = monde.avancer(X, Z, Math.sin(a) * 0.08, Math.cos(a) * 0.08, { y }); X = r.x; Z = r.z; } assert.ok(dansCoupe(b, X, Z, y + 1, 0.15), `tour ${i}, étage ${q} : sorti par la vitre (${k})`); }
    const m = marcheur(monde, ...local(S.noyau, S.rot, -0.92, NOYAU.p + 0.8), S.etage(0)); m.vers(...local(S.noyau, S.rot, -0.92, 0.9)); const c = local(S.noyau, S.rot, -0.92, NOYAU.p); assert.ok(Math.hypot(m.ou[0] - c[0], m.ou[1] - c[1]) > 0.3, `tour ${i} : entré dans la gaine`);
  }
});
test('les meubles : dans la pièce, jamais l’un dans l’autre ni devant l’ascenseur, toujours les mêmes', () => {
  const objets = new Set();
  for (const [i, b] of tours.entries()) for (const genre of ['bureaux', 'logement', 'hotel', 'savoir', 'technique', 'assemblee', 'soin', 'maison', 'commerce', 'cafe', 'ecole', 'sport', 'mediatheque', 'atelier']) {
    const { S } = monter(b), I = interieur(S, genre); assert.deepEqual(I.decor, interieur(S, genre).decor); assert.equal(I.decor.length, S.n);
    for (const [k, l] of I.decor.entries()) { assert.ok(l.length >= 4, `tour ${i}, ${genre}, étage ${k} : presque vide`); for (const d of l) { objets.add(d.objet); assert.ok(dansCoupe(b, d.x, d.z, S.etage(k) + 0.1, 0.1), `${d.objet} dehors`); if (d.y > S.etage(k) + 0.5 || !PLACES[d.objet]) continue; const c = Math.cos(S.rot), s = Math.sin(S.rot), dx = d.x - S.noyau.x, dz = d.z - S.noyau.z, u = c * dx - s * dz, w = s * dx + c * dz; assert.ok(Math.abs(u) > NOYAU.l || w < -NOYAU.p || w > NOYAU.p + 1, `${d.objet} dans le noyau`); } }
  }
  assert.ok(objets.size > 28, `${objets.size} sortes de meubles`);
});
test('les villes (D111) : presque tous les étages sont habitables, et les genres sont variés', () => {
  let tous = 0, acces = 0; const genres = new Map();
  for (const b of BATIMENTS_CITES) { const o = { x: b.x / 10, z: b.z / 10, y: CITES[b.cite].niveau / 100, w: b.l / 10, d: b.p / 10, h: b.h / 10, forme: b.h > 450 ? FORMES[b.forme] : [0, 0, 0, 0] }, S = structure(o, entreeDe(o, [o.x + 50, o.z])[0], 0), g = genreEnVille(b); tous += S.total; acces += S.n; assert.ok(S.n >= 2, `${b.x}, ${b.z}`); assert.equal(g, genreEnVille(b)); genres.set(g, (genres.get(g) ?? 0) + 1); }
  assert.ok(tous - acces <= 5, `${tous - acces} étages fermés sur ${tous}`); assert.ok(genres.size >= 10, [...genres.keys()].join()); for (const [g, n] of genres) if (g !== 'maison') assert.ok(n < BATIMENTS_CITES.length * 0.12, `${g} : ${n}`);
});
test('une coupe suit la forme du bâtiment', () => { const b = { x: 0, z: 0, w: 10, d: 20, h: 40, forme: [0, 0.5, 1, 0] }, q = coupeDe(b, 40); assert.equal(q.hw, 2.5); assert.equal(q.hd, 5); assert.equal(q.rot, 1); });
