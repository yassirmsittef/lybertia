// Le journal de référence des règles 13, celles où naît le vrai pays (P24, D101) : fabriqué par tests/journaux/fabriquer-reference-v13.mjs,
// avec le code final d'avant la naissance. Toute version suivante doit le rejouer et retrouver, acte par acte, exactement les mêmes
// racines d'état, puis les mêmes tables à la fin, dans l'ordre normal comme en ordre inverse.
// Avant la naissance, si le code des règles 13 change encore, la référence se refait avec le code final (sa fabrique se relance).
// Après la naissance, plus jamais : un changement du code qui casse cet essai change l'issue d'un acte des règles 13 ; il va dans une
// nouvelle version des règles (14), votée, et ce journal se rejoue toujours à l'identique. On ne refabrique pas alors le journal pour
// faire passer l'essai : c'est le code qu'il faut corriger.
// Il passe par chaque type d'acte des règles 13, compté depuis le code, et par chaque forme qui compte : l'enveloppe v1, chaque
// décision du Conseil de garde, chaque type de vote (et ses actions), le refus d'une ratification. Une forme nouvelle oblige à refaire
// la référence, ou à dire ici pourquoi elle ne peut pas y être.
// Ce qu'il ne vérifie pas : ce que son journal ne contient pas. Il ne suit qu'un chemin de chaque règle ; un seuil que ce petit pays
// n'atteint jamais (le plafond du compte commun, par exemple) peut changer sans le casser ; et il tourne avec les réglages d'essai de sa
// genèse (durées raccourcies, plafonds et sorties du Trésor plus larges) : changer les valeurs du vrai pays ne le casse pas. Qu'il passe
// ne prouve donc pas qu'un changement est sans effet. Aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import { REGLES_GARDE, TYPES_PROPOSITION } from '../src/pays.js';
import * as S from '../src/socle.js';
import { tablesDe } from './journaux/etat-tables.mjs';

const REFERENCE = JSON.parse(readFileSync(new URL('./journaux/reference-v13.json', import.meta.url), 'utf8'));
const { actes, empreintes } = REFERENCE;
const genreDe = (a) => (a.genre === 'acte' ? a.contenu.action : `(${a.genre})`);

// Les actions des votes qui en ont (l'échange, le frein, un témoin, une institution), lues dans le code : le message d'erreur de chaque type les nomme
// toutes (« echange : action « activer », « desactiver » ou « regler ». »).
const CODE = readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'messages.en.js')
  .map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n');
const SOUS_ACTIONS = Object.fromEntries(TYPES_PROPOSITION.flatMap((t) => {
  const m = new RegExp(`'${t} : action ((?:« \\w+ »(?:, | ou )?)+)\\.'`).exec(CODE);
  return m ? [[t, [...m[1].matchAll(/« (\w+) »/g)].map((x) => x[1])]] : [];
}));
// Les formes d'un acte au journal : son action (ou son genre), et ce qui compte en plus.
const formesDe = (a) => {
  const f = [genreDe(a)];
  if (a.genre === 'menage' && a.contenu?.arret) f.push('(menage:arret)');
  if (a.genre !== 'acte') return f;
  const { action, corps } = a.contenu;
  if (a.contenu.v === undefined) f.push('(v1)');
  if (action === 'ratifier' && corps.accepte === false) f.push('ratifier:non');
  if (action === 'deciderEnConseil') {
    f.push(corps.decision != null ? 'deciderEnConseil:par numéro' : `deciderEnConseil:${corps.action}`);
    if (corps.action === 'ratifier' && corps.corps?.accepte === false) f.push('deciderEnConseil:ratifier:non');
  }
  // Un vote « temoin » sans action est une révocation (src/reseau.js) ; un vote « institution » sans action, une naissance (src/pays.js).
  if (action === 'proposer') f.push(SOUS_ACTIONS[corps.type] ? `proposer:${corps.type}/${corps.donnees?.action ?? ({ temoin: 'revoquer', institution: 'creer' }[corps.type] ?? '')}` : `proposer:${corps.type}`);
  return f;
};

// Les actes privés : ils n'entrent jamais au journal (src/relais.js : PRIVES, et les liens en règles 13, D83). La fabrique les a faits
// à la source (REFERENCE.prives), et a vérifié que chacun laissait l'état commun intact.
const PRIVES = ['ecrire', 'signaler', 'bloquer', 'debloquer', 'signalerCorps', 'signalerBatiment', 'ecrireEchange', ...S.ACTES_ENSEMBLE, 'proposerLien', 'repondreLien', 'rompreLien'];
// Ce qui va au journal sous une autre forme.
const AILLEURS = {
  demanderPermis: { forme: '(permis)', pourquoi: 'seul son résultat va au journal, sous le genre « permis », signé par l’autorité du permis (jamais le passeport)' },
  freiner: { forme: 'deciderEnConseil:freiner', pourquoi: 'le frein n’appartient qu’au Conseil de garde : l’acte au journal est deciderEnConseil (action « freiner »)' },
  leverFrein: { forme: 'deciderEnConseil:leverFrein', pourquoi: 'de même : deciderEnConseil (action « leverFrein »)' },
};
// Ce qu'un réseau né en règles 13, comme le vrai pays, ne peut pas écrire, et pourquoi.
const IMPOSSIBLES = {
  virer: 'les crédits sont gelés dès que la pièce est née, et un réseau né en règles 13 naît avec elle',
  depenserFonds: 'plus de Fonds de la cohésion sur un réseau neuf (D31) : « Action inconnue. »',
  engagerSecours: 'sur un réseau né en règles 9 ou plus, chaque identité engage sa clé de secours en s’inscrivant ; un second engagement est refusé',
  '(version)': 'aucun code n’écrit ce genre, et le rejeu le refuse',
  '(regles)': 'ce code ne connaît aucune version après les règles 13 : changer de règles, c’est ouvrir les règles 14',
  '(genesePiece)': 'un réseau né avec sa pièce, comme le vrai pays, ne l’écrit jamais ; elle naît d’un vote « piece » sur un réseau né sans pièce',
  'proposer:regles': 'un vote « regles » demande une version connue de ce code et plus haute que 13 : il n’y en a pas',
  'proposer:piece': 'la pièce naît avec le réseau : un vote « piece » est refusé (« La pièce est déjà née »)',
};
// Les types d'actes des règles 13, comptés depuis le code : chaque action qui n'est pas une lecture, et chaque genre d'acte de la source ;
// puis les formes qui comptent : l'enveloppe v1, chaque décision du Conseil de garde, chaque type de vote et ses actions, le refus d'une
// ratification (par le gardien, puis par le Conseil).
const TYPES_13 = [...Object.keys(S.SCHEMAS).filter((a) => !S.LECTURES.includes(a) && S.regleDeAction(a) <= S.REGLES_NUMEROS), ...S.GENRES_SOURCE.map((g) => `(${g})`),
  '(v1)', '(menage:arret)', 'ratifier:non', ...REGLES_GARDE.actions.map((x) => `deciderEnConseil:${x}`), 'deciderEnConseil:ratifier:non', 'deciderEnConseil:par numéro',
  ...TYPES_PROPOSITION.flatMap((t) => (SOUS_ACTIONS[t] ? SOUS_ACTIONS[t].map((x) => `proposer:${t}/${x}`) : [`proposer:${t}`]))];

test('le journal de référence v13 passe par chaque type d’acte des règles 13, et par chaque forme qui compte (une forme nouvelle oblige à refaire la référence)', () => {
  assert.equal(actes.length, empreintes.length);
  actes.forEach((a, i) => assert.equal(a.id, i + 1));
  assert.deepEqual([actes[0].genre, actes[0].contenu.regles], ['genese', S.REGLES_NUMEROS]);
  assert.equal(REFERENCE.regles, S.REGLES_NUMEROS);
  // Les actions des votes, lues dans le code : l'échange, le frein, un témoin et une institution en ont.
  assert.deepEqual(SOUS_ACTIONS, { echange: ['activer', 'desactiver', 'regler'], frein: ['lever', 'prolonger'], temoin: ['revoquer'], institution: ['creer', 'dissoudre'] });
  const presents = new Set(actes.flatMap(formesDe));
  // Les listes de cet essai ne nomment que des types qui existent.
  for (const t of [...PRIVES, ...Object.keys(AILLEURS), ...Object.keys(IMPOSSIBLES)]) assert.ok(TYPES_13.includes(t), `${t} n’est pas un type d’acte des règles 13`);
  const sansRaison = [];
  for (const t of TYPES_13) {
    if (PRIVES.includes(t)) {
      assert.ok(!presents.has(t), `l’acte privé ${t} n’entre jamais au journal`);
      assert.ok(REFERENCE.prives[t] > 0, `l’acte privé ${t} a été fait à la source`);
    } else if (AILLEURS[t]) {
      assert.ok(!presents.has(t), t);
      assert.ok(presents.has(AILLEURS[t].forme), `${t} : ${AILLEURS[t].pourquoi}`);
    } else if (IMPOSSIBLES[t]) assert.ok(!presents.has(t), `${t} ne peut pas être là : ${IMPOSSIBLES[t]}`);
    else if (!presents.has(t)) sansRaison.push(t);
  }
  assert.deepEqual(sansRaison, [], 'un type d’acte des règles 13 manque au journal de référence : refaites la référence, ou dites ici pourquoi il ne peut pas y être');
  // Le journal ne contient rien d'autre, et les comptes de la référence sont les bons.
  for (const t of presents) assert.ok(TYPES_13.includes(t), `${t} : un type inconnu des règles 13`);
  const types = {};
  for (const a of actes) types[genreDe(a)] = (types[genreDe(a)] ?? 0) + 1;
  assert.deepEqual(types, REFERENCE.types);
});

test('rejoué deux fois (ordre normal, ordre inverse), il redonne la même racine après chaque acte, puis les mêmes tables et les mêmes blocs', () => {
  const d = mkdtempSync(join(tmpdir(), 'reference-v13-'));
  try {
    for (const ordreInverse of [false, true]) {
      const m = creerRelais({ miroir: true, ordreInverse });
      const f = join(d, `miroir-${ordreInverse ? 'inverse' : 'normal'}.db`);
      try {
        actes.forEach((a, i) => {
          m.rejouer(a);
          assert.equal(m.empreinteEtat(), empreintes[i], `acte n° ${a.id} (${genreDe(a)}), ordre inverse : ${ordreInverse}`);
        });
        assert.deepEqual(m.empreinte(), REFERENCE.finale);
        assert.equal(m.regles(), S.REGLES_NUMEROS);
        assert.equal(m.racineComplete(), REFERENCE.finale.racine, 'la racine recalculée de zéro est la même');
        assert.equal(m.dernierBloc().hauteur, REFERENCE.types['(bloc)']);
        m.sauvegarder(f);
      } finally { m.fermer(); }
      // Table par table : quand la racine change, ceci dit où. (L'ordre des tables et des colonnes déclarées ne compte pas.)
      const tables = tablesDe(f, S);
      assert.deepEqual(Object.keys(tables).sort(), Object.keys(REFERENCE.tables).sort());
      for (const [t, v] of Object.entries(REFERENCE.tables)) assert.deepEqual(tables[t], v, `table ${t}, ordre inverse : ${ordreInverse}`);
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('un miroir arrêté avant la renonciation du gardien, puis rouvert, rejoue la suite à l’identique (le Conseil de garde seul, une reprise de la source)', () => {
  const d = mkdtempSync(join(tmpdir(), 'reference-v13-'));
  const fichier = join(d, 'miroir.db');
  const coupe = actes.findIndex((a) => a.genre === 'acte' && a.contenu.action === 'renoncerGardien');
  assert.ok(coupe > 900);
  try {
    let m = creerRelais({ fichier, miroir: true });
    try { for (const a of actes.slice(0, coupe)) m.rejouer(a); } finally { m.fermer(); }
    m = creerRelais({ fichier, miroir: true });
    try {
      assert.equal(m.empreinteEtat(), empreintes[coupe - 1]);
      actes.slice(coupe).forEach((a, i) => { m.rejouer(a); assert.equal(m.empreinteEtat(), empreintes[coupe + i], `acte n° ${a.id} (${genreDe(a)})`); });
    } finally { m.fermer(); }
  } finally { rmSync(d, { recursive: true, force: true }); }
});
