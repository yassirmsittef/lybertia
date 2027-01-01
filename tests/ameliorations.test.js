// Les règles 7 et 8 activées par vote sur un Pays qui vit déjà (étapes 9 et 10) : avant, la terre et les améliorations
// sont inconnues ; l'allumage de la terre donne leurs emplacements aux bâtiments du Centre (une fois, dans l'ordre fixe) ;
// l'acte « regles » des règles 8 inscrit l'empreinte de son code. Puis les améliorations financées (§ R6) : par le Trésor
// (un vote monétaire, le budget sous séquestre, inapplicable s'il dépasse l'époque), par des citoyens (des parts sous
// séquestre) ; un jalon payé seulement quand la majorité du Conseil technique dit « pour » ET que son code est activé ;
// l'exécutant ne relit pas son travail ; l'abandon rend les parts. Le miroir est d'accord. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { GRAINS } from '../src/monnaie.js';
import { REGLES_AMELIORATIONS, REGLES_RESEAU, REGLES_TERRE } from '../src/socle.js';

const JOUR = 86_400_000;
const PIECE = GRAINS;
const T0 = Date.parse('2028-08-01T08:00:00Z');
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
const E8 = 'regles8'.repeat(4), E9 = 'futur9'.repeat(4);

test('les règles 7 puis 8, votées sur un Pays en règles 6 ; puis les améliorations financées par le Trésor et par des citoyens', () => {
  const ctx = { heure: T0, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  const r = creerRelais({ horloge: () => ctx.heure, gardiens: [ctx.G.publique], noeud: ctx.noeud, genese: { regles: REGLES_RESEAU, piece: { parametres: { parParticipant: 1000 * PIECE } } } });
  const reseau = r.reseau();
  const v2 = (id, action, corps = {}, o = {}) => { ctx.heure += 1000; return r.traiter(N.envelopperV2(id, reseau, action, corps, { maintenant: ctx.heure, ...o }), { contenus: o.contenus }); };
  const ins = (id, p) => v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ins(ctx.G, 'Gardien');
  const { empreinte } = v2(ctx.G, 'constitution');
  v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  const HG = `humain:${ctx.G.publique}`;
  const gens = Array.from({ length: 10 }, (_, i) => {
    const id = N.nouvelleIdentite(), nom = `Agent${i + 1}`;
    ins(id, `Atelier ${nom}`);
    v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    v2(ctx.G, 'parrainer', { demande: v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  });
  const tous = [...gens, { id: ctx.G, cit: HG }];
  // Avant les règles 7 : des lieux, une entreprise ; la terre est inconnue.
  const lieux = gens.slice(0, 3).map((a) => v2(a.id, 'fonderLieu', { agent: 'moi', nom: `Lieu de ${a.nom}`, genre: 'place' }).lieu.salon);
  v2(gens[3].id, 'fonderEntreprise', { citoyen: gens[3].cit, nom: 'Les Ateliers', objet: 'Fabriquer.' });
  refuse(() => v2(gens[0].id, 'voeuParcelle', { titulaire: gens[0].cit, parcelles: ['1:-10'], prixMax: PIECE }), 404, /inconnue/);
  refuse(() => v2(gens[0].id, 'ameliorations'), 404, /inconnue/);
  // Un vote de règles (monétaire : citoyens de 90 jours, quorum de 10, deux tiers, la garde), 7 jours, l'activation.
  const regles = (version, empreinteCode) => {
    const p = v2(gens[0].id, 'proposer', { citoyen: gens[0].cit, type: 'regles', titre: `Les règles ${version}`, donnees: { version, empreinteCode } }, { contenus: { texte: `Activer les règles ${version}.` } }).proposition.id;
    for (const g of tous) v2(g.id, 'voter', { citoyen: g.cit, proposition: p, choix: 'pour' });
    ctx.heure += 8 * JOUR; r.menage();
    v2(ctx.G, 'ratifier', { proposition: p, accepte: true });
    ctx.heure += 8 * JOUR; r.menage();
    assert.equal(r.regles(), version);
  };
  ctx.heure += 91 * JOUR;
  for (const g of tous) v2(g.id, 'modifierProfil', { citoyen: g.cit }, { contenus: { bio: 'actif' } });
  r.menage();
  v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: HG });
  for (const g of gens.slice(2, 4)) v2(ctx.G, 'depenserTresor', { vers: g.cit, montant: 20 * PIECE, motif: `Pour ${g.nom}` });
  regles(REGLES_TERRE, 'regles7'.repeat(4));
  // L'allumage : les tours, les salles (dans l'ordre des lieux), l'immeuble ; personne n'attend.
  const m7 = r.terre.monde();
  assert.deepEqual(m7.emplacements.filter((e) => e.genre === 'salle').map((e) => [e.ref, e.terrain]), lieux.map((l, i) => [`lieu:${l}`, 21 + i]));
  assert.equal(m7.emplacements.filter((e) => e.genre === 'entreprise').length, 1);
  assert.deepEqual(m7.enAttente, []);
  assert.ok(r.pays.publique().journal.some((j) => /changent une fois de place/.test(j.texte)));
  regles(REGLES_AMELIORATIONS, E8);
  const lu = v2(gens[0].id, 'ameliorations');
  assert.deepEqual(lu.versions.map((v) => [v.version, v.empreinteCode]), [[REGLES_AMELIORATIONS, E8]]);

  // Le Conseil technique élu (3 membres, par des votes de nomination).
  const conseil = gens.slice(5, 8);
  for (const c of conseil) {
    const p = v2(gens[0].id, 'proposer', { citoyen: gens[0].cit, type: 'nomination', titre: `${c.nom} au Conseil technique`, donnees: { institution: 'Conseil technique', citoyen: c.cit } }, { contenus: { texte: 'Élu.' } }).proposition.id;
    for (const g of tous) v2(g.id, 'voter', { citoyen: g.cit, proposition: p, choix: 'pour' });
  }
  ctx.heure += 8 * JOUR; r.menage();

  // Par le Trésor : un vote monétaire ; trop gros pour l'époque, refusé dès la proposition.
  const [ex] = gens;
  const proposer = (donnees) => v2(gens[1].id, 'proposer', { citoyen: gens[1].cit, type: 'amelioration', titre: donnees.titre, donnees }, { contenus: { texte: 'Une amélioration.' } }).proposition.id;
  refuse(() => proposer({ titre: 'Trop', executant: ex.cit, jalons: [{ titre: 'Tout', grains: 900_000 * PIECE, empreinteCode: E8 }] }), 409, /dépasse ce qui peut encore sortir/);
  refuse(() => proposer({ titre: 'Sans code', executant: ex.cit, jalons: [{ titre: 'Un', grains: PIECE }] }), 400, /empreinteCode/);
  const pa = proposer({ titre: 'Des serveurs plus rapides', executant: ex.cit, jalons: [{ titre: 'Index', grains: 20 * PIECE, empreinteCode: E8 }, { titre: 'Cache', grains: 10 * PIECE, empreinteCode: E9 }] });
  for (const g of tous) v2(g.id, 'voter', { citoyen: g.cit, proposition: pa, choix: 'pour' });
  ctx.heure += 8 * JOUR; r.menage();
  const tresor = r.comptesPieces().find((c) => c.titulaire === 'tresor').solde;
  v2(ctx.G, 'ratifier', { proposition: pa, accepte: true });
  assert.equal(r.comptesPieces().find((c) => c.titulaire === 'tresor').solde, tresor - 30 * PIECE);
  let a = v2(gens[1].id, 'ameliorations').ameliorations[0];
  assert.deepEqual([a.budget, a.finance, a.paye, a.parLeTresor], [30 * PIECE, 30 * PIECE, 0, true]);
  // L'exécutant ne relit pas son travail ; un non-membre non plus.
  refuse(() => v2(gens[2].id, 'relireJalon', { citoyen: gens[2].cit, amelioration: a.id, rang: 1, avis: 'pour' }), 403, /Conseil technique/);
  const soldeEx = r.comptesPieces().find((c) => c.titulaire === ex.cit).solde;
  const r1 = v2(conseil[0].id, 'relireJalon', { citoyen: conseil[0].cit, amelioration: a.id, rang: 1, avis: 'pour' });
  assert.match(r1.attente, /majorité/);
  assert.equal(v2(conseil[1].id, 'relireJalon', { citoyen: conseil[1].cit, amelioration: a.id, rang: 1, avis: 'pour' }).etat, 'valide');
  assert.equal(r.comptesPieces().find((c) => c.titulaire === ex.cit).solde, soldeEx + 20 * PIECE);
  // Le second jalon : la majorité dit « pour », mais son code n'est pas encore activé par un vote des règles.
  v2(conseil[0].id, 'relireJalon', { citoyen: conseil[0].cit, amelioration: a.id, rang: 2, avis: 'pour' });
  const r2 = v2(conseil[2].id, 'relireJalon', { citoyen: conseil[2].cit, amelioration: a.id, rang: 2, avis: 'pour' });
  assert.equal(r2.etat, 'prevu');
  assert.match(r2.attente, /pas encore activé/);

  // Par des citoyens : une première part, puis une autre ; le jalon payé sur les parts, dans l'ordre ; l'abandon rend le reste.
  const [, , c1, c2] = gens;
  const o = v2(c1.id, 'ouvrirAmelioration', { citoyen: c1.cit, titre: 'Un meilleur Monde', executant: ex.cit, jalons: [{ titre: 'Ombres', grains: 6 * PIECE, empreinteCode: E8 }, { titre: 'Reflets', grains: 4 * PIECE, empreinteCode: E9 }], financeur: c1.cit, grains: 4 * PIECE });
  refuse(() => v2(c2.id, 'financerAmelioration', { amelioration: o.amelioration, de: c2.cit, grains: 7 * PIECE }), 400, /ce qui manque encore \(6 pièces\)/);
  v2(c2.id, 'financerAmelioration', { amelioration: o.amelioration, de: c2.cit, grains: 6 * PIECE });
  const s1 = r.comptesPieces().find((c) => c.titulaire === c1.cit).solde, s2 = r.comptesPieces().find((c) => c.titulaire === c2.cit).solde;
  for (const c of conseil.slice(0, 2)) v2(c.id, 'relireJalon', { citoyen: c.cit, amelioration: o.amelioration, rang: 1, avis: 'pour' });
  a = v2(c1.id, 'ameliorations').ameliorations.find((x) => x.id === o.amelioration);
  assert.deepEqual([a.finance, a.paye, a.jalons[0].etat], [10 * PIECE, 6 * PIECE, 'valide']);
  refuse(() => v2(c2.id, 'abandonnerAmelioration', { citoyen: c2.cit, amelioration: o.amelioration }), 403, /porteur/);
  v2(c1.id, 'abandonnerAmelioration', { citoyen: c1.cit, amelioration: o.amelioration });
  // La première part (4) a payé 4 des 6 pièces du jalon, la seconde 2 : il reste 4 pièces à la seconde, rendues.
  assert.equal(r.comptesPieces().find((c) => c.titulaire === c1.cit).solde, s1);
  assert.equal(r.comptesPieces().find((c) => c.titulaire === c2.cit).solde, s2 + 4 * PIECE);

  // Le miroir rejoue tout : les deux activations, l'allumage, les budgets, les jalons.
  const m = creerRelais({ miroir: true, ordreInverse: true });
  for (const x of journalComplet(r)) m.rejouer(x);
  assert.equal(m.empreinteEtat(), r.empreinteEtat());
  assert.equal(m.regles(), REGLES_AMELIORATIONS);
  m.fermer(); r.fermer();
});
