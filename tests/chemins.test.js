// Les chemins (src/monde/chemins.js) : l'A* déterministe, ses limites, la validation et le temps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerCarte, fleuveACm, longueur, praticable, relier, segmentPraticable, obstacleSegment, TERRAINS_CENTRE } from '../src/monde/carte.js';
import {
  CASES_MAX, LONGUEUR_MAX_DM, POINTS_MAX, VITESSES_DM_S, chercherChemin, cleChemin, dureeTrajet, positionA, tirerFicelle, validerChemin,
} from '../src/monde/chemins.js';

// Des tirages reproductibles (le test seulement : le module n'a aucun hasard).
const tirage = (n) => () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return n / 4294967296; };
// Le sud du fleuve, de qx = −3 à 3, sur deux rangées de quartiers, et les deux quartiers est et ouest du Centre.
const QUARTIERS = [];
for (let qx = -3; qx <= 3; qx += 1) for (const qz of [1, 2]) QUARTIERS.push({ qx, qz });
QUARTIERS.push({ qx: 1, qz: 0 }, { qx: -2, qz: 0 });

function verifierResultat(c, depart, r) {
  assert.equal(r.ok, true, r.raison);
  assert.ok(r.chemin.length >= 1 && r.chemin.length <= POINTS_MAX);
  assert.ok(r.longueur <= LONGUEUR_MAX_DM);
  let a = r.depuis;
  for (const p of r.chemin) { assert.ok(segmentPraticable(c, a, p), `segment ${a} → ${p}`); a = p; }
  assert.deepEqual(validerChemin(c, r.depuis, r.chemin), { ok: true, longueur: r.longueur });
}

test('un chemin est trouvé autour d\'une boucle du fleuve, sans jamais toucher l\'eau', () => {
  const c = creerCarte({ quartiers: QUARTIERS });
  // Deux points de la rive sud (sur des parcelles t ou q), dont la ligne droite coupe une boucle du fleuve.
  const rive = (x, recul) => Math.ceil((fleuveACm(x * 10) + 3600) / 10) + recul;
  let paire = null;
  for (const ecart of [2000, 3000, 4000]) {
    for (const recul of [200, 300, 400]) {
      for (let x = -5600; x + ecart <= 7400 && !paire; x += 100) {
        const a = [x, rive(x, recul)], b = [x + ecart, rive(x + ecart, recul)];
        if (praticable(c, ...a) && praticable(c, ...b) && obstacleSegment(c, a, b)?.genre === 'eau') paire = [a, b];
      }
    }
  }
  assert.ok(paire, 'aucune boucle trouvée');
  const r = chercherChemin(c, paire[0], paire[1]);
  verifierResultat(c, paire[0], r);
  assert.ok(r.chemin.length >= 2, 'le chemin contourne : il a au moins un coude');
  assert.deepEqual(r.chemin.at(-1), paire[1]);
  assert.equal(r.suite, false);
});

test('pas de chemin vers l\'eau, ni d\'une rive à l\'autre sans pont', () => {
  const c = creerCarte({ quartiers: QUARTIERS });
  const milieu = Math.round(fleuveACm(0) / 10);
  const r = chercherChemin(c, [0, 300], [0, milieu]);
  assert.deepEqual(r, { ok: false, raison: 'On ne marche pas sur l\'eau.', genre: 'eau' });
  // La rive nord (le Centre) et la rive sud ne sont pas reliées : sans les zones, l'A* s'épuise ; avec, c'est immédiat.
  const sud = [0, 4500];
  assert.equal(chercherChemin(c, [0, 300], sud).genre, 'injoignable');
  relier(c);
  const t = performance.now();
  assert.equal(chercherChemin(c, [0, 300], sud).genre, 'injoignable');
  assert.ok(performance.now() - t < 200);   // refus immédiat (l'A* épuisé prend des centaines de ms)
  // Une cible dans une tour, hors du territoire.
  const tour = TERRAINS_CENTRE[1][4];
  assert.match(chercherChemin(c, [0, 300], [tour.x, tour.z]).raison, /visez sa porte/);
  assert.match(chercherChemin(creerCarte(), [0, 300], [3000, 0]).raison, /hors du territoire/);
});

test('déterminisme : mêmes entrées, même chemin, quelle que soit la carte ou l\'ordre des quartiers', () => {
  const a = creerCarte({ quartiers: QUARTIERS }), b = creerCarte({ quartiers: [...QUARTIERS].reverse() });
  relier(b);   // les zones ne changent que la vitesse d'un refus, jamais le chemin
  const r = tirage(20261205), points = [];
  while (points.length < 60) {
    const p = [Math.floor(r() * 3560) - 1780, Math.floor(r() * 3560) - 1780];
    if (praticable(a, ...p)) points.push(p);
  }
  for (let k = 0; k + 1 < points.length; k += 2) {
    const x = chercherChemin(a, points[k], points[k + 1]), y = chercherChemin(b, points[k], points[k + 1]);
    assert.deepEqual(x, y);
    assert.deepEqual(chercherChemin(a, points[k], points[k + 1]), x);   // et deux fois de suite (caches chauds)
    assert.equal(cleChemin(a, points[k], points[k + 1]), cleChemin(b, points[k], points[k + 1]));
  }
});

test('200 chemins tirés dans le Centre sont tous trouvés et tous acceptés par la validation', () => {
  const c = creerCarte(), r = tirage(7), points = [];
  assert.equal(relier(c).nombre, 1);
  while (points.length < 400) {
    const p = [Math.floor(r() * 3560) - 1780, Math.floor(r() * 3560) - 1780];
    if (praticable(c, ...p)) points.push(p);
  }
  for (let k = 0; k < points.length; k += 2) {
    if (points[k][0] === points[k + 1][0] && points[k][1] === points[k + 1][1]) continue;
    verifierResultat(c, points[k], chercherChemin(c, points[k], points[k + 1]));
  }
});

test('les limites : 600 m, 16 points, 60 000 cases', () => {
  const c = creerCarte({ quartiers: QUARTIERS });
  // Un trajet de plus d'un kilomètre au sud du fleuve : coupé à 600 m, avec suite: true.
  const depart = [-3 * 1920 + 100, 4800], loin = [3 * 1920 + 1800, 4800];
  const r = chercherChemin(c, depart, loin);
  verifierResultat(c, depart, r);
  assert.equal(r.suite, true);
  assert.ok(r.longueur <= LONGUEUR_MAX_DM && r.longueur > 5900);
  // On reprend où l'on s'est arrêté, jusqu'à l'arrivée.
  let ici = r.chemin.at(-1), etapes = 1, fin = r;
  while (fin.suite) { fin = chercherChemin(c, ici, loin); verifierResultat(c, ici, fin); ici = fin.chemin.at(-1); etapes += 1; }
  assert.deepEqual(ici, loin);
  assert.equal(etapes, 3);
  // Moins de points permis : le chemin est coupé plus tôt.
  const p = chercherChemin(creerCarte(), [1700, 0], [-1700, 0], { pointsMax: 3 });
  assert.equal(p.chemin.length, 3);
  assert.equal(p.suite, true);
  // Une option ne relève jamais une limite.
  assert.ok(chercherChemin(c, depart, loin, { longueurMax: 99999 }).longueur <= LONGUEUR_MAX_DM);
  // Trop de cases à explorer : refus, sans chemin.
  const t = chercherChemin(creerCarte(), [1700, 0], [-1700, 0], { casesMax: 50 });
  assert.equal(t.ok, false);
  assert.equal(t.genre, 'trop-loin');
  assert.equal(CASES_MAX, 60000);
  // La ficelle elle-même : jamais plus de points que permis.
  const brut = Array.from({ length: 40 }, (_, k) => [k * 20, (k % 2) * 20]);
  assert.ok(tirerFicelle(c, brut, { pointsMax: 16 }).chemin.length <= 16);
});

test('la validation d\'un chemin reçu : forme, segments nuls, longueur, eau, bâtiments', () => {
  const t = TERRAINS_CENTRE[1][0];
  const c = creerCarte({ quartiers: QUARTIERS, occupants: { [t.terrain]: 'Médiation' } });
  const dix7 = Array.from({ length: 17 }, (_, k) => [300 + k * 10, 300]);
  assert.match(validerChemin(c, [300, 290], dix7).raison, /de 1 à 16 points/);
  assert.match(validerChemin(c, [300, 300], []).raison, /de 1 à 16 points/);
  assert.equal(validerChemin(c, [300, 300], [[300, 300]]).genre, 'nul');
  assert.equal(validerChemin(c, [300, 300], [[400, 300], [400, 300]]).genre, 'nul');
  assert.equal(validerChemin(c, [-5600, 4800], [[700, 4800]]).genre, 'long');
  assert.match(validerChemin(c, [300, 300], [[300.5, 300]]).raison, /entiers/);
  assert.equal(validerChemin(c, [0, 1500], [[0, 4000]]).raison, 'On ne marche pas sur l\'eau.');
  const avant = [t.x, t.z + 300], apres = [t.x, t.z - 300];
  assert.equal(validerChemin(c, avant, [apres]).raison, 'Ce chemin traverse la tour « Médiation » : passez à côté.');
});

test('l\'accroche : une cible hors grille est atteinte exactement ; un départ bloqué est dégagé', () => {
  const c = creerCarte();
  const r = chercherChemin(c, [1013, 7], [-1013, -7]);
  verifierResultat(c, [1013, 7], r);
  assert.deepEqual(r.chemin.at(-1), [-1013, -7]);
  const t = TERRAINS_CENTRE[1][0];
  const d = chercherChemin(c, [t.x, t.z + 50], [0, 300]);
  assert.equal(d.ok, true);
  assert.equal(d.degage, true);
  assert.ok(praticable(c, ...d.depuis));
  assert.equal(chercherChemin(c, [0, 300], [0, 300]).raison, 'Vous y êtes déjà.');
});

test('positionA : le temps en entiers, borné au départ et à l\'arrivée', () => {
  const trajet = { depart: 1_000_000, depuis: [0, 0], chemin: [[140, 0], [140, 140]], allure: 'marche' };
  assert.equal(dureeTrajet(trajet), 20_000);                       // 28 m à 1,4 m/s
  assert.deepEqual(positionA(trajet, 0), [0, 0]);                  // avant le départ : t = max(t, depart)
  assert.deepEqual(positionA(trajet, 1_005_000), [70, 0]);
  assert.deepEqual(positionA(trajet, 1_010_000), [140, 0]);
  assert.deepEqual(positionA(trajet, 1_015_000), [140, 70]);
  assert.deepEqual(positionA(trajet, 9_999_999), [140, 140]);
  assert.ok(dureeTrajet({ ...trajet, allure: 'course' }) < dureeTrajet(trajet));
  assert.ok(VITESSES_DM_S.course > VITESSES_DM_S.marche);
  assert.throws(() => positionA({ ...trajet, chemin: [[0, 0], [10, 0]] }, 0), /premier segment de longueur nulle/);
  assert.throws(() => positionA({ ...trajet, allure: 'saut' }, 0), /Allure/);
  assert.equal(longueur([0, 0], [3, 4]), 5);
});
