// Le terrain (src/monde/terrain.js) : quartiers, parcelles, enveloppes, emplacements du Centre et règles de position.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARGE_DM, RAYON_CENTRE_DM, caseDe, creerCarte, distanceEauCm, praticable, relier } from '../src/monde/carte.js';
import {
  BOITE_CENTRE, NOMBRE_TERRAINS, QUARTIERS_COURONNE, TERRAINS_CENTRE, compterGenres, contreFrontiere, dUnSeulTenant,
  enveloppeParcelle, estCentre, idParcelle, lireIdParcelle, masqueQuartier, parcellesDuQuartier, peutFermer,
  plafondQuartiers, premierTerrainLibre, quartierDeParcelle, quartierValide, rectangleTerrain, terrainNumero,
  verifierEmprise, verifierOuverture,
} from '../src/monde/terrain.js';

const T = TERRAINS_CENTRE[1];
const seCoupent = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

test('masques figés de (0, 1) et (−2, −1)', () => {
  // Le cours principal traverse (0, 1) d'est en ouest ; le bras traverse (−2, −1) du nord au sud.
  assert.equal(masqueQuartier(0, 1), 'ttttttttqttttttteeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeetttttttttttttttt');
  assert.equal(masqueQuartier(-2, -1), 'eeettttteeettttteeettttteeeqtttteeeettttqeeettttteeettttteeeqttt');
});

test('555 parcelles constructibles dans la première couronne de quartiers', () => {
  assert.equal(QUARTIERS_COURONNE.length, 12);
  const total = { t: 0, q: 0, e: 0 };
  for (const [qx, qz] of QUARTIERS_COURONNE) { const g = compterGenres(masqueQuartier(qx, qz)); total.t += g.t; total.q += g.q; total.e += g.e; }
  assert.deepEqual(total, { t: 555, q: 16, e: 197 });
});

test('les parcelles t et q ne touchent pas l\'eau, et aucune parcelle ne chevauche le Centre', () => {
  for (const [qx, qz] of QUARTIERS_COURONNE) {
    for (const p of parcellesDuQuartier(qx, qz)) {
      assert.ok(!seCoupent(p.boite, BOITE_CENTRE), `parcelle ${p.id} dans le Centre`);
      assert.deepEqual(quartierDeParcelle(p.gx, p.gz), [qx, qz]);
      if (p.genre === 'e') continue;
      for (let x = p.boite.x0; x <= p.boite.x1; x += 10) {
        for (let z = p.boite.z0; z <= p.boite.z1; z += 10) {
          const d = distanceEauCm(x * 10, z * 10);
          assert.ok(d >= 0, `parcelle ${p.id} (${p.genre}) touche l'eau en (${x}, ${z})`);
        }
      }
    }
  }
  for (const [qx, qz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
    assert.equal(estCentre(qx, qz), true);
    assert.equal(quartierValide(qx, qz), false);
    assert.throws(() => parcellesDuQuartier(qx, qz), /Centre/);
  }
  assert.equal(quartierValide(24, -24), true);
  assert.equal(quartierValide(25, 0), false);
});

test('l\'enveloppe : la parcelle moins sa rue (3 m) ou son avenue (6 m)', () => {
  assert.deepEqual(enveloppeParcelle(8, 8), { x0: 1920 + 60, z0: 1920 + 60, x1: 1920 + 240 - 30, z1: 1920 + 240 - 30 });
  assert.deepEqual(enveloppeParcelle(9, 9), { x0: 2160 + 30, z0: 2160 + 30, x1: 2400 - 30, z1: 2400 - 30 });
  assert.deepEqual(enveloppeParcelle(11, 11), { x0: 2640 + 30, z0: 2640 + 30, x1: 2880 - 60, z1: 2880 - 60 });   // 288 m = 3 × 96 m
  // Une enveloppe laisse toujours la rue praticable autour du bâtiment.
  const c = creerCarte({ quartiers: [{ qx: 1, qz: 0 }], batiments: [enveloppeParcelle(9, 1)] });
  const b = enveloppeParcelle(9, 1);
  assert.equal(praticable(c, b.x0 - MARGE_DM, b.z0 + 50), true);
  assert.equal(praticable(c, b.x0 + 10, b.z0 + 50), false);
});

test('bâtir : dans l\'enveloppe, 40 % d\'emprise, 6 m de haut', () => {
  const e = enveloppeParcelle(9, 9);
  assert.deepEqual(verifierEmprise(9, 9, { ...e, h: 60 }), { ok: true, raisons: [] });
  assert.match(verifierEmprise(9, 9, { ...e, x0: e.x0 - 1, h: 60 }).raisons[0], /enveloppe/);
  assert.match(verifierEmprise(9, 9, { x0: e.x0, z0: e.z0, x1: e.x0 + 100, z1: e.z0 + 100, h: 60 }).raisons[0], /40 %/);
  assert.match(verifierEmprise(9, 9, { ...e, h: 59 }).raisons[0], /6 m/);
  assert.match(verifierEmprise(0, 10, { ...enveloppeParcelle(0, 10), h: 80 }).raisons[0], /eau/);
});

test('ouvrir et fermer un quartier : bornes, frontière, plafond, un seul tenant', () => {
  const ok = verifierOuverture(0, 1);
  assert.equal(ok.ok, true);
  assert.equal(ok.masque, masqueQuartier(0, 1));
  assert.equal(ok.genres.t, 31);
  assert.match(verifierOuverture(0, 0).raisons[0], /Centre/);
  assert.match(verifierOuverture(25, 0).raisons[0], /bornes/);
  assert.match(verifierOuverture(5, 5).raisons[0], /frontière/);
  assert.match(verifierOuverture(1, 0, { ouverts: [[1, 0]] }).raisons[0], /déjà ouvert/);
  assert.equal(verifierOuverture(2, 0, { ouverts: [{ qx: 1, qz: 0 }] }).ok, true);
  assert.equal(contreFrontiere(1, 1), false);   // un coin ne suffit pas
  assert.equal(contreFrontiere(1, 1, [[1, 0]]), true);
  assert.equal(dUnSeulTenant([[1, 0], [2, 0]]), true);
  assert.equal(dUnSeulTenant([[2, 0]]), false);
  assert.match(peutFermer(1, 0, [[1, 0], [2, 0]]).raison, /en deux/);
  assert.equal(peutFermer(2, 0, [[1, 0], [2, 0]]).ok, true);
  assert.equal(peutFermer(3, 0, [[1, 0]]).ok, false);
  assert.equal(plafondQuartiers(0), 2);
  assert.equal(plafondQuartiers(17), 4);
  assert.equal(plafondQuartiers(1_000_000), 256);
});

test('les identifiants de parcelle « gx:gz », une seule écriture', () => {
  assert.equal(idParcelle(12, -3), '12:-3');
  assert.deepEqual(lireIdParcelle('12:-3'), [12, -3]);
  assert.deepEqual(lireIdParcelle('0:0'), [0, 0]);
  for (const faux of ['01:2', '-0:1', ' 1:2', '1:2 ', '1;2', '1:', '999:0', 12]) assert.throws(() => lireIdParcelle(faux), /Parcelle/);
});

test('les emplacements du Centre : 63 terrains fixes, sans chevauchement, loin de l\'eau, dans le disque', () => {
  assert.equal(T.length, 63);
  for (const [genre, n] of Object.entries(NOMBRE_TERRAINS)) assert.equal(T.filter((t) => t.genre === genre).length, n);
  assert.deepEqual(T.map((t) => t.terrain), Array.from({ length: 63 }, (_, k) => k + 1));
  const rects = T.map(rectangleTerrain);
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    assert.ok([r.x0, r.z0, r.x1, r.z1].every(Number.isSafeInteger));
    for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) assert.ok(x * x + z * z <= RAYON_CENTRE_DM ** 2, `terrain ${i + 1} hors du disque`);
    for (let j = i + 1; j < rects.length; j += 1) assert.ok(!seCoupent(r, rects[j]), `terrains ${i + 1} et ${j + 1} se chevauchent`);
    for (let x = r.x0 - MARGE_DM; x <= r.x1 + MARGE_DM; x += 10) for (let z = r.z0 - MARGE_DM; z <= r.z1 + MARGE_DM; z += 10) assert.ok(distanceEauCm(x * 10, z * 10) >= MARGE_DM * 10, `terrain ${i + 1} touche l'eau`);
  }
});

test('le Centre : toutes ses cases de 2 m sont reliées, et toutes les portes sont atteignables', () => {
  const c = creerCarte(), z = relier(c);
  assert.equal(z.nombre, 1);
  assert.ok(z.cases > 17000);
  for (const t of T) {
    assert.ok(praticable(c, t.porte_x, t.porte_z), `porte du terrain ${t.terrain}`);
    assert.ok([0, 90, 180, 270].includes(t.orientation));
    const [i, j] = caseDe(t.porte_x, t.porte_z);
    assert.equal(z.zoneDe(i, j), 0, `porte du terrain ${t.terrain} isolée`);
  }
});

test('l\'attribution : le premier terrain libre de son genre, sinon l\'attente', () => {
  assert.equal(premierTerrainLibre('tour').terrain, 1);
  assert.equal(premierTerrainLibre('salle', [21, 22]).terrain, 23);
  assert.equal(premierTerrainLibre('chantier', new Set([57, 58, 59, 60, 61, 62, 63])), null);
  assert.equal(terrainNumero(39).genre, 'entreprise');
  assert.throws(() => premierTerrainLibre('chateau'), /Genre de terrain inconnu/);
});
