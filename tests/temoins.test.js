// Les témoins (SPECIFICATION-V2.md, § R2, R4, R5 ; étape 8, règles 6) : des nœuds déclarés, cautionnés, attestés, qui
// prouvent chaque point ; une élection (Phragmén) qui fait entrer un comité de 4 témoins deux blocs plus tard ; des points
// engagés puis révélés ; un certificat à 4 sur 4, puis à 3 sur 4 (un témoin absent) ; un litige quand deux témoins sur
// quatre ne retrouvent pas la racine ; des défis réussis, et un défi échoué par un témoin qui ne tient pas l'état ; un témoin
// qui signe deux votes différents à la même hauteur, démasqué et exclu ; un nœud qui décroche puis rattrape ; et un miroir
// neuf qui rejoue tout et retrouve la même racine. Tout en mémoire, à l'horloge d'essai : aucun hasard de clé ni de charge
// ne change le résultat. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { DOMAINES, signerHybride } from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { creerTemoin } from '../src/temoin.js';
import { GRAINS, verifierCertificat } from '../src/monnaie.js';
import { REGLES_AMELIORATIONS, REGLES_RESEAU } from '../src/socle.js';
import { LIMITES_NOEUDS, engagementEtat, equivoqueVotes, phragmen, seuilCertificat, seuilLitige, voteFinalite } from '../src/reseau.js';

const JOUR = 86_400_000;
const PIECE = GRAINS;
const T0 = Date.parse('2028-01-10T08:00:00Z');
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const refuseAsync = async (p, motif) => assert.rejects(p, (e) => { assert.match(e.message, motif); return true; });

test('Phragmén séquentiel : un tiers des votants obtient environ un tiers des sièges ; départage par ordre d’inscription', () => {
  const A = [1, 2, 3, 4, 5, 6], B = [7, 8, 9, 10, 11, 12];
  const bulletins = [...Array(20).fill(A), ...Array(10).fill(B)];
  const elus = phragmen(bulletins, [...A, ...B], 6);
  assert.equal(elus.filter((c) => A.includes(c)).length, 4);
  assert.equal(elus.filter((c) => B.includes(c)).length, 2);
  assert.deepEqual(elus, [1, 2, 7, 3, 4, 8]);
  // 21 sièges, 3 groupes de 10, 6 et 5 votants : 10, 6 et 5 sièges.
  const g = (de, n) => Array.from({ length: n }, (_, i) => de + i);
  const r = phragmen([...Array(10).fill(g(100, 21)), ...Array(6).fill(g(200, 21)), ...Array(5).fill(g(300, 21))], [...g(100, 21), ...g(200, 21), ...g(300, 21)], 21);
  assert.deepEqual([r.filter((c) => c < 200).length, r.filter((c) => c >= 200 && c < 300).length, r.filter((c) => c >= 300).length], [10, 6, 5]);
  // Un candidat sans soutien n'est jamais élu ; moins de candidats soutenus que de sièges : moins d'élus.
  assert.deepEqual(phragmen([[1], [1, 2]], [1, 2, 3], 3), [1, 2]);
  assert.deepEqual([seuilCertificat(4), seuilLitige(4), seuilCertificat(7), seuilLitige(7), seuilCertificat(21), seuilLitige(21)], [3, 2, 5, 3, 14, 8]);
});

// Un réseau d'essai né en règles 6 avec sa pièce ; un point par jour ; des nœuds sur 127.0.0.1 (option d'essai).
// regles : 8 pour les primes de veille (étape 10) ; 6 par défaut, comme avant.
function reseauEssai(regles = REGLES_RESEAU) {
  const ctx = { heure: T0, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [ctx.G.publique], noeud: ctx.noeud,
    genese: { regles, piece: { parametres: { parParticipant: 1000 * PIECE } }, reseauEssai: { pointMinutes: 1440, adressesLocales: true } } });
  ctx.reseau = ctx.relais.reseau();
  ctx.v2 = (id, action, corps = {}, o = {}) => { ctx.heure += 1000; return ctx.relais.traiter(N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...o }), { contenus: o.contenus }); };
  const ins = (id, p) => ctx.v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ins(ctx.G, 'Gardien');
  const { empreinte } = ctx.v2(ctx.G, 'constitution');
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  ctx.HG = `humain:${ctx.G.publique}`;
  ctx.gens = Array.from({ length: 10 }, (_, i) => {
    const id = N.nouvelleIdentite(), nom = `Agent${i + 1}`;
    ins(id, `Atelier ${nom}`);
    ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  });
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  for (const a of ctx.gens) ctx.v2(ctx.G, 'depenserTresor', { vers: a.cit, montant: 100 * PIECE, motif: `Pour ${a.nom}` });
  ctx.payer = (de, vers, grains) => {
    const adr = ctx.v2(de.id, 'adresse', { titulaire: vers.cit }).adresse;
    const d = ctx.v2(de.id, 'devis', { de: de.cit, vers: adr, grains });
    return ctx.v2(de.id, 'transferer', { de: de.cit, vers: adr, grains, frais: d.frais, sequence: d.sequence });
  };
  // Les opérateurs des 4 candidats (Agent1 à Agent4) reçoivent de quoi payer leurs deux cautions (20 + 200 pièces).
  const [a1, a2, a3, a4, , a6, a7, a8, a9, a10] = ctx.gens;
  for (const [de, vers] of [[a6, a1], [a7, a2], [a8, a3], [a9, a4]]) ctx.payer(de, vers, 98 * PIECE);
  for (const vers of [a1, a2, a3, a4]) ctx.payer(a10, vers, 24 * PIECE);
  // Rejouer chez un miroir tout ce qu'il n'a pas encore.
  ctx.suivre = (m) => { for (;;) { const p = ctx.relais.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) return; for (const a of p) m.rejouer(a); } };
  ctx.envoyer = async (corps) => ctx.relais.traiter(corps.enveloppe, { contenus: corps.contenus });
  return ctx;
}

test('le réseau des témoins, de la déclaration des nœuds au certificat, au litige et à l’équivoque', async () => {
  const ctx = reseauEssai();
  const [a1, a2, a3, a4, a5, a6, a7, a8] = ctx.gens;
  const operateurs = [a1, a2, a3, a4, a5];
  // ——— Cinq nœuds : chacun a sa graine de nœud, son miroir (qui garde ses paniers, sauf le 4ᵉ), son logiciel de témoin.
  const noeuds = operateurs.map((op, i) => {
    const identite = N.nouvelleIdentite(2);
    const miroir = creerRelais({ miroir: true, horloge: () => ctx.heure, garderPaniers: i !== 3 });
    ctx.suivre(miroir);
    return { op, identite, miroir, adresse: `http://127.0.0.1:${4501 + i}`, temoin: creerTemoin({ relais: miroir, identite, envoyer: ctx.envoyer, horloge: () => ctx.heure }) };
  });
  // Déclarer : l'opérateur, avec ses deux clés maîtresses ; pas avant 14 jours ; une adresse publique ou locale d'essai.
  refuse(() => ctx.v2(a1.id, 'declarerNoeud', { citoyen: a1.cit, adresse: 'https://192.168.1.2', cle_ed: noeuds[0].identite.publique, cle_pq: noeuds[0].identite.publiquePq }), 400, /Adresse du nœud/);
  refuse(() => ctx.v2(a1.id, 'declarerNoeud', { citoyen: a1.cit, adresse: 'https://xn--pays-xyz.ch', cle_ed: noeuds[0].identite.publique, cle_pq: noeuds[0].identite.publiquePq }), 400, /xn--/);
  refuse(() => ctx.v2(a1.id, 'declarerNoeud', { citoyen: a1.cit, adresse: noeuds[0].adresse, role: 'source', cle_ed: noeuds[0].identite.publique, cle_pq: noeuds[0].identite.publiquePq }), 403, /rôle « source »/);
  const soldeAvant = ctx.relais.comptesPieces().find((c) => c.titulaire === a1.cit).solde;
  for (const n of noeuds) {
    const r = ctx.v2(n.op.id, 'declarerNoeud', { citoyen: n.op.cit, adresse: n.adresse, cle_ed: n.identite.publique, cle_pq: n.identite.publiquePq, version: '1.0' });
    n.id = r.noeud.id;
    assert.equal(r.noeud.etat, 'declare');
    assert.match(r.noeud.defi, /^[A-Za-z0-9_-]{86}$/);
  }
  assert.equal(ctx.relais.comptesPieces().find((c) => c.titulaire === a1.cit).solde, soldeAvant - LIMITES_NOEUDS.caution);
  refuse(() => ctx.v2(a1.id, 'declarerNoeud', { citoyen: a1.cit, adresse: 'https://deux.exemple.ch', cle_ed: N.nouvelleIdentite(2).publique, cle_pq: N.nouvelleIdentite(2).publiquePq }), 429, /par jour/);
  // Prouver le domaine : 3 attestations de 3 autres installations qui ont lu le défi sur la fiche. La sienne ne compte pas.
  const etat = () => ctx.v2(a8.id, 'etatReseau');
  refuse(() => ctx.v2(a1.id, 'attesterNoeud', { noeud: noeuds[0].id, defi_lu: noeuds[0].id + 'x'.repeat(20), fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1' }), 403, /propre nœud/);
  for (const n of noeuds) {
    const defi = etat().noeuds.find((x) => x.id === n.id).defi;
    for (const t of [a6, a7, a8]) ctx.v2(t.id, 'attesterNoeud', { noeud: n.id, defi_lu: defi, fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1' });
  }
  assert.ok(etat().noeuds.every((n) => n.etat === 'prouve' && n.attestations === 3));

  // ——— Un point par jour : le bloc de point ne montre que l'engagement ; 2 minutes plus tard, la source révèle ; chaque
  // nœud prouve qu'il a la même racine. absents : les nœuds éteints ce jour-là.
  const synchroniser = () => { for (const n of noeuds) if (!n.eteint) ctx.suivre(n.miroir); };
  const tours = async (seulement = null) => { for (const n of noeuds) if (!n.eteint && (!seulement || seulement.includes(n))) await n.temoin.tour(); };
  const unJour = async ({ temoins = null, avant = null } = {}) => {
    ctx.heure += JOUR;
    ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: `Jour ${ctx.heure}` } });
    ctx.relais.menage();
    synchroniser();
    if (avant) await avant();
    await tours(temoins);                                // les témoins s'engagent
    synchroniser();
    ctx.heure += LIMITES_NOEUDS.revelationMs + 1000;
    await tours(temoins);                                // ils révèlent
    ctx.relais.avancerTemoins();                         // la source révèle (et certifie si elle le peut)
    synchroniser();
    await tours(temoins);                                // les preuves des nœuds, les réponses aux défis
    ctx.relais.avancerTemoins();
    synchroniser();
    return ctx.relais.reseauEtat.dernierPoint();
  };
  const p1 = await unJour();
  assert.equal(p1.etat, 'revele');
  const bloc = ctx.relais.bloc(p1.hauteur);
  assert.equal(bloc.entete.point, true);
  assert.equal(bloc.entete.etat, undefined);
  assert.equal(engagementEtat(p1.racine, p1.alea), bloc.entete.etat_engagement);
  assert.equal(p1.racine, noeuds[0].miroir.racinePoint(p1.hauteur));
  // (le premier bloc des règles 6, scellé au ménage du jour 31, était déjà un point : il est révélé et prouvé aussi)
  assert.ok(etat().noeuds.every((n) => n.etat === 'actif' && n.preuves >= 1), JSON.stringify(etat().noeuds));
  assert.equal(bloc.definitif, 'signé par l’opérateur');
  // Phase 0 : pas encore d'élection (il faut 4 candidats éligibles, donc 14 jours de nœud actif).
  refuse(() => ctx.v2(a8.id, 'proposer', { citoyen: a8.cit, type: 'election', titre: 'Les témoins', donnees: { sieges: 4 } }, { contenus: { texte: 'Élire.' } }), 409, /4 candidats éligibles/);
  assert.equal(etat().phase, 0);

  // ——— Un nœud qui décroche (le 5ᵉ) : 3 jours sans suivre, il devient muet ; il rattrape tout, puis prouve de nouveau.
  const preuvesAvant = etat().noeuds.find((n) => n.id === noeuds[4].id).preuves;
  noeuds[4].eteint = true;
  for (let i = 0; i < 3; i += 1) await unJour();
  assert.equal(etat().noeuds.find((n) => n.id === noeuds[4].id).etat, 'muet');
  noeuds[4].eteint = false;
  ctx.suivre(noeuds[4].miroir);
  assert.equal(noeuds[4].miroir.empreinteEtat(), ctx.relais.empreinteEtat());
  await unJour();
  const n5 = etat().noeuds.find((n) => n.id === noeuds[4].id);
  assert.equal(n5.etat, 'actif');
  assert.equal(n5.preuves, preuvesAvant + 1);           // les 3 points manqués restent des absences
  for (let i = 0; i < 11; i += 1) await unJour();

  // ——— Les candidatures (caution de 200 pièces), puis l'élection.
  refuse(() => ctx.v2(a5.id, 'candidaterValidateur', { citoyen: a5.cit, noeud: noeuds[4].id, engagement: 'Je tiens mon nœud.' }), 409, /actif depuis moins de 14 jours|95 %/);
  for (const n of noeuds.slice(0, 4)) ctx.v2(n.op.id, 'candidaterValidateur', { citoyen: n.op.cit, noeud: n.id, engagement: 'Je rejoue tout, je signe une seule racine par point.' });
  refuse(() => ctx.v2(a1.id, 'candidaterValidateur', { citoyen: a1.cit, noeud: noeuds[0].id, engagement: 'Encore.' }), 409, /Une candidature par installation/);
  const candidats = ctx.v2(a8.id, 'etatReseau').candidatures.map((c) => c.id);
  assert.equal(candidats.length, 4);
  const pe = ctx.v2(a8.id, 'proposer', { citoyen: a8.cit, type: 'election', titre: 'Les premiers témoins', donnees: { sieges: 4 } }, { contenus: { texte: 'Élire le premier comité.' } }).proposition;
  assert.deepEqual([pe.donnees.sieges, pe.donnees.candidats, pe.donnees.quorum], [4, candidats, 3]);
  refuse(() => ctx.v2(a6.id, 'voterElection', { citoyen: a6.cit, proposition: pe.id, candidats: [candidats[0], candidats[0], candidats[0]] }), 400, /deux fois/);
  refuse(() => ctx.v2(a6.id, 'voterElection', { citoyen: a6.cit, proposition: pe.id, candidats: [candidats[1], candidats[0]] }), 400, /ordre croissant/);
  refuse(() => ctx.v2(a6.id, 'voter', { citoyen: a6.cit, proposition: pe.id, choix: 'pour' }), 409, /liste de candidats/);
  for (const v of [a6, a7, a8, ...ctx.gens.slice(8)]) ctx.v2(v.id, 'voterElection', { citoyen: v.cit, proposition: pe.id, candidats });
  // Le vote dure 7 jours ; les nœuds continuent de prouver. La clôture inscrit le comité ; il entre en fonction après le
  // bloc suivant (le point de ce jour-là a encore la source pour seul validateur).
  for (let i = 0; i < 6; i += 1) await unJour();
  assert.equal(etat().phase, 0);
  for (let i = 0; i < 4 && etat().phase === 0; i += 1) await unJour();
  const close = ctx.v2(a8.id, 'propositions').propositions.find((p) => p.id === pe.id);
  assert.equal(close.etat, 'appliquee', JSON.stringify(close.bilan));
  assert.equal(close.bilan.elus.length, 4);
  const e1 = etat();
  assert.equal(e1.phase, 1);
  assert.deepEqual(e1.validateurs.map((v) => v.noeud).sort(), noeuds.slice(0, 4).map((n) => n.id).sort());
  assert.ok(!e1.validateurs.some((v) => v.id === 'source'));
  // ——— Phase 1, premier point : les 4 témoins s'engagent, révèlent ; la source révèle ; certificat à 4 sur 4.
  const q1 = await unJour();
  assert.equal(q1.etat, 'certifie', JSON.stringify(q1));
  const c1 = ctx.relais.certificat(q1.hauteur);
  assert.equal(c1.signatures.length, 4);
  const b1 = ctx.relais.bloc(q1.hauteur);
  assert.equal(b1.definitif, 'certifié par 4 témoins');
  // Le certificat se vérifie seul, avec les clés des témoins (celles de leurs nœuds).
  const vals = JSON.parse(q1.validateurs).map((id) => { const n = noeuds.find((x) => x.op.id.publique === id); return { id, cle_ed: n.identite.publique, cle_pq: n.identite.publiquePq }; });
  assert.equal(verifierCertificat({ certificat: c1, entete: b1.entete, empreinte: b1.empreinte, validateurs: vals }), true);
  assert.ok(etat().heureTemoin >= q1.le && etat().heureTemoin <= q1.le + LIMITES_NOEUDS.revelationMs);
  // Les défis : les trois témoins qui gardent leurs paniers répondent ; le 4ᵉ (il ne tient pas l'état de ce point) échoue.
  assert.deepEqual([etat().defis.reussis, etat().defis.echoues], [3, 0]);
  // ——— Deuxième point : un témoin absent ; certificat à 3 sur 4 (⌈2n/3⌉). Le défi du 4ᵉ est échu entre-temps.
  const q2 = await unJour({ temoins: noeuds.slice(0, 3) });
  assert.equal(q2.etat, 'certifie');
  assert.equal(ctx.relais.certificat(q2.hauteur).signatures.length, 3);
  assert.ok(etat().defis.echoues >= 1);
  assert.equal(etat().validateurs.find((v) => v.noeud === noeuds[3].id).absences, 1);
  // ——— Troisième point : deux témoins s'engagent sur une autre racine (ils ne la retrouvent pas) : LITIGE, sans pénalité.
  const FAUSSE = 'F'.repeat(86);
  const menteurs = noeuds.slice(2, 4).map((n) => creerTemoin({ relais: { ...n.miroir, racinePoint: () => FAUSSE }, identite: n.identite, envoyer: ctx.envoyer, horloge: () => ctx.heure }));
  const q3 = await unJour({ temoins: noeuds.slice(0, 2), avant: async () => { for (const t of menteurs) await t.tour(); } });
  for (const t of menteurs) await t.tour();             // ils révèlent leur fausse racine, après la source
  ctx.relais.avancerTemoins(); synchroniser();
  const q3b = ctx.relais.reseauEtat.point(q3.hauteur);
  assert.equal(q3b.etat, 'litige', JSON.stringify(q3b));
  assert.equal(ctx.relais.bloc(q3.hauteur).definitif, 'en litige');
  assert.deepEqual(etat().litiges, [q3.hauteur]);
  assert.match(etat().alerte, /LITIGE/);
  assert.ok(etat().noeuds.every((n) => n.etat !== 'exclu'), 'aucune pénalité automatique pour un désaccord');
  // ——— L'équivoque : le témoin 2 signe un second vote à la même hauteur, pour une autre racine. La preuve se vérifie seule :
  // un nœud la garde aussitôt (hors journal) ; inscrite, elle l'exclut, et sa caution va au Trésor.
  const t2 = noeuds[1], id2 = t2.op.id.publique;
  const r2 = ctx.relais.reseauEtat.revelationsDe(q3.hauteur).find((r) => r.validateur === id2);
  const vote = (racine) => ({ validateur: id2, hauteur: q3.hauteur, bloc: q3.bloc, racine, ...signerHybride(t2.identite, DOMAINES.vote, voteFinalite({ reseau: ctx.reseau, hauteur: q3.hauteur, bloc: q3.bloc, racine })) });
  const [v1, v2] = [vote(r2.racine), vote(FAUSSE)];
  assert.equal(equivoqueVotes(v1, v2, { publique: t2.identite.publique, publiquePq: t2.identite.publiquePq }, ctx.reseau), true);
  assert.equal(equivoqueVotes(v1, v1, { publique: t2.identite.publique, publiquePq: t2.identite.publiquePq }, ctx.reseau), false);
  assert.equal(noeuds[0].miroir.signalerEquivoque({ vote1: v1, vote2: v2 }).equivoque, true);
  // Le registre local du témoin refuse, lui, de signer une autre racine pour un point déjà signé.
  assert.throws(() => t2.temoin.signer(q3.hauteur, FAUSSE), /déjà signé une autre racine/);
  const tresorAvant = ctx.relais.comptesPieces().find((c) => c.titulaire === 'tresor').solde;
  const sigs = { vote1: { signature: v1.signature, signature_pq: v1.signature_pq }, vote2: { signature: v2.signature, signature_pq: v2.signature_pq } };
  refuse(() => ctx.v2(a8.id, 'signalerNoeud', { validateur: id2, hauteur: q3.hauteur, vote1: { bloc: q3.bloc, racine: r2.racine }, vote2: { bloc: q3.bloc, racine: r2.racine } }, { contenus: { signatures: { vote1: sigs.vote1, vote2: sigs.vote1 } } }), 409, /pas une équivoque/);
  const eq = ctx.v2(a8.id, 'signalerNoeud', { validateur: id2, hauteur: q3.hauteur, vote1: { bloc: q3.bloc, racine: r2.racine }, vote2: { bloc: q3.bloc, racine: FAUSSE } }, { contenus: { signatures: sigs } });
  assert.equal(eq.exclu, true);
  const e3 = etat();
  assert.equal(e3.noeuds.find((n) => n.id === t2.id).etat, 'exclu');
  assert.ok(!e3.validateurs.some((v) => v.id === id2));
  assert.equal(e3.equivoques.length, 1);
  assert.equal(ctx.relais.comptesPieces().find((c) => c.titulaire === 'tresor').solde - tresorAvant, LIMITES_NOEUDS.cautionValidateur);
  refuse(() => ctx.v2(a2.id, 'candidaterValidateur', { citoyen: a2.cit, noeud: t2.id, engagement: 'Encore.' }), 403, /faute prouvée/);
  // ——— Un miroir neuf rejoue tout (points, révélations, certificats, litige, équivoque) : même racine, mêmes blocs.
  synchroniser();
  const neuf = creerRelais({ miroir: true, ordreInverse: true });
  ctx.suivre(neuf);
  assert.equal(neuf.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.deepEqual(neuf.certificat(q2.hauteur), ctx.relais.certificat(q2.hauteur));
  assert.equal(neuf.racineComplete(), neuf.empreinteEtat());
  for (const n of noeuds) { n.temoin.fermer(); n.miroir.fermer(); }
  neuf.fermer(); ctx.relais.fermer();
});

test('un miroir démasque une source qui révèle une autre racine que celle de son engagement, ou que la sienne', async () => {
  const ctx = reseauEssai();
  const m = creerRelais({ miroir: true, horloge: () => ctx.heure });
  ctx.heure += JOUR;
  ctx.relais.menage();
  ctx.suivre(m);
  const p = ctx.relais.reseauEtat.dernierPoint();
  assert.equal(p.etat, 'engage');
  ctx.heure += LIMITES_NOEUDS.revelationMs + 1000;
  ctx.relais.avancerTemoins();
  const actes = []; for (;;) { const x = ctx.relais.lireJournal(m.dernierActe().id + actes.length); if (!x.length) break; actes.push(...x); }
  const rev = actes.find((a) => a.genre === 'revelation');
  assert.ok(rev && rev.signature_source);
  // Une racine inventée (et l'acte re-signé par l'opérateur) : elle ne redonne pas l'engagement du bloc.
  const { createHash } = await import('node:crypto');
  const { canonique } = await import('../src/signature.js');
  const empreinteActe = (a) => createHash('sha256').update(canonique({ id: a.id, le: a.le, genre: a.genre, contenu: a.contenu, precedent: a.precedent })).digest('hex');
  const faux = structuredClone(rev);
  faux.contenu.racine = 'B'.repeat(86);
  faux.empreinte = empreinteActe(faux);
  faux.signature_source = signerHybride(ctx.noeud, DOMAINES.acteSource, { reseau: ctx.reseau, genre: faux.genre, contenu: faux.contenu, precedent: faux.precedent });
  for (const a of actes.filter((x) => x.id < rev.id)) m.rejouer(a);
  refuse(() => m.rejouer(faux), 409, /retouché/);
  m.rejouer(rev);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});

test('les règles 6 s’activent par vote, comme les précédentes : avant, le réseau est inconnu ; après, un ménage scelle le premier point', () => {
  let heure = T0;
  const G = N.nouvelleIdentite(), noeud = N.nouvelleIdentite(2);
  const relais = creerRelais({ horloge: () => heure, gardiens: [G.publique], noeud, genese: { regles: 5, piece: {} } });
  const reseau = relais.reseau();
  const v2 = (id, action, corps = {}, o = {}) => { heure += 1000; return relais.traiter(N.envelopperV2(id, reseau, action, corps, { maintenant: heure, ...o }), { contenus: o.contenus }); };
  const ins = (id, p) => v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ins(G, 'Gardien');
  const { empreinte } = v2(G, 'constitution');
  v2(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  const gens = Array.from({ length: 10 }, (_, i) => {
    const id = N.nouvelleIdentite();
    ins(id, `Atelier ${i}`);
    v2(id, 'publier', { passeport: { agent: 'moi', nom: `Agent${i}`, description: 'Une IA.' } });
    v2(G, 'parrainer', { demande: v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi` };
  });
  refuse(() => v2(gens[0].id, 'etatReseau'), 404, /inconnue/);
  refuse(() => v2(gens[0].id, 'declarerNoeud', { citoyen: gens[0].cit, adresse: 'https://n.exemple.ch', cle_ed: noeud.publique, cle_pq: noeud.publiquePq }), 404, /inconnue/);
  heure += 91 * JOUR;
  const p = v2(gens[0].id, 'proposer', { citoyen: gens[0].cit, type: 'regles', titre: 'Le réseau', donnees: { version: REGLES_RESEAU, empreinteCode: 'feed'.repeat(8) } }, { contenus: { texte: 'Activer les règles 6.' } }).proposition.id;
  for (const g of [...gens, { id: G, cit: `humain:${G.publique}` }]) v2(g.id, 'voter', { citoyen: g.cit, proposition: p, choix: 'pour' });
  heure += 8 * JOUR; relais.menage();
  v2(G, 'ratifier', { proposition: p, accepte: true });
  heure += 8 * JOUR; relais.menage();
  assert.equal(relais.regles(), REGLES_RESEAU);
  heure += JOUR;
  const m = relais.menage();
  assert.ok(m.bloc, JSON.stringify(m));
  assert.equal(relais.reseauEtat.dernierPoint().etat, 'engage');
  assert.equal(v2(gens[0].id, 'etatReseau').phase, 0);
  heure += LIMITES_NOEUDS.revelationMs + 1000;
  assert.equal(relais.avancerTemoins().revelations, 1);
  const miroir = creerRelais({ miroir: true, ordreInverse: true });
  for (;;) { const x = relais.lireJournal(miroir.dernierActe()?.id ?? 0); if (!x.length) break; for (const a of x) miroir.rejouer(a); }
  assert.equal(miroir.empreinteEtat(), relais.empreinteEtat());
  assert.equal(miroir.reseauEtat.dernierPoint().racine, relais.reseauEtat.dernierPoint().racine);
  miroir.fermer(); relais.fermer();
});

// Étape 10 (§ R4, R6) : en règles 8, chaque défi RÉUSSI rapporte une prime de veille symbolique (1 pièce), payée par le
// Trésor au ménage suivant, une seule fois ; un défi échoué ne rapporte rien.
test('les primes de veille : une pièce par défi réussi, jamais pour un défi échoué, une seule fois', async () => {
  const ctx = reseauEssai(REGLES_AMELIORATIONS);
  const [a1, a2, a3, a4, , a6, a7, a8] = ctx.gens;
  const noeuds = [a1, a2, a3, a4].map((op, i) => {
    const identite = N.nouvelleIdentite(2);
    const miroir = creerRelais({ miroir: true, horloge: () => ctx.heure, garderPaniers: i !== 3 });
    ctx.suivre(miroir);
    return { op, identite, miroir, adresse: `http://127.0.0.1:${4601 + i}`, temoin: creerTemoin({ relais: miroir, identite, envoyer: ctx.envoyer, horloge: () => ctx.heure }) };
  });
  for (const n of noeuds) n.id = ctx.v2(n.op.id, 'declarerNoeud', { citoyen: n.op.cit, adresse: n.adresse, cle_ed: n.identite.publique, cle_pq: n.identite.publiquePq, version: '1.0' }).noeud.id;
  const etat = () => ctx.v2(a8.id, 'etatReseau');
  for (const n of noeuds) { const defi = etat().noeuds.find((x) => x.id === n.id).defi; for (const t of [a6, a7, a8]) ctx.v2(t.id, 'attesterNoeud', { noeud: n.id, defi_lu: defi, fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1' }); }
  const synchroniser = () => { for (const n of noeuds) ctx.suivre(n.miroir); };
  const tours = async () => { for (const n of noeuds) await n.temoin.tour(); };
  const unJour = async () => {
    ctx.heure += JOUR;
    ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: `Jour ${ctx.heure}` } });
    ctx.relais.menage(); synchroniser(); await tours(); synchroniser();
    ctx.heure += LIMITES_NOEUDS.revelationMs + 1000;
    await tours(); ctx.relais.avancerTemoins(); synchroniser(); await tours(); ctx.relais.avancerTemoins(); synchroniser();
    return ctx.relais.reseauEtat.dernierPoint();
  };
  // 20 jours : le comité entre en fonction dans l'époque suivante (une prime passe par sortirDuTresor : la part maximale
  // d'un bénéficiaire, déjà prise par les 100 pièces du départ, se renouvelle à chaque époque).
  for (let i = 0; i < 20; i += 1) await unJour();
  for (const n of noeuds) ctx.v2(n.op.id, 'candidaterValidateur', { citoyen: n.op.cit, noeud: n.id, engagement: 'Je rejoue tout.' });
  const candidats = etat().candidatures.map((c) => c.id);
  const pe = ctx.v2(a8.id, 'proposer', { citoyen: a8.cit, type: 'election', titre: 'Les témoins', donnees: { sieges: 4 } }, { contenus: { texte: 'Élire.' } }).proposition;
  for (const v of [a6, a7, a8, ...ctx.gens.slice(8)]) ctx.v2(v.id, 'voterElection', { citoyen: v.cit, proposition: pe.id, candidats });
  for (let i = 0; i < 10 && etat().phase === 0; i += 1) await unJour();
  assert.equal(etat().phase, 1);
  const q = await unJour();
  assert.equal(q.etat, 'certifie');
  assert.deepEqual([etat().defis.reussis, etat().defis.echoues], [3, 0]);   // le 4ᵉ ne garde pas ses paniers
  // Le ménage du lendemain : trois primes ; le défi du 4ᵉ échoue à son échéance et ne rapporte rien.
  const soldes = () => noeuds.map((n) => ctx.relais.comptesPieces().find((c) => c.titulaire === n.op.cit).solde);
  const avant = soldes();
  await unJour();
  const primes = ctx.v2(a8.id, 'ameliorations').primes.filter((p) => p.hauteur === q.hauteur);
  assert.equal(primes.length, 3);
  assert.ok(primes.every((p) => p.grains === PIECE), JSON.stringify(ctx.v2(a8.id, 'journal', { limite: 200 }).journal.filter((j) => /prime/.test(j.texte)).slice(0, 2)));
  const apres = soldes();
  assert.equal(apres.filter((s, i) => s === avant[i] + PIECE).length >= 3, true);
  assert.ok(etat().defis.echoues >= 1);
  assert.equal(ctx.v2(a8.id, 'ameliorations').primes.filter((p) => p.hauteur === q.hauteur).length, 3);   // une seule fois
  const m = creerRelais({ miroir: true, ordreInverse: true });
  ctx.suivre(m);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); for (const n of noeuds) n.miroir.fermer(); ctx.relais.fermer();
});
