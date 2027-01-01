// D64 : les véhicules du Monde (src/monde/chemins.js, marche.js, modeles-corps.js) et son son (src/monde/son.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerCarte } from '../src/monde/carte.js';
import { ALLURES_VEHICULES, LONGUEURS_DM, VITESSES_DM_S, chercherChemin, validerChemin } from '../src/monde/chemins.js';
import { NATURE, PONTS } from '../src/monde/relief.js';
import { VEHICULES } from '../src/monde/modeles-corps.js';
import { creerSon } from '../src/monde/son.js';

const libre = creerCarte({ nature: NATURE }), avant = creerCarte();

test('chaque véhicule a sa vitesse, sa longueur d’étape et son dessin ; avant les règles 13, il n’y en a pas', () => {
  assert.deepEqual(Object.keys(VEHICULES).sort(), [...ALLURES_VEHICULES].sort());
  for (const a of ALLURES_VEHICULES) { assert.ok(VITESSES_DM_S[a] > VITESSES_DM_S.course && LONGUEURS_DM[a] >= 10_000); assert.ok(!validerChemin(avant, [0, 300], [[100, 300]], a).ok); }
  const c = chercherChemin(libre, [-2500, -2500], [-2500, -16_000], { allure: 'voiture' });
  assert.ok(c.ok && c.longueur > 6000, 'une voiture va plus loin qu’un marcheur en une étape');
  assert.ok(validerChemin(libre, c.depuis, c.chemin, 'voiture').ok);
  assert.ok(!validerChemin(libre, c.depuis, c.chemin, 'marche').ok);
  assert.match(validerChemin(libre, [0, 300], [[0, 21_000]], 'voiture').raison, /2 km au plus/);
});

test('la voiture s’arrête à l’eau, le bateau s’arrête à la terre, l’avion passe partout et se pose au sec', () => {
  const p = PONTS.find((x) => x.axe === 'z' && Math.abs(x.x) < 10_000), eau = [p.x + 1500, null];
  for (let z = p.z - 900; z < p.z + 900; z += 10) if (!validerChemin(libre, [eau[0], z - 10], [[eau[0], z]], 'voiture').ok && NATURE.pont(eau[0], z) === null) { eau[1] = z + 250; break; }
  assert.ok(!validerChemin(libre, [p.x + 1500, p.z - 900], [[p.x + 1500, p.z + 900]], 'voiture').ok);
  assert.match(chercherChemin(libre, [0, 300], [9000, -9000], { allure: 'bateau' }).raison, /reste sur l’eau/);
  assert.ok(validerChemin(libre, [46_000, 0], [[46_000, 9000]], 'bateau').ok, 'en mer');
  assert.ok(validerChemin(libre, [0, 300], [[35_000, -8000]], 'avion').ok || validerChemin(libre, [0, 300], [[33_000, -5500]], 'avion').ok);
  assert.ok(!validerChemin(libre, [0, 300], [[46_000, 0]], 'avion').ok, 'un avion ne se pose pas dans la mer');
});

test('le son : sans appareil audio ni geste, il ne fait rien et ne casse rien ; jamais une voix en ligne', () => {
  const s = creerSon();
  assert.doesNotThrow(() => { s.vivre(0.1, { actif: true }); s.choc(10); s.parole({ genre: 'humain', texte: 'x', de: 'a' }, 3); s.arreter(); });
  globalThis.speechSynthesis = { getVoices: () => [{ lang: 'fr-FR', localService: false }], cancel() {}, speak() { throw new Error('une voix en ligne a servi'); } };
  try { assert.equal(s.basculerVoix(), false); assert.equal(s.lit(), false); } finally { delete globalThis.speechSynthesis; }
});
