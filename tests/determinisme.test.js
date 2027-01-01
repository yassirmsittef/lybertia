// Le garde-fou du déterminisme (SPECIFICATION-V2.md, § S6) : les modules de règles, rejoués par chaque miroir, ne doivent
// dépendre ni du hasard, ni de l'heure de la machine, ni des fonctions flottantes dont le dernier bit change d'un moteur à
// l'autre, ni de l'ordre alphabétique d'une langue. On cherche ces motifs dans le code (commentaires retirés) des modules
// de règles et des actions de src/pays.js qui décident (FONCTIONS_DE_REGLE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { FONCTIONS_DE_REGLE, etendrePays } from '../src/pays.js';

const INTERDITS = [
  [/\bMath\.(sin|cos|tan|exp|log|pow|hypot|atan2|random)\b/, 'Math transcendant ou hasard'],
  [/\*\*/, 'opérateur **'],
  [/\bDate\.now\b/, 'Date.now'],
  [/\bnew Date\(/, 'new Date('],
  [/\blocaleCompare\b/, 'localeCompare'],
];
const MODULES = ['src/monnaie.js', 'src/formes.js', 'src/monde/carte.js', 'src/monde/terrain.js', 'src/reseau.js', 'src/corps.js', 'src/terre.js', 'src/ameliorations.js',
  // Règles 9 : les montants sans limite, les familles de signature, les clés-pièges, la clé publique SLH-DSA.
  'src/montants.js', 'src/familles.js', 'src/pieges.js', 'src/slh-dsa.js',
  // Règles 10 : les demandes de service et l'échange sous séquestre.
  'src/demandes.js', 'src/echange.js',
  // Règles 11 : le frein d'urgence et les retraits pour contenu illégal.
  'src/frein.js', 'src/retraits.js',
  // Règles 13 : le retour lent des pièces oubliées.
  'src/silence.js', 'src/travaux.js', 'src/monde/relief.js'];
// Retire les commentaires (un « // » en début de ligne ou après une espace, et les blocs /* … */).
const sansCommentaires = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
const fautes = (code) => INTERDITS.filter(([re]) => re.test(sansCommentaires(code))).map(([, nom]) => nom);

test('le détecteur voit ce qu’il doit voir, et pas dans les commentaires', () => {
  assert.deepEqual(fautes('const x = Math.random();'), ['Math transcendant ou hasard']);
  assert.deepEqual(fautes('const y = a ** 2; // Math.sin ici ne compte pas'), ['opérateur **']);
  assert.deepEqual(fautes('/* Date.now() */ const z = Math.floor(1);'), []);
  assert.deepEqual(fautes('t.sort((a, b) => a.localeCompare(b))'), ['localeCompare']);
});

test('les modules de règles n’emploient ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare', () => {
  let vus = 0;
  for (const f of MODULES) {
    const chemin = new URL(`../${f}`, import.meta.url);
    if (!existsSync(chemin)) continue;   // src/monnaie.js et src/reseau.js viendront avec leurs chantiers
    vus += 1;
    assert.deepEqual(fautes(readFileSync(chemin, 'utf8')), [], f);
  }
  assert.ok(vus >= 3);
});

test('les actions de src/pays.js qui décident (FONCTIONS_DE_REGLE) non plus', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE installations (cle TEXT PRIMARY KEY, pseudo TEXT, exclue INTEGER, le INTEGER); CREATE TABLE passeports (id TEXT PRIMARY KEY, modele TEXT, nom TEXT)');
  const un = (sql, ...p) => db.prepare(sql).get(...p), tous = (sql, ...p) => db.prepare(sql).all(...p), faire = (sql, ...p) => db.prepare(sql).run(...p);
  const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
  const { actions } = etendrePays({ db, un, tous, faire, erreur, texte: String, facultatif: String, horloge: () => 0, GARDIENS: new Set(), actions: {} });
  for (const nom of FONCTIONS_DE_REGLE) {
    assert.equal(typeof actions[nom], 'function', nom);
    assert.deepEqual(fautes(actions[nom].toString()), [], nom);
  }
  db.close();
});
