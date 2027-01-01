// D71 : ce qu'on fait avec les objets : chaque objet utile existe, chaque siège porte, et l'on vise ce qu'on a devant soi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COUCHES, SIEGES, actionDe, placeDe, placeParDefaut, placesDe, tous, viser } from '../src/monde/usages.js';
import { PLACES } from '../src/monde/places.js';
import { entreeDe } from '../src/monde/decor.js';
import { interieur, structure } from '../src/monde/interieurs.js';
import { BATIMENTS_CITES, CITES } from '../src/monde/relief.js';

const entetes = ['objets', 'vehicules', 'interieurs'].map((n) => { const o = readFileSync(new URL(`../src/monde/matieres/${n}.bin`, import.meta.url)); return JSON.parse(o.subarray(14, 14 + o.readUInt32LE(10)).toString('utf8')); });
const existe = (x) => entetes.some((e) => e.mailles[x] || e.fiches[x]) || x === 'taxi';
test('chaque objet dont on se sert existe ; chaque siège est sur son meuble', () => {
  for (const o of tous()) { assert.ok(existe(o), o); assert.ok(actionDe(o), o); }
  for (const [o, l] of Object.entries({ ...SIEGES, ...COUCHES })) for (const [x, y, z] of l) { const p = PLACES[o]; assert.ok(Math.abs(x) <= p[0] / 2 + 0.05 && Math.abs(z) <= p[1] / 2 + 0.05, `${o} : ${x}, ${z}`); assert.ok(y > 0.3 && y < 0.9, o); }
});
test('une place suit son meuble : tournée, agrandie, à la bonne hauteur', () => {
  const o = { objet: 'canape', x: 10, y: 3, z: 20, rot: Math.PI / 2, ech: 2 }, p = placeDe(o, 2); assert.ok(Math.abs(p.z - (20 - 1.32)) < 1e-6 && Math.abs(p.x - 10.08) < 1e-6, JSON.stringify(p)); assert.ok(p.y > 3.8 && p.pose === 'assis'); assert.equal(placesDe({ ...o, objet: 'tapis' }).length, 0); assert.equal(placeDe(o, 9), null);
});
test('on vise ce qui est devant soi, à portée, à son étage ; pas une place prise', () => {
  const chaise = { objet: 'chaise', x: 0, y: 0, z: -1, rot: 0, ech: 1 }, moi = { x: 0, z: 0, y: 0, regard: 0 };
  assert.equal(viser([chaise], moi).action, 'asseoir'); assert.equal(viser([chaise], { ...moi, regard: Math.PI }), null); assert.equal(viser([{ ...chaise, z: -3 }], moi), null); assert.equal(viser([{ ...chaise, y: 3.6 }], moi), null); assert.equal(viser([chaise], moi, () => true), null); assert.equal(viser([{ ...chaise, absent: true }], moi), null);
  assert.equal(viser([{ objet: 'banc', x: 0, y: 0, z: -1, rot: 0, ech: 1 }], { ...moi, x: 0.5 }).place.x, 0.58);
});
test('à chaque étage habité, de quoi s’asseoir ou se tenir, toujours au même endroit pour la même personne', () => {
  const b0 = BATIMENTS_CITES[7], b = { x: b0.x / 10, z: b0.z / 10, y: CITES[b0.cite].niveau / 100, w: b0.l / 10, d: b0.p / 10, h: b0.h / 10, forme: [0, 0, 0, 0] }, S = structure(b, entreeDe(b, [b.x + 40, b.z])[0], 0);
  for (const genre of ['logement', 'bureaux', 'hotel', 'savoir']) { const I = interieur(S, genre); assert.equal(I.interrupteurs.length, I.etages.length); for (const l of I.decor) { const p = placeParDefaut(l, 12345, 'assis', () => null); if (p) assert.deepEqual(p, placeParDefaut(l, 12345, 'assis', () => null)); } assert.ok(I.decor.some((l) => placeParDefaut(l, 3, 'assis', () => null))); }
  // Jusque dans les petites tours du Centre (8 m) : à chaque étage, un vrai siège. Sans siège, on reste debout.
  for (const forme of [[0, 0.2, 0, 0], [1, 0.2, 0, 0]]) for (const h of [28, 46]) { const t = { x: 12.3, z: 62.8, y: 0, w: 8, d: 8, h, forme }, T = structure(t, entreeDe(t, [12.3, 40])[0], 0.25); for (const genre of ['bureaux', 'logement', 'hotel', 'savoir', 'technique', 'assemblee', 'soin']) interieur(T, genre).decor.forEach((l, k) => assert.ok(l.some((o) => SIEGES[o.objet]), `${genre}, étage ${k}, tour de ${h} m (${forme[0] ? 'ronde' : 'carrée'}) : aucun siège`)); }
  assert.equal(placeParDefaut([], 5, 'assis', () => ({ x: 0, z: 0, y: 0, angle: 0 })).pose, 'debout');
  assert.deepEqual(placeParDefaut([], 5, 'debout', (n) => (n > 50 ? { x: n, z: 0, y: 0, angle: 0 } : null)).pose, 'debout');
});
