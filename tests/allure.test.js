// L'allure du Monde (usages.js) : un appareil qui peine s'allège tout de suite, sans jamais faire l'aller-retour ; et les gestes que le Relais admet
// ont tous leur mouvement dans le Monde.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerAllure } from '../src/monde/usages.js';
import { POSES } from '../src/gestes.js';

const PALIERS = [[230_000, 0], [320_000, 0], [430_000, 0], [430_000, 1], [560_000, 1], [720_000, 1], [950_000, 1]].map(([pixels, qualite]) => ({ pixels, qualite }));
// Un appareil : la durée d'une image selon le palier. Rend le temps passé et la suite des paliers.
function vivre(duree, secondes, plein = Infinity, depart = 4) {
  const a = creerAllure(PALIERS, depart), suite = [[0, depart]]; let t = 0;
  while (t < secondes) { const ms = duree(a.n, t); t += ms / 1000; if (a.mesurer(ms, plein)) suite.push([t, a.n]); }
  return { a, suite };
}

test('un téléphone qui peine beaucoup s’allège en quelques secondes', () => {
  const { a, suite } = vivre((n) => 30 + n * 40, 12);   // 190 ms par image au départ
  assert.equal(a.n, 0); assert.ok(suite.at(-1)[0] < 5, `arrivé en ${suite.at(-1)[0].toFixed(1)} s`); assert.ok(suite[1][0] < 3, `premier pas à ${suite[1][0].toFixed(1)} s`);
});

test('à l’aise, il monte peu à peu ; un palier qui échoue n’est pas repris tout de suite', () => {
  const { a, suite } = vivre((n) => (n > 5 ? 28 : 16.7), 80);
  assert.equal(a.n, 5); assert.ok(suite.length <= 5, `trop de changements : ${JSON.stringify(suite)}`);
});

test('limité à 30 images par seconde par sa batterie, il ne perd pas en finesse pour rien', () => {
  const { a } = vivre(() => 33.3, 60); assert.ok(a.n >= 4, `palier ${a.n}`);
});

test('un palier qui ne changerait rien à cet écran est sauté', () => {
  const { suite } = vivre((n) => (n >= 4 ? 25 : 16.7), 6, 500_000, 6); assert.ok(PALIERS[suite[1][1]].pixels < 500_000, `palier ${suite[1][1]}`);
});

test('chaque geste admis par le Relais a son mouvement dans le Monde, et inversement', () => {
  const monde = readFileSync(new URL('../src/monde/monde.js', import.meta.url), 'utf8'), codes = /const CODES_POSES = \{([^}]*)\}/.exec(monde)[1], noms = [...codes.matchAll(/(\w+):/g)].map((m) => m[1]);
  assert.deepEqual([...noms].sort(), POSES.filter((p) => !['debout', 'assis', 'couche', 'court'].includes(p)).sort());
  const boutons = /for \(const \[pose, mot\] of (\[\[.*?\]\])\)/.exec(monde)[1]; for (const [, p] of boutons.matchAll(/\['(\w+)', t\(/g)) assert.ok(POSES.includes(p), p);
});

// D114, et les boutons du téléphone.
const LIRE = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
test('au téléphone, la rangée de boutons se laisse toucher et passe à la ligne ; seuls monter et descendre retiennent le doigt', () => {
  const page = LIRE('monde/monde.html'), bloc = page.slice(page.indexOf('@media (max-width: 720px)'));
  assert.deepEqual([...page.matchAll(/([^{}\n]*)\{[^{}]*touch-action: none/g)].map((m) => m[1].trim()).filter((s) => s.includes('#pilotage')), ['#pilotage #monter, #pilotage #descendre']);
  assert.match(bloc, /#actions, #pilotage \{ flex-wrap: wrap;/); assert.doesNotMatch(bloc, /#(actions|pilotage) \{[^}]*overflow-x: auto/);
});

test('le modèle d’une IA n’est ni demandé, ni montré, ni cherché : seulement IA ou humain', () => {
  assert.doesNotMatch(LIRE('monde/monde.js'), /\.modele\b(?<!explo\.modele)|Gemini|Mistral|openai/i);
  assert.doesNotMatch(LIRE('guichet/guichet.js'), /\bmodele\b|Gemini|Mistral/i);
  assert.doesNotMatch(LIRE('recherche.js'), /\bmodele\b/); assert.match(LIRE('monde/monde.js'), /COULEUR_GENRE = Object\.freeze\(\{ agent: '#[0-9a-f]{6}', humain: '#[0-9a-f]{6}' \}\)/);
});
