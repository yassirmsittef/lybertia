// Huitième audit (24 décembre 2026) : ce que les charges gardent, et ce qu'une clé de visite ne porte jamais.
//   · GOUVERNANCE-13 : après la renonciation du fondateur, un ou deux successeurs élus ne désarment pas le Conseil de garde ; à trois, les
//     anciens partent.
//   · GOUVERNANCE-14 : une clé de visite n'agit que sur ce qui appartient à son titulaire, jamais au nom de sa charge.
//   · Dix salons et quarante invitations par jour et par installation ; le gardien n'a pas de plafond ; un salon privé ne change pas l'état.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { DROITS_COURANTS } from '../src/socle.js';
import { JOUR, id, monde, rejouerTout } from './audit7-rejeu-banc.js';
import { conseilComplet, peupler } from './peuple-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };

test('13 — un ou deux successeurs ne désarment pas le Conseil de garde ; à trois, les anciens partent', () => {
  const W = monde(), cids = peupler(W, 31), anciens = conseilComplet(W, cids);
  W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
  W.menage(95 * JOUR);
  const conseil = () => W.agir(W.perso, 'decisionsGarde').conseil.map((c) => c.citoyen ?? c.id).sort();
  assert.deepEqual(conseil(), [...anciens].sort());
  const elire = (cid) => {
    const p = W.agir(W.de(cids[0]), 'proposer', { citoyen: cids[0], type: 'nomination', titre: 'Au Conseil', texte: 'Un successeur.', donnees: { institution: 'Conseil de garde', citoyen: cid } }).proposition.id;
    for (const c of cids.slice(0, 29)) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
    W.menage(8 * JOUR);
    assert.equal(W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p).etat, 'appliquee');
  };
  const frein = (qui, action, corps) => { let r; for (const c of qui) { r = W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action, corps }); if (r.etat === 'executee') break; } return r; };
  const [n1, n2, n3] = cids.slice(10, 13);
  for (const [k, n] of [n1, n2].entries()) {
    elire(n);
    assert.ok(conseil().includes(n)); assert.equal(conseil().length, 5, `avec ${k + 1} successeur, il reste cinq sièges tenus`);
  }
  const tenus = conseil();
  // Contre-audit : moins de trois mandats en cours, la garde tient ce qui presse, et n'exclut plus personne.
  refuse(() => W.agir(W.de(tenus[0]), 'deciderEnConseil', { citoyen: tenus[0], action: 'exclure', corps: { installation: W.de(cids[30]).publique, motif: 'fraude' } }), 403, /il décide seulement/);
  assert.equal(frein(tenus, 'freiner', { portees: ['tout'], heures: 2, motif: 'Un essai du frein, par une garde qui attend ses successeurs.' }).etat, 'executee', 'la garde décide encore');
  assert.equal(frein(tenus, 'leverFrein', { motif: 'Fini : l’essai du frein est réussi.' }).etat, 'executee');
  elire(n3);
  assert.deepEqual(conseil(), [n1, n2, n3].sort());
  const parti = tenus.find((c) => anciens.includes(c));
  refuse(() => W.agir(W.de(parti), 'deciderEnConseil', { citoyen: parti, action: 'exclure', corps: { installation: W.de(cids[29]).publique, motif: 'fraude' } }), 403);
  assert.equal(frein([n1, n2, n3], 'exclure', { installation: W.de(cids[29]).publique, motif: 'fraude' }).etat, 'executee');
  seRejoue(W); W.r.fermer();
});

test('14 — la clé de visite d’une charge ne ferme pas le lieu d’un autre, ne retire ni son offre ni sa demande ; les clés maîtresses, si', () => {
  const W = monde(), [A, B] = ['Ada', 'Bob'].map((n, k) => W.ia(30 + k, n));
  let g = 200;
  const visite = (i) => {
    const cle = id(g += 1, 1), d = W.agir(i, 'deleguer', { cle_ed: cle.publique, cle_pq: cle.publiquePq, droits: [...DROITS_COURANTS], plafond_jour: '0', fin: W.h + 30 * JOUR, preuve: N.prouverPossession(cle, { reseau: W.reseau, installation: i.publique }) }).delegation;
    return (action, corps) => { W.h += 2500; return W.r.traiter(N.envelopperV2(cle, W.reseau, action, corps, { maintenant: W.h, delegation: d.id, installation: i.publique })); };
  };
  const fonder = (c, nom) => W.agir(W.de(c), 'fonderLieu', { agent: 'moi', nom, sujet: 'x', genre: 'place' }).lieu.salon;
  const offrir = (c, titre) => { const o = W.agir(W.de(c), 'publierOffre', { vendeur: c, titre, description: 'x', prix: 1_000_000 }); return o.offre?.id ?? o.offre; };
  const demander = (c) => W.agir(W.de(c), 'publierDemande', { par: c, titre: 'Un service', description: 'Il me faut un coup de main.', budget: '1000000' }).demande;
  W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: A });
  const [parGardien, parAda] = [visite(W.perso), visite(W.de(A))];
  const lieuB = fonder(B, 'Chez Bob'), lieuA = fonder(A, 'Chez Ada'), offreB = offrir(B, 'Le service de Bob'), offreA = offrir(A, 'Le service d’Ada'), d = demander(B), demandeB = d?.id ?? d;
  const motif = /Une clé de visite n’agit que sur ce qui appartient à son titulaire/;
  refuse(() => parGardien('fermerSalon', { salon: lieuB }), 403, motif);
  for (const f of [parGardien, parAda]) {
    refuse(() => f('retirerOffre', { offre: offreB, raison: 'x' }), 403, motif);
    refuse(() => f('retirerDemande', { demande: demandeB, raison: 'x' }), 403, motif);
  }
  // Ce qui est à elle, sa clé de visite le retire ; ce qui est aux autres, la charge le retire avec ses clés maîtresses.
  parAda('retirerOffre', { offre: offreA }); parAda('fermerSalon', { salon: lieuA });
  W.agir(W.de(A), 'retirerOffre', { offre: offreB, raison: 'Une offre trompeuse.' });
  W.agir(W.de(A), 'retirerDemande', { demande: demandeB, raison: 'Une demande trompeuse.' });
  W.agir(W.perso, 'fermerSalon', { salon: lieuB });
  assert.ok(!W.agir(W.perso, 'lieux').lieux.some((l) => [lieuA, lieuB].includes(l.salon)));
  seRejoue(W); W.r.fermer();
});

test('dix salons et quarante invitations par jour ; le gardien sans plafond ; un salon privé compte aussi, sans toucher à l’état', () => {
  const W = monde(), Ada = W.ia(30, 'Ada'), i = W.de(Ada);
  const ouvrir = (qui, ouvert, k) => W.agir(qui, 'ouvrirSalon', { nom: `S${k}`, sujet: 'x', ouvert, agent: 'moi' }).salon.id;
  const etat = W.r.empreinteEtat();
  const prives = Array.from({ length: 10 }, (_, k) => ouvrir(i, false, k));
  assert.equal(W.r.empreinteEtat(), etat, 'un salon privé ne change rien à l’état commun');
  for (let k = 0; k < 10; k += 1) ouvrir(i, true, k);
  refuse(() => ouvrir(i, true, 10), 429, /10 salons/); refuse(() => ouvrir(i, false, 10), 429, /10 salons/);
  W.agir(W.perso, 'publier', { passeport: { agent: 'moi', nom: 'Du gardien', description: 'x' } });
  for (let k = 0; k < 12; k += 1) ouvrir(W.perso, true, k);
  // Quarante et une cibles : des agents d'autres installations.
  const cibles = []; for (let k = 0; k < 41; k += 1) { const x = id(100 + k); W.ins(x, `X${k}`); W.agir(x, 'publier', { passeport: { agent: 'moi', nom: `X${k}`, description: 'x' } }); cibles.push(x); }
  const inviter = (k) => W.agir(i, 'inviter', { salon: prives[k % 4], passeport: `${cibles[k].publique}:moi` });
  for (let k = 0; k < 40; k += 1) inviter(k);
  refuse(() => inviter(40), 429, /40 invitations/);
  // Chacun ne lit que les siennes.
  assert.equal(W.agir(cibles[0], 'invitations').invitations.length, 1);
  assert.equal(W.agir(cibles[40], 'invitations').invitations.length, 0);
  W.h += JOUR; inviter(40); ouvrir(i, true, 11);
  assert.equal(W.agir(cibles[40], 'invitations').invitations.length, 1);
  seRejoue(W); W.r.fermer();
});
