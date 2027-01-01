// Le décor du Monde (D69) : toujours le même, bien posé, et le fichier des objets lisible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { CHAUSSEE, TRAME, entreeDe, jardin, jardinsDeLaPlace, meublesDeSalle, rues, toiture } from '../src/monde/decor.js';
import { mursDeSalle } from '../src/monde/solides.js';
import { BATIMENTS_CITES, CITES, COEUR_DM, JARDINS_CITES } from '../src/monde/relief.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
// Trois fichiers (D70) : l'essentiel, les autres véhicules, ce qu'on ne voit que dedans. Un objet peut se servir d'une pièce d'un autre fichier.
const FICHIERS = ['objets', 'vehicules', 'interieurs'].map((nom) => { const o = readFileSync(join(RACINE, `src/monde/matieres/${nom}.bin`)), n = o.readUInt32LE(10); return { nom, o, entete: JSON.parse(o.subarray(14, 14 + n).toString('utf8')), corps: o.subarray(14 + n) }; });
const entete = { mailles: Object.assign({}, ...FICHIERS.map((f) => f.entete.mailles)), fiches: Object.assign({}, ...FICHIERS.map((f) => f.entete.fiches)) }, existe = (x) => Boolean(entete.mailles[x] ?? entete.fiches[x] ?? (x === 'taxi' && entete.mailles.lumineux));
const VEHICULES = new Set(['voiture', 'citadine', 'suv', 'berline', 'sportive', 'fourgon', 'pickup', 'taxi', 'bus', 'moto', 'scooter']);

test('le fichier des objets : chaque maille est entière, en trois finesses, et chaque objet posé existe', () => {
  for (const { nom: fichier, o, entete: e, corps } of FICHIERS) {
    assert.equal(o.subarray(0, 10).toString(), 'PAYSOBJET1'); assert.ok(o.length < 5_000_000, `${fichier} : ${o.length} octets`);
    for (const [nom, niveaux] of Object.entries(e.mailles)) {
      assert.equal(niveaux.length, 3, nom); assert.ok(niveaux[0].i[1] + niveaux[0].i[2] >= niveaux[2].i[1] + niveaux[2].i[2], nom);
      for (const m of niveaux) { const pas = m.s[1] > 65_535 ? 4 : 2, nb = m.i[1] + m.i[2]; assert.ok(m.i[0] + nb * pas <= corps.length); assert.equal(m.i[0] % 4, 0); for (let k = 0; k < nb; k += 1) { const i = pas === 4 ? corps.readUInt32LE(m.i[0] + k * 4) : corps.readUInt16LE(m.i[0] + k * 2); if (i >= m.s[1]) assert.fail(`${nom} : indice ${i}`); } }
    }
  }
  for (const [nom, f] of Object.entries(entete.fiches)) for (const p of [...f.pieces.map(([x]) => x), ...(f.roues.length ? [f.roue] : []), ...(f.helice ? [f.helice[0]] : []), ...(f.pedalier ? [f.pedalier[0]] : [])]) assert.ok(entete.mailles[p], `${nom} : ${p}`);
});
test('les rues : les voitures sur la chaussée, les arbres et les lampadaires sur le trottoir, rien dans un immeuble', () => {
  CITES.forEach((c, k) => {
    const v = { x: c.x / 10, z: c.z / 10, y: c.niveau / 100 }, taille = { rayon: c.rayon / 10, coeur: COEUR_DM / 10 }, r = rues(v, taille); assert.deepEqual(r, rues(v, taille)); assert.ok(r.decor.length > 100 && r.arbres.length > 100);
    const axe = (x, z) => Math.min(...[x - v.x, z - v.z].map((d) => Math.abs((((d % TRAME) + TRAME) % TRAME) - TRAME / 2))), murs = BATIMENTS_CITES.filter((b) => b.cite === k);
    for (const d of r.decor) { assert.ok(existe(d.objet), d.objet); if (axe(d.x, d.z) < CHAUSSEE) assert.ok(VEHICULES.has(d.objet), `${d.objet} sur la chaussée`); else assert.ok(!VEHICULES.has(d.objet) || ['moto', 'scooter'].includes(d.objet), `${d.objet} sur le trottoir`); }
    for (const [x, , z] of r.arbres) assert.ok(axe(x, z) > CHAUSSEE);
    for (const [x, z] of [...r.decor.map((d) => [d.x, d.z]), ...r.arbres.map((a) => [a[0], a[2]])]) assert.ok(!murs.some((b) => Math.abs(x - b.x / 10) < b.l / 20 - 0.05 && Math.abs(z - b.z / 10) < b.p / 20 - 0.05), `${x}, ${z}`);
  });
});
test('les jardins (D111) : jamais dans un immeuble ni sur la chaussée ; sur la grande place, jamais là où l’on a bâti', () => {
  for (const j of JARDINS_CITES) {
    const c = CITES[j.cite], o = { x: j.x / 10, z: j.z / 10, y: c.niveau / 100, graine: j.graine, cour: j.cour }, r = jardin(o), murs = BATIMENTS_CITES.filter((b) => b.cite === j.cite && Math.abs(b.x - j.x) < 400 && Math.abs(b.z - j.z) < 400); assert.deepEqual(r, jardin(o)); assert.ok(r.decor.length >= 3);
    const axe = (x, z) => Math.min(...[x - c.x / 10, z - c.z / 10].map((d) => Math.abs((((d % TRAME) + TRAME) % TRAME) - TRAME / 2)));
    for (const [x, z] of [...r.decor.map((d) => { assert.ok(existe(d.objet), d.objet); return [d.x, d.z]; }), ...r.arbres.map((a) => [a[0], a[2]])]) { assert.ok(axe(x, z) > CHAUSSEE, `${c.nom} : ${x}, ${z}`); assert.ok(!murs.some((b) => Math.abs(x - b.x / 10) < b.l / 20 && Math.abs(z - b.z / 10) < b.p / 20), `${c.nom} : ${x}, ${z}`); }
  }
  const tout = jardinsDeLaPlace(() => true), a = [Math.cos(Math.PI / 12) * 115, Math.sin(Math.PI / 12) * 115], sans = jardinsDeLaPlace((x, z, r) => Math.hypot(x - a[0], z - a[1]) > r + 10); assert.deepEqual(tout, jardinsDeLaPlace(() => true)); assert.ok(sans.decor.length < tout.decor.length); assert.equal(jardinsDeLaPlace(() => false).decor.length, 0);
  for (const d of tout.decor) { assert.ok(existe(d.objet), d.objet); const r = Math.hypot(d.x, d.z), t = ((Math.atan2(d.z, d.x) / (Math.PI / 6)) % 1 + 1) % 1; assert.ok((r > 98 && r < 131) || (r > 137 && r < 170), `${d.objet} sur une allée ronde : ${r}`); assert.ok(Math.min(t, 1 - t) * (Math.PI / 6) * r > 4.5, `${d.objet} sur une allée droite`); }
  assert.ok(sans.decor.every((d) => Math.hypot(d.x - a[0], d.z - a[1]) > 10));
});
test('une salle : des meubles dedans, jamais devant la porte ; un toit et une entrée bien à leur place', () => {
  for (const genre of ['place', 'bibliotheque', 'laboratoire', 'marche', 'agora', 'atelier']) for (let k = 0; k < 12; k += 1) {
    const a = k * 0.55, x = Math.cos(a) * 110, z = Math.sin(a) * 110, s = { x, z, a, ...mursDeSalle({ x, z, a, porte: [x * 0.86, z * 0.86] }) }, m = meublesDeSalle(s, genre); assert.ok(m.length > 20, genre);
    for (const d of m) { assert.ok(existe(d.objet), d.objet); const c = Math.cos(a), n2 = Math.sin(a), u = Math.abs(c * (d.x - x) + n2 * (d.z - z)), w = Math.abs(-n2 * (d.x - x) + c * (d.z - z)); assert.ok(Math.max(u, w) < 12, `${genre} ${d.objet}`); if (d.y < 4) assert.ok(Math.hypot(d.x - s.seuil[0], d.z - s.seuil[1]) > 4.5, `${genre} : ${d.objet} devant la porte`); }
  }
  for (const forme of [[0, 0, 0, 0], [1, 0.3, 0, 0], [0, 0.18, 0.9, 0]]) { const b = { x: 50, z: -20, y: 3, w: 14, d: 18, h: 40, graine: 2, forme }, t = toiture(b); assert.ok(t.length > 10); for (const d of t) { assert.equal(d.y, 43); assert.ok(Math.hypot(d.x - 50, d.z + 20) < 12); } const e = entreeDe(b, [50, 40])[0]; assert.ok(e.z > -20 && Math.hypot(e.x - 50, e.z + 20) < 9.2, JSON.stringify(e)); }
});
