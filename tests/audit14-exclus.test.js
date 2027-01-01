// Huitième audit (24 décembre 2026) : ce que garde une installation que la garde a exclue (fraude, multi-comptes…). Rien.
//   1. Elle ne reçoit aucune charge : un vote ou une nomination qui la désigne ne prend pas effet, et le titulaire en place reste.
//   2. Ses bulletins ne comptent plus dans l'élection des témoins, quorum compris, comme dans tout autre vote.
//   3. Ses candidatures tombent, sa caution lui revient ; un témoin exclu perd son siège, au profit du premier suppléant.
//   4. Un élu exclu avant d'entrer en fonction n'entre pas ; s'il en reste moins de quatre, le comité ne prend pas ses fonctions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { traduire } from '../src/messages.js';
import { LIMITES_NOEUDS } from '../src/reseau.js';
import { JOUR, monde, rejouerTout } from './audit7-rejeu-banc.js';
import { mondeTemoins } from './temoins-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };

test('une charge votée ou donnée à une installation exclue ne prend pas effet ; le titulaire en place le reste', () => {
  const W = monde(), noms = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim', 'Lou'];
  const IA = Object.fromEntries(noms.map((n, i) => [n, W.ia(30 + i, n)]));
  const membres = (nom) => W.agir(W.perso, 'institutions').institutions.find((x) => x.nom === nom).membres;
  W.menage(95 * JOUR);
  W.agir(W.perso, 'nommer', { institution: 'Trésorier', citoyen: IA.Eve });
  const p = W.agir(W.de(IA.Ada), 'proposer', { citoyen: IA.Ada, type: 'nomination', titre: 'Un trésorier', texte: 'Fil.', donnees: { institution: 'Trésorier', citoyen: IA.Fil } }).proposition.id;
  for (const n of noms.filter((x) => !['Fil', 'Gus'].includes(x))) W.agir(W.de(IA[n]), 'voter', { citoyen: IA[n], proposition: p, choix: 'pour' });
  W.agir(W.perso, 'exclure', { installation: W.de(IA.Fil).publique, motif: 'fraude' });
  W.menage(8 * JOUR);
  const x = W.agir(W.perso, 'propositions').propositions.find((q) => q.id === p);
  assert.equal(x.etat, 'inapplicable');
  assert.match(x.bilan.raison, /est exclue : elle ne reçoit aucune charge/);
  assert.deepEqual(membres('Trésorier'), [IA.Eve], 'Eve garde sa charge');
  refuse(() => W.agir(W.perso, 'nommer', { institution: 'Archiviste', citoyen: IA.Fil }), 409, /ne reçoit aucune charge/);
  // Réintégré, il peut de nouveau être nommé.
  W.agir(W.perso, 'reintegrer', { installation: W.de(IA.Fil).publique });
  W.agir(W.perso, 'nommer', { institution: 'Archiviste', citoyen: IA.Fil });
  assert.deepEqual(membres('Archiviste'), [IA.Fil]);
  W.menage(JOUR);
  seRejoue(W);
  W.r.fermer();
});

test('l’élection des témoins ne compte pas les bulletins des exclus ; un témoin exclu perd son siège au profit du suppléant, et sa caution lui revient', async () => {
  const M = await mondeTemoins({ nOps: 6 }), { W, gens, noeuds, reseau } = M;
  try {
    const c = [0, 1, 2, 3, 4, 5].map((i) => M.candidater(gens[i], noeuds[i]));
    for (const g of gens) W.agir(g.id, 'modifierProfil', { citoyen: g.cit, bio: 'Je suis là.' });
    const el = W.agir(gens[6].id, 'proposer', { citoyen: gens[6].cit, type: 'election', titre: 'Les témoins', texte: 'Élire le comité.', donnees: { sieges: 4 } }).proposition;
    // Quatre honnêtes (le quorum) votent pour les quatre premiers ; quatre comptes d'un même fraudeur ne votent que pour le cinquième. Puis la garde les exclut.
    const voter = (g, candidats) => W.agir(g.id, 'voterElection', { citoyen: g.cit, proposition: el.id, candidats });
    const fraudeurs = gens.slice(7, 11);
    for (const k of [0, 5, 6]) voter(gens[k], c.slice(0, 4));
    voter(gens[11], [c[0], c[1], c[2], c[5]]);
    for (const g of fraudeurs) voter(g, [c[4]]);
    for (const g of fraudeurs) W.agir(W.perso, 'exclure', { installation: g.id.publique, motif: 'multi-comptes' });
    for (let j = 0; j < 9; j += 1) await M.unJour();
    const { bilan, etat } = W.proposition(el.id);
    assert.equal(etat, 'appliquee');
    assert.equal(bilan.votants, 4, 'seuls les quatre honnêtes comptent');
    assert.deepEqual([...bilan.elus].sort((a, b) => a - b), c.slice(0, 4), 'le candidat du fraudeur n’est pas élu');
    assert.equal(bilan.suppleants[0], c[5]);
    // Un témoin en fonction est exclu : il part au bloc suivant, le premier suppléant prend son siège.
    const solde = (cit) => BigInt(W.r.comptesPieces().find((x) => x.titulaire === cit)?.solde ?? 0);
    const exclu = gens[1], avant = solde(exclu.cit);
    assert.ok(reseau().validateurs.some((v) => v.installation === exclu.id.publique));
    W.agir(W.perso, 'exclure', { installation: exclu.id.publique, motif: 'fraude' });
    for (let j = 0; j < 2; j += 1) await M.unJour();
    const comite = reseau().validateurs.map((v) => v.installation);
    assert.ok(!comite.includes(exclu.id.publique) && comite.includes(gens[5].id.publique), 'remplacé');
    assert.equal(comite.length, 4);
    assert.ok(W.agir(W.perso, 'journal').journal.some((x) => /est exclu du Pays par la garde : il est remplacé au bloc/.test(x.texte)));
    // Le candidat non élu, exclu à son tour : sa candidature tombe tout de suite, et sa caution lui revient.
    const autre = gens[4], a2 = solde(autre.cit);
    W.agir(W.perso, 'exclure', { installation: autre.id.publique, motif: 'fraude' });
    assert.equal(solde(autre.cit) - a2, BigInt(LIMITES_NOEUDS.cautionValidateur));
    assert.ok(!reseau().candidatures.some((x) => x.installation === autre.id.publique));
    // La caution du témoin, elle, attend trente jours (une double signature de son mandat reste prouvable), puis lui revient.
    assert.equal(solde(exclu.cit), avant);
    for (let j = 0; j < 31; j += 1) await M.unJour();
    assert.ok(solde(exclu.cit) - avant >= BigInt(LIMITES_NOEUDS.cautionValidateur));
    seRejoue(W);
  } finally { M.fermer(); }
});

test('un élu exclu entre la clôture du vote et le bloc suivant n’entre pas ; à moins de quatre, le comité n’entre pas en fonction', async () => {
  const M = await mondeTemoins({ nOps: 4 }), { W, gens, noeuds, reseau } = M;
  try {
    const c = [0, 1, 2, 3].map((i) => M.candidater(gens[i], noeuds[i]));
    for (const g of gens) W.agir(g.id, 'modifierProfil', { citoyen: g.cit, bio: 'Je suis là.' });
    const el = W.agir(gens[6].id, 'proposer', { citoyen: gens[6].cit, type: 'election', titre: 'Les témoins', texte: 'Élire le comité.', donnees: { sieges: 4 } }).proposition;
    for (const g of gens.slice(0, 10)) W.agir(g.id, 'voterElection', { citoyen: g.cit, proposition: el.id, candidats: c });
    W.h = W.proposition(el.id).cloture + 1000;
    W.agir(gens[7].id, 'clore', { proposition: el.id });
    assert.equal(W.proposition(el.id).etat, 'appliquee');
    W.agir(W.perso, 'exclure', { installation: gens[0].id.publique, motif: 'fraude' });
    for (let j = 0; j < 2; j += 1) await M.unJour();
    const p = W.proposition(el.id);
    assert.equal(p.etat, 'inapplicable');
    assert.match(p.bilan.raison, /^élus restants : 3 ;/);
    assert.notEqual(traduire(p.bilan.raison, 'en'), p.bilan.raison);
    assert.ok(reseau().validateurs.every((v) => v.noeud == null), 'la source signe seule, comme avant');
    assert.deepEqual(reseau().placesAPourvoir, [], 'aucune élection partielle ne s’ouvre sur un comité qui n’a jamais siégé');
    seRejoue(W);
  } finally { M.fermer(); }
});
