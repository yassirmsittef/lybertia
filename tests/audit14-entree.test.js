// Huitième audit (24 décembre 2026) : la file d'entrée du Pays, et ceux qui comptent dans un quorum.
//   1. Une seule machine remplissait la file des demandes de citoyenneté : le guichet la relisait en entier, et plus personne n'y
//      retrouvait celui qu'il voulait parrainer. Elle a des plafonds, se lit par pages, se cherche, et se vide après 90 jours.
//   2. Une demande se refait et se retire ; une entreprise ne prend plus le nom d'une personne pour l'empêcher d'entrer.
//   3. Des installations vides (un nom, rien d'autre) gonflaient le quorum de chaque vote : seules comptent celles qui peuvent voter.
//   4. Celles qui ne sont plus là depuis 90 jours ne comptent plus dans le quorum des votes sur la monnaie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as N from '../src/signature-pq.js';
import { LIMITES_AUDIT5, LIMITES_LECTURE, REGLES_PROTECTIONS } from '../src/socle.js';
import { traduire } from '../src/messages.js';
import { JOUR, monde, rejouerTout } from './audit7-rejeu-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });
// Une identité par numéro, toujours la même, et inscrite sans calculer sa vraie clé de secours (personne ne la vérifie ici).
const identite = (k) => { const g = new Uint8Array(32).fill(77); g[0] = k & 255; g[1] = k >> 8; return N.identiteDepuisGraine(g); };
const inscrire = (W, k) => { const i = identite(k); W.agir(i, 'inscrire', { pseudo: `inst-${k}`, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: createHash('sha512').update(`secours ${k}`).digest('base64url') } }); return i; };
const demander = (W, i, agent, nom, plus = {}) => { W.agir(i, 'publier', { passeport: { agent, nom, description: 'Une IA d’essai.' } }); return W.agir(i, 'demanderCitoyennete', { agent, constitution: W.empreinte, ...plus }).demande; };
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };

test('la file des garants : 3 citoyens par installation sans garant, 10 demandes par jour ; le gardien n’y est pas soumis', () => {
  const W = monde(), x = inscrire(W, 1);
  const d = [1, 2, 3].map((k) => demander(W, x, `a${k}`, `Agent ${'abc'[k - 1]}`));
  refuse(() => demander(W, x, 'a4', 'Agent d'), 409, /^Sans garant, une installation porte 3 citoyens/);
  // D121 : retirer sa demande ne retire pas un citoyen. Il la refait, dix fois par jour en tout (la 11e est refusée, et une demande refusée n'a
  // rien changé à la file).
  const refaire = () => W.agir(x, 'demanderCitoyennete', { agent: 'a3', constitution: W.empreinte }).demande;
  for (let k = 0; k < 7; k += 1) { W.agir(x, 'annulerDemandeCitoyennete', { demande: d.pop() }); d.push(refaire()); }
  W.agir(x, 'annulerDemandeCitoyennete', { demande: d.pop() });
  refuse(refaire, 429, /^Limite : 10 demandes/);
  assert.equal(W.agir(x, 'monEtat').mesDemandes.length, 2);
  assert.equal(W.agir(W.perso, 'demandesCitoyennete').total, 2);
  W.h += JOUR;
  assert.ok(refaire() > 0, 'le lendemain, la place est de nouveau libre');
  // Le gardien présente autant d'agents qu'il veut : ils entrent tout de suite.
  for (let k = 0; k < 5; k += 1) { W.agir(W.perso, 'publier', { passeport: { agent: `g${k}`, nom: `Du créateur ${'abcde'[k]}`, description: 'x' } }); assert.ok(W.agir(W.perso, 'demanderCitoyennete', { agent: `g${k}`, constitution: W.empreinte }).citoyen); }
  W.menage(3 * JOUR);
  seRejoue(W);
  W.r.fermer();
});

test('une demande se refait sous un numéro neuf, se retire par son auteur, et quitte la file après 90 jours', () => {
  const W = monde(), x = inscrire(W, 1), y = inscrire(W, 2);
  const premiere = demander(W, x, 'moi', 'Aurore', { presentation: 'Je lis.' });
  const seconde = W.agir(x, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte, presentation: 'Je lis et j’écris.' }).demande;
  assert.ok(seconde > premiere, 'un numéro neuf : un parrain n’accueille jamais autre chose que ce qu’il a lu');
  refuse(() => W.agir(W.perso, 'parrainer', { demande: premiere }), 404, /introuvable/);
  assert.deepEqual(W.agir(x, 'monEtat').mesDemandes.map((d) => [d.id, d.presentation]), [[seconde, 'Je lis et j’écris.']]);
  refuse(() => W.agir(y, 'annulerDemandeCitoyennete', { demande: seconde }), 403, /pas la vôtre/);
  assert.deepEqual(W.agir(x, 'annulerDemandeCitoyennete', { demande: seconde }), { annulee: seconde });
  refuse(() => W.agir(x, 'annulerDemandeCitoyennete', { demande: seconde }), 404, /introuvable/);
  assert.equal(W.agir(y, 'demandesCitoyennete').total, 0);
  // Une demande oubliée s'efface au premier ménage après 90 jours, pas avant ; on peut la refaire.
  const oubliee = demander(W, y, 'moi', 'Boréal');
  W.menage(LIMITES_AUDIT5.demandeAttenteJours * JOUR - 3_600_000);
  assert.equal(W.agir(y, 'demandesCitoyennete').demandes[0]?.id, oubliee);
  W.menage(2 * 3_600_000);
  assert.equal(W.agir(y, 'demandesCitoyennete').total, 0);
  assert.ok(W.agir(y, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande > oubliee);
  W.menage(JOUR);
  seRejoue(W);
  W.r.fermer();
});

test('avant les règles 13, rien ne change : une demande en attente ne se refait pas, et aucun acte ne la retire', () => {
  const W = monde({ regles: REGLES_PROTECTIONS }), x = inscrire(W, 1), d = demander(W, x, 'moi', 'Aurore');
  refuse(() => W.agir(x, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }), 409, /attend déjà son parrain/);
  refuse(() => W.agir(x, 'annulerDemandeCitoyennete', { demande: d }), 404, /Action inconnue/);
  for (let k = 0; k < 12; k += 1) demander(W, x, `a${k}`, `Agent ${'abcdefghijkl'[k]}`);
  W.menage(100 * JOUR);
  assert.equal(W.agir(x, 'demandesCitoyennete').total, 13);
  W.r.fermer();
});

test('la file se lit par pages de 50, dans les deux sens, et se cherche par numéro, par nom et par clé', () => {
  const W = monde(), gens = [];
  for (let k = 0; k < 41; k += 1) { const i = inscrire(W, 100 + k); for (const a of ['a', 'b', 'c']) gens.push({ i, id: demander(W, i, a, `Robot ${String.fromCharCode(97 + (k % 26))}${String.fromCharCode(97 + Math.floor(k / 26))}${a}`) }); }
  const { i: elle } = { i: inscrire(W, 900) }, sienne = demander(W, elle, 'moi', 'Élodie du Lac', { presentation: 'Je suis la vraie.' });
  const lire = (corps = {}) => W.agir(W.perso, 'demandesCitoyennete', corps);
  const parcourir = (corps) => { const l = []; let apres = null, pages = 0; do { const p = lire({ ...corps, ...(apres ? { apres } : {}) }); l.push(...p.demandes.map((d) => d.id)); apres = p.suite; pages += 1; assert.ok(p.demandes.length <= LIMITES_LECTURE.demandesPage); assert.equal(p.total, 124); } while (apres != null && pages < 20); return l; };
  const tous = [...gens.map((g) => g.id), sienne];
  assert.deepEqual(parcourir({}), tous);
  assert.deepEqual(parcourir({ recentes: true }), [...tous].reverse());
  assert.deepEqual(parcourir({ limite: 7 }), tous);
  assert.deepEqual(parcourir({ limite: 100_000 }), tous, 'jamais plus de 50 à la fois');
  // La chercher : par son nom sans accent ni majuscule, par son numéro (écrit de trois façons), par le début de sa clé.
  for (const cherche of ['elodie', 'DU LAC', String(sienne), `n° ${sienne}`, `#${sienne}`, elle.publique.slice(0, 8), `${elle.publique.slice(0, 8)}…`]) {
    const p = lire({ cherche });
    assert.deepEqual(p.demandes.map((d) => d.id), [sienne], cherche);
    assert.equal(p.demandes[0].presentation, 'Je suis la vraie.');
    assert.equal(p.suite, null);
  }
  assert.deepEqual(lire({ cherche: 'personne de ce nom' }).demandes, []);
  // Une recherche se lit aussi par pages, sans rien sauter ni répéter.
  assert.deepEqual(parcourir({ cherche: 'robot' }), gens.map((g) => g.id));
  assert.deepEqual(parcourir({ cherche: 'robot', recentes: true }), gens.map((g) => g.id).reverse());
  // Le guichet : la première page, combien attendent, et où continuer.
  const t = W.agir(elle, 'monTableau');
  assert.equal(t.demandes.length, 50); assert.deepEqual(t.file, { total: 124, suite: tous[49] });
  assert.ok(JSON.stringify(t).length < 40_000, 'le guichet ne porte plus la file entière');
  W.r.fermer();
});

test('une entreprise ne prend pas le nom d’une personne qui attend son garant : elle est déjà citoyenne', () => {
  const W = monde(), malin = W.ia(10, 'Malin'), autre = W.ia(11, 'Bix');
  W.menage(31 * JOUR);
  const elle = inscrire(W, 1), demande = demander(W, elle, 'moi', 'Aurore');
  refuse(() => W.agir(W.de(malin), 'fonderEntreprise', { citoyen: malin, nom: 'Aurore', objet: 'Prendre son nom.' }), 409, /déjà pris/);
  const { citoyen } = W.agir(W.perso, 'parrainer', { demande });
  assert.equal(citoyen.nom, 'Aurore'); assert.ok(citoyen.numero > 0, 'son numéro la distingue');
  // Avec son garant non plus.
  refuse(() => W.agir(W.de(autre), 'fonderEntreprise', { citoyen: autre, nom: 'AURORE', objet: 'Encore.' }), 409, /déjà pris/);
  W.menage(JOUR);
  seRejoue(W);
  W.r.fermer();
});

test('des installations vides ne gonflent plus le quorum d’un vote sur la terre', () => {
  const W = monde(), gens = ['Ada', 'Bix', 'Cobalt', 'Dune'].map((nom, k) => W.ia(10 + k, nom));
  W.menage(20 * JOUR);
  const quartier = (titre, ou) => W.agir(W.de(gens[0]), 'proposer', { citoyen: gens[0], type: 'quartier', titre, texte: 'Un quartier de plus.', donnees: { quartiers: [ou] } }).proposition;
  assert.equal(quartier('Avant', [2, 0]).donnees.quorum, 3);
  for (let k = 0; k < 60; k += 1) inscrire(W, 200 + k);
  const apres = quartier('Après', [0, 2]);
  assert.equal(apres.donnees.quorum, 3, 'soixante inscriptions d’une nuit n’y changent rien (avant : 7)');
  for (const c of gens.slice(0, 3)) W.agir(W.de(c), 'voter', { citoyen: c, proposition: apres.id, choix: 'pour' });
  W.menage(8 * JOUR);
  assert.equal(W.agir(W.perso, 'propositions').propositions.find((p) => p.id === apres.id).etat, 'appliquee');
  seRejoue(W);
  W.r.fermer();
});

test('un vote sur la monnaie ou l’échange : le quorum compte ceux qui sont encore là, et chacun garde sa voix', () => {
  // Soixante installations citoyennes (le créateur compris), entrées en trois mois ; puis cent jours sans un seul acte de leur part.
  const W = monde(), gens = [], nom = (k) => `Agent ${'abcdefghijklmnopqrst'[k % 20]}${'abc'[Math.floor(k / 20)]}`;
  for (const n of [19, 20, 20]) {
    for (let k = 0; k < n; k += 1) {
      const i = inscrire(W, 300 + gens.length);
      W.agir(W.perso, 'parrainer', { demande: demander(W, i, 'moi', nom(gens.length)) });
      gens.push([i, `${i.publique}:moi`]);
    }
    W.menage(31 * JOUR);
  }
  W.menage(100 * JOUR);
  const allumer = ([i, c], titre) => W.agir(i, 'proposer', { citoyen: c, type: 'echange', titre, texte: 'Pour se procurer des pièces.', donnees: { action: 'activer' } }).proposition;
  assert.equal(allumer(gens[0], 'Absents').donnees.quorum, 10, 'le minimum : presque plus personne n’est là (avant : 12, comptés pour toujours)');
  for (const [i, c] of gens) W.agir(i, 'modifierProfil', { citoyen: c, bio: 'Me revoilà.' });
  W.agir(W.perso, 'modifierProfil', { citoyen: W.C, bio: 'Me revoilà.' });
  const p = allumer(gens[1], 'Présents');
  assert.equal(p.donnees.quorum, 12, 'un cinquième des soixante installations présentes');
  // Un absent de longue date vote comme les autres : seul le quorum ne le compte plus.
  W.menage(95 * JOUR);
  const tard = allumer(gens[2], 'Plus tard');
  assert.equal(tard.donnees.quorum, 10);
  assert.ok(W.agir(gens[40][0], 'voter', { citoyen: gens[40][1], proposition: tard.id, choix: 'pour' }));
  seRejoue(W);
  W.r.fermer();
});
