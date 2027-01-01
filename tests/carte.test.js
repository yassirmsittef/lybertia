// La carte (src/monde/carte.js) : l'eau, le Centre, le territoire ouvert, les segments, et le déterminisme.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  FLEUVE_A_CM, FLEUVE_B_CM, ILE_CM, MARGE_DM, TERRAINS_CENTRE, VERSION_CARTE, caseDe, centreCase, creerCarte, dansLEau,
  dansTerritoire, distanceEauCm, fleuveACm, fleuveBCm, genreParcelle, isqrt, longueur, masqueQuartier, messageRefus, obstacleSegment,
  pointsDuSegment, praticable, raisonImpraticable, rectangleTerrain, relier, segmentPraticable,
} from '../src/monde/carte.js';

const sudDuFleuve = [{ qx: 0, qz: 1 }, { qx: -1, qz: 1 }];

test('les tables du fleuve sont écrites, entières, et conformes à outils/terrains.mjs', () => {
  for (const T of [FLEUVE_A_CM[VERSION_CARTE], FLEUVE_B_CM[VERSION_CARTE]]) {
    assert.equal(T.length, 1201);
    assert.ok(T.every(Number.isSafeInteger));
    assert.ok(Object.isFrozen(T));
  }
  assert.ok(Object.values(ILE_CM[VERSION_CARTE]).every(Number.isSafeInteger));
  // Le cours principal oscille autour de 262 m, le bras autour de −330 m (la formule du Monde).
  assert.ok(Math.abs(fleuveACm(0) - 27742) <= 1);        // 262 + 16 × sin(1,3) ≈ 277,42 m
  assert.ok(Math.abs(fleuveBCm(0) + 31466) <= 1);   // −330 + 32 × sin(0,5) ≈ −314,66 m
  const sortie = execFileSync(process.execPath, [fileURLToPath(new URL('../outils/terrains.mjs', import.meta.url))], { encoding: 'utf8', env: { ...process.env, PAYS_LANGUE: 'fr' } });
  assert.match(sortie, /conformes|diffèrent de 1/);
});

test('l\'eau n\'est jamais praticable, même dans un quartier ouvert', () => {
  const c = creerCarte({ quartiers: sudDuFleuve });
  const za = Math.round(fleuveACm(0) / 10);   // le milieu du cours, en dm
  assert.equal(dansLEau(0, za), true);
  assert.equal(praticable(c, 0, za), false);
  assert.equal(raisonImpraticable(c, 0, za).genre, 'eau');
  assert.equal(messageRefus(raisonImpraticable(c, 0, za)), 'On ne marche pas sur l\'eau.');
  // La marge de 1,5 m : à 1 m du bord, ce n'est pas praticable ; à 3 m, si (la parcelle est un quai, pas de l'eau).
  const bordSud = Math.ceil((fleuveACm(0) + 3600) / 10);
  assert.equal(raisonImpraticable(c, 0, bordSud + 10)?.genre, 'eau');
  // Le bras, au nord-ouest.
  assert.ok(distanceEauCm(fleuveBCm(-20000), -20000) < 0);
  assert.ok(distanceEauCm(fleuveBCm(-20000) + 3000, -20000) > 0);
  // L'île est de la terre, au milieu du cours.
  assert.ok(distanceEauCm(ILE_CM[1].x, ILE_CM[1].z) > 0);
  assert.ok(distanceEauCm(ILE_CM[1].x, ILE_CM[1].z - 2000) < 0);
});

test('le centre de la place (le pied de la flèche) n\'est pas praticable ; la place autour l\'est', () => {
  const c = creerCarte();
  assert.equal(praticable(c, 0, 0), false);
  assert.equal(raisonImpraticable(c, 0, 0).genre, 'reserve');
  assert.match(messageRefus(raisonImpraticable(c, 0, 0)), /flèche du Relais/);
  assert.equal(praticable(c, 0, 50 + MARGE_DM + 1), true);
  assert.equal(praticable(c, 140, 0), true);   // un citoyen sur le premier anneau de la place (14 m)
  assert.equal(segmentPraticable(c, [-200, 0], [200, 0]), false);   // on contourne la flèche
});

test('un bâtiment du Centre bloque, et le refus nomme son occupant', () => {
  const t = TERRAINS_CENTRE[1][0], r = rectangleTerrain(t);
  const c = creerCarte({ occupants: { [t.terrain]: 'Médiation' } });
  assert.equal(praticable(c, t.x, t.z), false);
  const o = obstacleSegment(c, [t.x, r.z0 - 100], [t.x, r.z1 + 100]);
  assert.equal(messageRefus(o), 'Ce chemin traverse la tour « Médiation » : passez à côté.');
  // Sans occupant, le terrain reste un obstacle (les emplacements sont fixes).
  assert.match(messageRefus(raisonImpraticable(creerCarte(), t.x, t.z)), /emplacement du Centre réservé à une tour/);
  // Un bâtiment de quartier aussi.
  const q = creerCarte({ quartiers: [{ qx: 1, qz: 0 }], batiments: [{ x0: 2000, z0: 500, x1: 2100, z1: 600, genre: 'batiment', nom: 'Logis' }] });
  assert.equal(praticable(q, 2050, 550), false);
  assert.equal(praticable(q, 2050, 500 - MARGE_DM - 1), true);
});

test('le territoire : le disque de 178 m de rayon, puis les quartiers ouverts et la bande qui les relie au Centre', () => {
  const seul = creerCarte(), avec = creerCarte({ quartiers: [{ qx: 1, qz: 0 }] });
  assert.equal(dansTerritoire(seul, 1770, 0), true);
  assert.equal(dansTerritoire(seul, 1790, 0), false);
  assert.equal(raisonImpraticable(seul, 2500, 1000).genre, 'hors');
  assert.match(messageRefus(raisonImpraticable(seul, 2500, 1000)), /territoire ouvert/);
  assert.equal(praticable(avec, 2500, 1000), true);
  assert.equal(praticable(avec, 1850, 100), true);    // la bande de raccord, en face du quartier (1, 0)
  assert.equal(praticable(avec, 1850, -100), false);  // en face du quartier (1, −1), fermé
  assert.equal(praticable(avec, -1850, 100), false);
  // Une parcelle « e » n'est pas praticable, même sur sa part de terre.
  const m = masqueQuartier(0, 1);
  assert.equal(m[16], 'e');
  const rive = creerCarte({ quartiers: [{ qx: 0, qz: 1, masque: m }] });
  assert.equal(dansTerritoire(rive, 10, 1920 + 2 * 240 + 10), false);
});

test('les segments : points entiers tous les 0,5 m, extrémités comprises', () => {
  const p = pointsDuSegment([0, 0], [17, -9]);
  assert.equal(p.length, Math.max(1, Math.ceil(longueur([0, 0], [17, -9]) / 5)) + 1);
  assert.deepEqual(p[0], [0, 0]);
  assert.deepEqual(p.at(-1), [17, -9]);
  assert.ok(p.flat().every(Number.isSafeInteger));
  assert.deepEqual(pointsDuSegment([3, 4], [3, 4]), [[3, 4], [3, 4]]);
  // Un segment qui traverse le fleuve est refusé, avec le point fautif : c'est l'eau qu'on nomme, même si la rive
  // (la part de terre d'une parcelle e) vient avant.
  const c = creerCarte({ quartiers: [{ qx: 0, qz: 1 }, { qx: 0, qz: 2 }] });
  const o = obstacleSegment(c, [100, 2000], [100, 4000]);
  assert.equal(o.genre, 'eau');
  assert.equal(obstacleSegment(c, [100, 2000], [100, 2420]).genre, 'rive');
  assert.ok(Number.isSafeInteger(o.point[0]) && Number.isSafeInteger(o.point[1]));
  assert.equal(segmentPraticable(c, [100, 2000], [100.5, 2100]), false);   // pas de virgule
});

test('la racine entière et les cases', () => {
  for (const n of [0, 1, 2, 3, 4, 15, 16, 17, 99_999_999, 100_000_000, 2 ** 52, 2 ** 53 - 1]) {
    const r = isqrt(n);
    assert.ok(r * r <= n && (r + 1) * (r + 1) > n, `isqrt(${n})`);
  }
  assert.throws(() => isqrt(-1));
  assert.throws(() => isqrt(1.5));
  assert.deepEqual(caseDe(0, 0), [0, 0]);
  assert.deepEqual(caseDe(9, -10), [0, 0]);
  assert.deepEqual(caseDe(10, -11), [1, -1]);
  assert.deepEqual(centreCase(3, -2), [60, -40]);
});

test('les masques des parcelles : e dans l\'eau, q au bord, t ailleurs', () => {
  assert.equal(genreParcelle(0, 10), 'e');            // le cours principal, au sud de la place
  assert.equal(genreParcelle(0, 40), 't');            // loin au sud
  assert.ok(/^[tqe]{64}$/.test(masqueQuartier(3, 3)));
  assert.equal(masqueQuartier(0, 1), masqueQuartier(0, 1, 1));
});

test('creerCarte refuse ce qui est mal formé', () => {
  assert.throws(() => creerCarte({ quartiers: [{ qx: 0, qz: 0 }] }), /Centre/);
  assert.throws(() => creerCarte({ quartiers: [{ qx: 25, qz: 0 }] }), /bornes/);
  assert.throws(() => creerCarte({ quartiers: [{ qx: 1, qz: 0 }, { qx: 1, qz: 0 }] }), /deux fois/);
  assert.throws(() => creerCarte({ quartiers: [{ qx: 1, qz: 0, masque: 'ttt' }] }), /Masque/);
  assert.throws(() => creerCarte({ batiments: [{ x0: 5, z0: 0, x1: 5, z1: 10 }] }), /rectangle/);
  assert.throws(() => creerCarte({ version: 99 }), /Version de carte inconnue/);
});

test('déterminisme : l\'ordre des quartiers ne change ni la clé ni le praticable', () => {
  const qs = [{ qx: 1, qz: 0 }, { qx: 0, qz: 1 }, { qx: -2, qz: -1 }];
  const a = creerCarte({ quartiers: qs }), b = creerCarte({ quartiers: [...qs].reverse() });
  assert.equal(a.cle, b.cle);
  assert.notEqual(a.cle, creerCarte().cle);
  for (let x = -4000; x <= 4000; x += 130) for (let z = -2000; z <= 4000; z += 170) assert.equal(praticable(a, x, z), praticable(b, x, z));
  const za = relier(a), zb = relier(b);
  assert.deepEqual(za.tailles, zb.tailles);
});
