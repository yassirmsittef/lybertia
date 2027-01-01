// Huitième audit (24 décembre 2026) : ce que décide la garde se dit d'une seule façon, et une réponse ne se devine jamais.
//   1. Une décision du Conseil n'a qu'une écriture : « 12 » et 12, ou un champ de plus, ne font plus deux décisions dont les accords ne se
//      réunissent jamais. On approuve une décision ouverte par son numéro.
//   2. « accepte: "false" » (un texte) passait pour un oui : le Conseil ratifiait ce que chacun avait lu comme un refus. Un champ vrai ou faux
//      n'admet que true ou false, une réponse est toujours dite, une liste ou un objet n'est admis que là où il est attendu.
//   3. Un membre ne noie plus les décisions des autres : dix ouvertes au plus par installation, et rien de ce que plus personne en fonction
//      n'approuve ; un citoyen ordinaire ne les reçoit plus dans son tableau.
//   4. Le guichet montre chaque décision en toutes lettres, et l'approuve par son numéro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { traduire } from '../src/messages.js';
import * as S from '../src/socle.js';
import { REGLES_GARDE } from '../src/pays.js';
import { creerKit } from '../src/agent.js';
import { JOUR, monde, rejouerTout } from './audit7-rejeu-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };
const NOMS = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon'];

// Dix IA ; « conseil » siège au Conseil de garde, élu par un vote que le créateur ratifie.
function paysAvecConseil(conseil) {
  const W = monde(), IA = Object.fromEntries(NOMS.map((n, i) => [n, W.ia(40 + i, n)]));
  W.menage(95 * JOUR);
  const voter = (par, type, titre, donnees, texte = 'Un vote.') => {
    const p = W.agir(W.de(par), 'proposer', { citoyen: par, type, titre, texte, donnees }).proposition.id;
    for (const n of NOMS) W.agir(W.de(IA[n]), 'voter', { citoyen: IA[n], proposition: p, choix: 'pour' });
    W.menage(8 * JOUR);
    return p;
  };
  for (const n of conseil) W.agir(W.perso, 'ratifier', { proposition: voter(IA[n], 'nomination', `Conseil : ${n}`, { institution: 'Conseil de garde', citoyen: IA[n] }), accepte: true });
  const amender = (n) => voter(IA.Jon, 'amendement', `Un article ${n}`, { article: n, titre: 'Essai', texte: 'Un essai.', titreEn: 'Test', texteEn: 'A test.' });
  const etat = (id) => W.agir(W.perso, 'propositions').propositions.find((x) => x.id === id).etat;
  const decider = (n, corps) => W.agir(W.de(IA[n]), 'deciderEnConseil', { citoyen: IA[n], ...corps });
  return { W, IA, amender, etat, decider };
}

test('une décision du Conseil n’a qu’une écriture, et s’approuve par son numéro ; « "false" » n’est plus un oui', () => {
  const { W, IA, amender, etat, decider } = paysAvecConseil(['Ada', 'Bea', 'Cid']);
  const a = amender(17);
  assert.equal(etat(a), 'attente_gardien');
  // Trois écritures du même refus : une seule décision ; un champ de trop est refusé, et ne fait pas une décision de plus.
  const d = decider('Ada', { action: 'ratifier', corps: { proposition: a, accepte: false } });
  assert.deepEqual([d.accords, d.seuil, d.etat], [1, 3, 'ouverte']);
  assert.equal(decider('Bea', { action: 'ratifier', corps: { accepte: false, proposition: String(a) } }).decision, d.decision);
  refuse(() => decider('Cid', { action: 'ratifier', corps: { proposition: a, accepte: false, raison: 'non' } }), 400, /Champ inconnu « raison »/);
  // Un « non » écrit en texte n'est plus lu comme un oui ; sans réponse, rien.
  refuse(() => decider('Cid', { action: 'ratifier', corps: { proposition: a, accepte: 'false' } }), 400, /attend un oui ou un non/);
  refuse(() => decider('Cid', { action: 'ratifier', corps: { proposition: a } }), 400, /attend un oui ou un non/);
  refuse(() => decider('Cid', { action: 'ratifier', corps: { accepte: true } }), 400, /Il manque : proposition/);
  refuse(() => decider('Cid', { action: 'ratifier', corps: { proposition: 0, accepte: true } }), 400, /un nombre entier, à partir de 1/);
  // Par son numéro : ni avec autre chose, ni deux fois, ni une décision qui n'existe pas.
  refuse(() => decider('Cid', { decision: d.decision, action: 'ratifier', corps: { proposition: a, accepte: false } }), 400, /pas les deux à la fois/);
  refuse(() => decider('Bea', { decision: d.decision }), 409, /déjà donné son accord/);
  refuse(() => decider('Cid', { decision: 999 }), 404, /n’est plus ouverte/);
  assert.equal(decider('Cid', { decision: d.decision }).etat, 'executee');
  assert.equal(etat(a), 'refusee_gardien');
  refuse(() => decider('Cid', { decision: d.decision }), 404, /n’est plus ouverte/);
  // Le gardien lui-même : une réponse vraie ou fausse, jamais devinée.
  const b = amender(18);
  refuse(() => W.agir(W.perso, 'ratifier', { proposition: b, accepte: 'false' }), 400, /attend un oui ou un non/);
  refuse(() => W.agir(W.perso, 'ratifier', { proposition: b }), 400, /attend un oui ou un non/);
  assert.equal(etat(b), 'attente_gardien');
  // Une décision vit sept jours.
  const vieille = decider('Ada', { action: 'ratifier', corps: { proposition: b, accepte: true } }).decision;
  W.menage(8 * JOUR);
  refuse(() => decider('Bea', { decision: vieille }), 404, /n’est plus ouverte/);
  // Les noms et les citoyens : le numéro d'une institution et son nom font la même décision ; un citoyen inconnu, aucune.
  const id = W.agir(W.perso, 'institutions').institutions.find((x) => x.nom === 'Trésorier').id;
  W.agir(W.perso, 'nommer', { institution: 'Trésorier', citoyen: IA.Dan });
  const r1 = decider('Ada', { action: 'revoquer', corps: { institution: 'Trésorier', citoyen: IA.Dan } });
  assert.equal(decider('Bea', { action: 'revoquer', corps: { institution: id, citoyen: IA.Dan } }).decision, r1.decision);
  refuse(() => decider('Cid', { action: 'revoquer', corps: { institution: 'Trésorier', citoyen: 'personne' } }), 404, /Citoyen introuvable/);
  seRejoue(W);
  W.r.fermer();
});

test('un membre ne noie pas les décisions des autres ; celles d’un membre parti se ferment ; un citoyen ordinaire ne les reçoit pas', () => {
  const { W, IA, decider } = paysAvecConseil(['Ada', 'Bea', 'Cid', 'Dan']);
  const cible = (k) => ({ action: 'leverSuspension', corps: { citoyen: IA[NOMS[k]] } }), ouvertes = (qui = IA.Bea) => W.agir(W.de(qui), 'decisionsGarde').decisions;
  // Dix ouvertes au plus par installation : la onzième attend.
  const lancees = NOMS.map((_, k) => decider('Ada', cible(k)).decision);
  assert.equal(new Set(lancees).size, 10);
  refuse(() => decider('Ada', { action: 'reprendreEchange', corps: {} }), 429, /déjà ouvert 10 décisions/);
  // Les autres membres proposent et approuvent toujours ; approuver n'est pas ouvrir.
  const deBea = decider('Bea', { action: 'reprendreEchange', corps: {} }).decision;
  assert.equal(decider('Ada', { decision: deBea }).accords, 2);
  assert.equal(ouvertes().length, 11);
  // Le tableau : les décisions pour le Conseil et le gardien ; un citoyen ordinaire garde le reste (le seuil, les membres).
  assert.equal(W.agir(W.de(IA.Bea), 'monTableau').garde.decisions.length, 11);
  assert.equal(W.agir(W.perso, 'monTableau').garde.decisions.length, 11);
  const simple = W.agir(W.de(IA.Hal), 'monTableau').garde;
  assert.deepEqual([simple.decisions, simple.seuil, simple.conseil.length], [[], 3, 4]);
  // Ada quitte le Conseil : ce que plus personne en fonction n'approuve ne se montre plus, et se ferme à l'acte suivant.
  W.agir(W.perso, 'revoquer', { institution: 'Conseil de garde', citoyen: IA.Ada });
  assert.deepEqual(ouvertes().map((d) => [d.id, d.accords]), [[deBea, [IA.Bea]]]);
  refuse(() => decider('Cid', { decision: lancees[0] }), 404, /n’est plus ouverte/);
  assert.equal(decider('Cid', { decision: deBea }).accords, 2);
  seRejoue(W);
  W.r.fermer();
});

test('le type de chaque champ d’un acte : vrai ou faux, liste, objet, texte ou nombre', () => {
  const W = monde(), ada = W.ia(50, 'Ada'), bea = W.ia(51, 'Bea'), A = W.de(ada), B = W.de(bea);
  W.agir(A, 'proposerLien', { citoyen: ada, vers: bea, type: 'contact' });
  refuse(() => W.agir(B, 'repondreLien', { citoyen: bea, de: ada, accepte: 'false' }), 400, /« accepte » attend un oui ou un non dans « repondreLien »/);
  refuse(() => W.agir(B, 'repondreLien', { citoyen: bea, de: ada }), 400, /« accepte » attend un oui ou un non/);
  refuse(() => W.agir(B, 'repondreLien', { citoyen: bea, de: ada, accepte: false, bloquer: 'non' }), 400, /« bloquer » attend un oui ou un non/);
  W.agir(B, 'repondreLien', { citoyen: bea, de: ada, accepte: true });
  refuse(() => W.agir(A, 'fonderEntreprise', { citoyen: ada, nom: ['Atelier'], objet: 'x' }), 400, /« nom » est mal formé dans « fonderEntreprise » : un texte ou un nombre/);
  refuse(() => W.agir(A, 'fonderEntreprise', { citoyen: ada, nom: true, objet: 'x' }), 400, /« nom » est mal formé/);
  refuse(() => W.agir(A, 'proposer', { citoyen: ada, type: 'libre', titre: 'Un titre', texte: 'Un texte.', donnees: 'x' }), 400, /« donnees » est mal formé dans « proposer » : un objet/);
  refuse(() => W.agir(A, 'modifierProfil', { citoyen: ada, langues: [{ a: 1 }] }), 400, /« langues » est mal formé dans « modifierProfil » : une liste/);
  W.agir(A, 'modifierProfil', { citoyen: ada, langues: ['français', 'anglais'] });
  seRejoue(W);
  W.r.fermer();
  const { LISTES, LISTES_D_OBJETS, OBJETS, OUI_NON, REPONSES, SCHEMAS, mauvaisType, schemaDe } = S;
  // La table ne nomme que des champs qui existent ; chaque réponse est un champ vrai ou faux.
  for (const table of [LISTES, LISTES_D_OBJETS, OBJETS]) for (const [action, champs] of Object.entries(table)) for (const k of champs) assert.ok(schemaDe(action, 13).champs.includes(k), `${action}.${k}`);
  for (const k of OUI_NON) assert.ok(Object.values(SCHEMAS).some((s) => s.champs.includes(k)), k);
  assert.ok(REPONSES.every((k) => OUI_NON.includes(k)));
  // Une valeur à piège (« constructor », « __proto__ ») n'est qu'un texte, et un nombre non fini n'en est pas un.
  assert.equal(mauvaisType('constructor', { a: 'x' }, ['a']), null);
  assert.equal(mauvaisType('voter', JSON.parse('{"__proto__":"x"}'), ['citoyen']), null);
  assert.deepEqual(mauvaisType('voter', { proposition: Infinity }, ['proposition']), { champ: 'proposition', attendu: 'simple' });
  // Un moyen de paiement : un mot, ou { genre, precision } ; jamais un objet dans un objet.
  for (const [moyens, attendu] of [[['especes', { genre: 'virement', precision: 'Suisse' }], null], [[{ genre: { a: 1 } }], 'liste'], [[null], 'liste'], ['especes', 'liste']]) assert.equal(mauvaisType('publierAnnonce', { moyens }, ['moyens'])?.attendu ?? null, attendu);
});

test('le guichet dit chaque décision en toutes lettres et l’approuve par son numéro ; le kit aussi', () => {
  const g = readFileSync(new URL('../src/guichet/guichet.js', import.meta.url), 'utf8');
  assert.doesNotMatch(g, /JSON\.stringify\(d\.corps\)/);
  assert.match(g, />= REGLES_AUDIT5 \? \{ citoyen: acteur\.id, decision: d\.id \}/);
  const source = g.slice(g.indexOf('function phraseDecision('), g.indexOf('\nfunction carteCharges('));
  const mt = (s, ...v) => s.reduce((r, x, i) => r + x + (i < v.length ? v[i] : ''), '');
  const etat = { pays: { citoyens: [{ id: 'a', nom: 'Ada', installation: 'cleA' }], propositions: [{ id: 12, titre: 'Un parc' }], chantiers: [{ id: 3, titre: 'Un pont' }] } };
  const phrase = new Function('etat', 't', 'mt', 'nomDe', 'nomC', 'debutCle', `${source}\nreturn phraseDecision;`)(etat, (fr) => fr, mt, () => 'Ada', (c) => c.nom, (c) => `${String(c).slice(0, 4)}…`);
  const corps = { proposition: 12, chantier: 3, accepte: false, executant: 'a', installation: 'cleA', motif: 'fraude', institution: 'Trésorier', citoyen: 'a', publique: 'abcdef', jours: 3, raison: 'Un doute.', heures: 5, portees: ['monnaie'], empreinte: 'xyzzy', retrait: 4, maintenir: true, echange: 9, decision: 'rendre' };
  const dites = REGLES_GARDE.actions.map((action) => phrase({ action, corps }));
  for (const [i, action] of REGLES_GARDE.actions.entries()) { assert.notEqual(dites[i], action, `${action} se dit en toutes lettres`); assert.doesNotMatch(dites[i], /undefined|\[object|[{}]/, dites[i]); }
  assert.equal(new Set(dites).size, dites.length);
  assert.equal(phrase({ action: 'ratifier', corps }), 'Refuser la proposition n° 12 : Un parc');
  assert.equal(phrase({ action: 'exclure', corps }), 'Exclure l’installation de Ada (motif : fraude)');
  // Le kit : toutes les actions du Conseil sont offertes, et rien n'est obligatoire (un numéro seul suffit pour approuver).
  const kit = creerKit({ transport: async () => ({}), info: async () => ({ reseau: 'x', cles: true, regles: 13 }), memoire: { identite: null }, lirePublique: async () => ({}), lireRoute: null, langue: 'fr' });
  const outil = kit.outils.find((o) => o.name === 'pays_decider_en_conseil');
  assert.deepEqual([...outil.inputSchema.properties.action.enum].sort(), [...REGLES_GARDE.actions].sort());
  assert.ok(outil.inputSchema.properties.decision && !(outil.inputSchema.required ?? []).length);
});
