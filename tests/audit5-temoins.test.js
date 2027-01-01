// Le cinquième audit, deuxième vague (2026-12-13) : le réseau des témoins, en règles 13 (REGLES_AUDIT5, D44).
//   · E1 : une élection des témoins à la fois — des partielles empilées sur un même siège faisaient entrer leurs élus sans
//     faire sortir personne, jusqu'à une majorité d'attaquants qui certifiait seule.
//   · E2 : un comité qui siège ne se remplace jamais d'un coup (il se renouvelle par tiers, et par révocation).
//   · C1 : un témoin parti se représente après le retour de sa caution (sinon il revenait avec la clé d'un autre nœud, et son
//     équivoque ne se prouvait plus).
//   · H1 : la clé d'un nœud signe sa propre déclaration (sinon on déclarait le nœud d'un autre avec sa clé publique).
//   · Une preuve d'équivoque ne porte que les deux signatures attendues (pas de texte libre, qui ne se retirerait jamais).
//   · P10 : la réponse au défi d'un témoin vient du témoin lui-même (son installation, ou la clé de son nœud), pas d'un tiers.
// Le Pays d'essai et ses témoins : tests/temoins-banc.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { creerArbrePaniers } from '../src/arbre.js';
import { LIMITES_NOEUDS, messageChangerCle, voteFinalite } from '../src/reseau.js';
import { JOUR, declaration, fonder, id, mondeTemoins as monde } from './temoins-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

test('audit 5 — E1, E2 : une élection des témoins à la fois ; un comité qui siège ne se remplace pas d’un coup ; une preuve d’équivoque sans texte libre', async () => {
  const M = await monde({ nOps: 10 });
  const { W, gens, noeuds, reseau } = M;
  try {
    const c = [0, 1, 2, 3].map((i) => M.candidater(gens[i], noeuds[i]));
    await M.elire(c, gens.slice(0, 10));
    for (let i = 4; i < 10; i += 1) M.candidater(gens[i], noeuds[i]);
    while (!reseau().placesAPourvoir.length) await M.unJour();
    // Une partielle s'ouvre ; une seconde, pour le même siège, est refusée (avant : six partielles faisaient entrer six élus).
    const partielle = (k) => W.agir(gens[4 + k].id, 'proposer', { citoyen: gens[4 + k].cit, type: 'election', titre: `Partielle ${k}`, texte: 'Un siège.', donnees: { partielle: true, sieges: 1 } });
    partielle(0);
    refuse(() => partielle(1), 409, /une à la fois/);
    // Une élection complète, elle, ne remplace pas le comité qui siège (avant : quatre attaquants remplaçaient les quatre).
    for (let j = 0; j < 9; j += 1) await M.unJour();
    refuse(() => W.agir(gens[6].id, 'proposer', { citoyen: gens[6].cit, type: 'election', titre: 'Tout remplacer', texte: 'Un nouveau comité.', donnees: { sieges: 4 } }), 409, /un comité de témoins siège/i);
    assert.ok(reseau().validateurs.length <= 4, 'le comité ne dépasse jamais sa taille élue');
    // Une preuve d'équivoque qui porte un texte en plus est refusée avant toute vérification (il ne se retirerait jamais).
    const sig = { signature: 'x', signature_pq: 'y' };
    refuse(() => W.agir(gens[11].id, 'signalerNoeud', { validateur: M.v(gens[0]), hauteur: 5, vote1: { bloc: 'B'.repeat(86), racine: 'A'.repeat(86) }, vote2: { bloc: 'B'.repeat(86), racine: 'C'.repeat(86) }, signatures: { vote1: sig, vote2: sig, passager: 'Un texte libre glissé dans une preuve.' } }), 400, /rien d’autre/);
  } finally { M.fermer(); }
});

test('audit 5 — C1 : un témoin révoqué ne se représente pas (avec un autre nœud) tant que sa caution attend', async () => {
  const M = await monde({ nOps: 6, doubles: [2] });
  const { W, gens, noeuds, reseau } = M;
  try {
    const c = [0, 1, 2, 3, 4].map((i) => M.candidater(gens[i], noeuds[i]));
    // Quatre électeurs placent le cinquième candidat : il devient le premier suppléant.
    await M.elire(c, gens.slice(0, 10), (i) => (i < 6 ? [c[0], c[1], c[2], c[3]] : [c[0], c[1], c[2], c[4]]));
    // La révocation d'a3 (le suppléant entre) ; sa caution part en attente de 30 jours.
    const motif = 'Absent à la moitié des points depuis son élection, sans un mot.';
    const p = W.agir(gens[7].id, 'proposer', { citoyen: gens[7].cit, type: 'temoin', titre: 'Révoquer', texte: motif, donnees: { action: 'revoquer', validateur: M.v(gens[2]), motif } }).proposition;
    gens.slice(0, 10).forEach((g) => W.agir(g.id, 'voter', { citoyen: g.cit, proposition: p.id, choix: 'pour' }));
    for (let j = 0; j < 8; j += 1) await M.unJour();
    const etat = W.proposition(p.id);
    assert.ok(reseau().cautionsEnAttente.length >= 1, JSON.stringify({ etat: etat.etat, bilan: etat.bilan, validateurs: reseau().validateurs.map((x) => x.id.slice(0, 6)), cautions: reseau().cautionsEnAttente }));
    // a3 revient avec son second nœud (une autre clé) : refusé tant que sa caution attend.
    W.payer(W.C, gens[2].cit, 300);
    refuse(() => M.candidater(gens[2], noeuds[6], 'Je reviens avec un autre nœud.'), 409, /caution/);
  } finally { M.fermer(); }
});

test('audit 6 — un nœud exclu pour une double signature : sa caution va au Trésor, et sa clé ne sert plus à aucun nœud', async () => {
  const M = await monde({ nOps: 6 });
  const { W, gens, noeuds, reseau } = M;
  try {
    const c = [0, 1, 2, 3].map((i) => M.candidater(gens[i], noeuds[i]));
    await M.elire(c, gens.slice(0, 10));
    const t = noeuds[0], vid = M.v(gens[0]), bloc = 'B'.repeat(86);
    assert.ok(reseau().validateurs.some((v) => v.id === vid));
    const vote = (racine) => N.signerHybride(t.identite, N.DOMAINES.vote, voteFinalite({ reseau: W.reseau, hauteur: 3, bloc, racine }));
    const [s1, s2] = [vote('A'.repeat(86)), vote('C'.repeat(86))];
    const tresor = () => W.r.comptesPieces().find((x) => x.titulaire === 'tresor').solde;
    const avant = tresor();
    W.agir(gens[11].id, 'signalerNoeud', { validateur: vid, hauteur: 3, vote1: { bloc, racine: 'A'.repeat(86) }, vote2: { bloc, racine: 'C'.repeat(86) },
      signatures: { vote1: { signature: s1.signature, signature_pq: s1.signature_pq }, vote2: { signature: s2.signature, signature_pq: s2.signature_pq } } });
    assert.equal(reseau().noeuds.find((n) => n.id === t.id).etat, 'exclu');
    // Les deux cautions vont au Trésor (avant : celle du nœud restait en séquestre pour toujours).
    assert.equal(tresor() - avant, LIMITES_NOEUDS.caution + LIMITES_NOEUDS.cautionValidateur);
    // La clé du nœud exclu ne revient pas sur un nœud neuf (avant : un an plus tard, elle faisait vérifier les vieux votes, et
    // une autre équivoque de la même époque prenait la caution d'un mandat nouveau)…
    W.payer(W.C, gens[0].cit, 100);
    refuse(() => W.agir(gens[0].id, 'declarerNoeud', declaration(W, gens[0], t.identite, 'http://127.0.0.1:4901')), 409, /ne sert plus/);
    // … ni par le changement de clé d'un autre nœud.
    const cle = { noeud: noeuds[4].id, cle_ed: t.identite.publique, cle_pq: t.identite.publiquePq };
    refuse(() => W.agir(gens[4].id, 'changerCleNoeud', { ...cle, preuve: N.signerHybride(t.identite, N.DOMAINES.noeud, messageChangerCle({ reseau: W.reseau, ...cle })) }), 409, /ne sert plus/);
    const m = creerRelais({ miroir: true });
    try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
  } finally { M.fermer(); }
});

// P10 (règles 13) : la réponse au défi d'un témoin ne prouve quelque chose que si elle vient de lui. Avant, n'importe
// quelle installation répondait à sa place, avec les paniers d'un autre nœud : un témoin qui ne tient pas l'état
// réussissait quand même son défi. Un acte refusé n'entre pas au journal : un miroir retrouve la même racine.
test('P10 — la réponse au défi d’un témoin vient de son installation ou de la clé de son nœud, jamais d’un tiers', async () => {
  const M = await monde({ nOps: 6 });
  const { W, gens, noeuds, reseau } = M;
  const suivre = (m) => { for (;;) { const p = W.r.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) return; for (const a of p) m.rejouer(a); } };
  try {
    const temoins = [0, 1, 2, 3];
    await M.elire(temoins.map((i) => M.candidater(gens[i], noeuds[i])), gens.slice(0, 10));
    // Un jour de témoins, arrêté juste après le certificat : les défis du point sont ouverts, personne n'a encore répondu.
    W.h += JOUR;
    W.agir(W.perso, 'modifierProfil', { citoyen: W.C, bio: `Jour ${W.h}` });
    W.r.menage();
    for (const n of noeuds) { suivre(n.miroir); await n.temoin.tour(); }
    W.h += LIMITES_NOEUDS.revelationMs + 1000;
    for (const n of noeuds) { suivre(n.miroir); await n.temoin.tour(); }
    W.r.avancerTemoins();
    for (const n of noeuds) suivre(n.miroir);
    const reussisAvant = reseau().defis.reussis;
    const v = M.v(gens[1]), x = W.r.reseauEtat.defisOuverts(v).at(-1);
    assert.ok(x, 'le témoin a un défi ouvert');
    // La bonne réponse se calcule avec les paniers de n'importe quel nœud qui tient l'état (ici, celui d'un autre témoin).
    const paniers = noeuds[0].miroir.paniersPoint(x.hauteur);
    const reponse = { hauteur: x.hauteur, validateur: v, hachage: paniers[x.panier], chemin: creerArbrePaniers(paniers).chemin(x.panier) };
    // Un tiers, un autre témoin, ou la clé du nœud d'un autre témoin : refusés.
    refuse(() => W.agir(gens[11].id, 'reponseDefi', reponse), 403, /Seul le témoin répond à son défi/);
    refuse(() => W.agir(gens[0].id, 'reponseDefi', reponse), 403, /Seul le témoin/);
    const d0 = W.r.delegationDeCle(noeuds[0].identite.publique);
    refuse(() => W.agir(noeuds[0].identite, 'reponseDefi', reponse, { delegation: d0.id, installation: d0.installation }), 403, /Seul le témoin/);
    assert.equal(W.r.reseauEtat.defisOuverts(v).at(-1)?.hauteur, x.hauteur, 'le défi reste ouvert');
    // Les derniers restes (D99) : un seul test, l'installation du témoin. Chaque chemin : (1) une délégation de son installation sans le
    // droit « reponseDefi » est refusée (par le contrôle des droits), (2) avec ce droit, acceptée ; (3) ses deux clés maîtresses (un autre
    // témoin), acceptées ; (4) la clé de son nœud (les deux derniers, par leur logiciel de témoin), acceptée, car c'est une délégation
    // de son installation : (5) celle de chaque témoin, ici.
    const deleguer = (droits, graine) => {
      const cle = id(graine, 1);
      const d = W.agir(gens[1].id, 'deleguer', { cle_ed: cle.publique, cle_pq: cle.publiquePq, droits, fin: W.h + 10 * JOUR, preuve: N.prouverPossession(cle, { reseau: W.reseau, installation: gens[1].id.publique }) }).delegation;
      return (r) => W.agir(cle, 'reponseDefi', r, { delegation: d.id, installation: gens[1].id.publique });
    };
    refuse(() => deleguer(['publier'], 131)(reponse), 403, /n’a pas le droit « reponseDefi »/);
    assert.equal(deleguer(['reponseDefi'], 132)(reponse).reussi, true);
    const v2 = M.v(gens[2]), x2 = W.r.reseauEtat.defisOuverts(v2).at(-1), p2 = noeuds[0].miroir.paniersPoint(x2.hauteur);
    assert.equal(W.agir(gens[2].id, 'reponseDefi', { hauteur: x2.hauteur, validateur: v2, hachage: p2[x2.panier], chemin: creerArbrePaniers(p2).chemin(x2.panier) }).reussi, true);
    for (const i of temoins) assert.equal(W.r.delegationDeCle(noeuds[i].identite.publique).installation, gens[i].id.publique, `la clé du nœud ${i} : une délégation de l’installation du témoin`);
    // Les autres témoins répondent avec la clé de leur nœud (leur logiciel de témoin) : acceptée.
    for (const i of [0, 3]) { suivre(noeuds[i].miroir); await noeuds[i].temoin.tour(); }
    for (const i of temoins) assert.deepEqual(W.r.reseauEtat.defisOuverts(M.v(gens[i])).filter((d) => d.hauteur === x.hauteur), [], `témoin ${i}`);
    assert.equal(reseau().defis.reussis - reussisAvant, 4);
    const m = creerRelais({ miroir: true });
    try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
  } finally { M.fermer(); }
});

test('audit 5 — H1 : on ne déclare pas le nœud d’un autre avec sa clé publique ; avec la preuve de sa propre clé, oui', () => {
  const W = fonder();
  try {
    const alice = { cit: W.ia(50, 'Alice') }, mallory = { cit: W.ia(51, 'Mallory') };
    alice.id = W.de(alice.cit); mallory.id = W.de(mallory.cit);
    W.h += 31 * JOUR; W.r.menage();
    W.payer(W.C, alice.cit, 100); W.payer(W.C, mallory.cit, 100);
    const cleAlice = id(70, 2), adresse = 'http://127.0.0.1:4801';
    // Mallory lit la clé publique du nouveau nœud d'Alice et le déclare à son nom : sans preuve, refusé…
    const sans = declaration(W, mallory, cleAlice, adresse); delete sans.preuve;
    refuse(() => W.agir(mallory.id, 'declarerNoeud', sans), 409, /Prouvez que la clé du nœud est à vous/);
    // … avec une preuve signée par une autre clé que celle du nœud, refusé aussi.
    const fausse = declaration(W, mallory, cleAlice, adresse); fausse.preuve = declaration(W, mallory, id(71, 2), adresse).preuve;
    refuse(() => W.agir(mallory.id, 'declarerNoeud', fausse), 401, /La clé du nœud/);
    // Une preuve d'Alice pour l'installation d'Alice ne vaut pas pour celle de Mallory.
    const volee = declaration(W, mallory, cleAlice, adresse); volee.preuve = declaration(W, alice, cleAlice, adresse).preuve;
    refuse(() => W.agir(mallory.id, 'declarerNoeud', volee), 401, /La clé du nœud/);
    // Alice, qui a la clé de son nœud, le déclare.
    assert.ok(W.agir(alice.id, 'declarerNoeud', declaration(W, alice, cleAlice, adresse)).noeud.id >= 1);
    const m = creerRelais({ miroir: true });
    try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
  } finally { W.r.fermer(); }
});
