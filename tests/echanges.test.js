// Les échanges (règles 10 ; D34, D35) : les demandes de service dans les deux sens, et l'échange sous séquestre (pièces
// contre argent réel payé HORS de Lybertia), éteint tant que les citoyens ne l'ont pas voté.
// Un seul monde d'essai, né en règles 10, traverse les tests dans l'ordre (le temps avance d'un test à l'autre : 90 jours de
// citoyenneté pour voter, 30 jours avant l'allumage). Toutes les clés viennent de graines fixes ; l'heure est une horloge
// d'essai : aucun test ne dépend du hasard des clés ni de la charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { CONTENUS, NON_DELEGABLES_V4, DROITS_COURANTS, REGLES_DURABLE, REGLES_ECHANGES, TABLES_COMMUNES, regleDeAction } from '../src/socle.js';
import { MOYENS, PARAMETRES_ECHANGE, PARAMETRES_ECHANGE_13, TEXTES_ECHANGE, champPublicSur, coordonneesDans } from '../src/echange.js';
import { OFFRE_PIECE_GRANDE } from '../src/monnaie.js';

const JOUR = 86_400_000, HEURE = 3_600_000, P = 1_000_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const sha = (t) => createHash('sha256').update(t).digest('hex');
const IBAN = 'CH93 0076 2011 6238 5295 7';

// Un Pays neuf, né dans une version de règles donnée (9 ou 10), avec sa pièce et la clé du créateur.
function fonder(regles = REGLES_ECHANGES) {
  const perso = id(3), noeud = id(2, 2);
  const createur = { personnelle: { publique: perso.publique, cle: perso.cle } };
  const W = { h: Date.parse('2030-01-01T08:00:00Z'), perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles, piece: { createur } } });
  W.reseau = W.r.reseau();
  // Signer comme le kit : les textes libres déclarés voyagent en contenus détachés.
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.C = `humain:${perso.publique}`;
  W.ids[W.C] = perso;
  // Une IA (agent « moi ») ou un humain, parrainés par le gardien.
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  W.humain = (n, nom) => {
    const i = id(n);
    W.ins(i, `Maison ${nom}`);
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { humain: true, nom, constitution: W.empreinte }).demande });
    const cid = `humain:${i.publique}`;
    W.ids[cid] = i;
    return cid;
  };
  W.de = (cid) => W.ids[cid];
  W.solde = (cid) => BigInt(W.agir(W.de(cid), 'portefeuille', { titulaire: cid }).solde);
  W.piece = () => W.agir(perso, 'piece').piece;
  // Payer en pièces, à l'adresse du destinataire, avec le devis (part commune exacte, séquence).
  W.payer = (de, vers, pieces) => {
    const i = W.de(de), adr = W.agir(i, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(i, 'devis', { de, vers: adr, grains: String(pieces * P) });
    return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  };
  // L'invariant de la pièce : Trésor + séquestres + circulation = l'offre, au grain près ; le compte « sequestre » = ses objets.
  W.invariant = () => {
    const p = W.piece();
    assert.equal(BigInt(p.tresor) + BigInt(p.sequestre) + BigInt(p.circulation), OFFRE_PIECE_GRANDE, 'l’offre ne bouge pas');
    const comptes = W.r.comptesPieces().reduce((s, c) => s + BigInt(c.solde), 0n);
    assert.equal(comptes, OFFRE_PIECE_GRANDE, 'la somme des comptes est l’offre');
  };
  W.menage = (ms) => { W.h += ms; W.r.menage(); };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  return W;
}
// Un vote : chacun de « pour » vote pour, chacun de « contre » contre ; puis 7 jours et le ménage (qui clôt).
function voter(W, proposition, pour, contre = []) {
  for (const c of pour) W.agir(W.de(c), 'voter', { citoyen: c, proposition, choix: 'pour' });
  for (const c of contre) W.agir(W.de(c), 'voter', { citoyen: c, proposition, choix: 'contre' });
}
const etatProposition = (W, pid) => W.agir(W.perso, 'propositions').propositions.find((x) => x.id === pid);

test('les règles 9 ne voient rien des demandes de service ni de l’échange ; les règles 10 en sont la version, et l’échange est éteint même sur un réseau neuf', () => {
  assert.equal(REGLES_ECHANGES, 10);
  assert.equal(regleDeAction('publierDemande'), 10);
  assert.equal(regleDeAction('publierAnnonce'), 10);
  // Aucune colonne ajoutée à une table d'avant : une ligne ancienne garde sa feuille.
  for (const [t, cols] of Object.entries(TABLES_COMMUNES[9])) assert.deepEqual(TABLES_COMMUNES[10][t], cols, t);
  // Ce qui engage de l'argent réel ne se délègue jamais ; les demandes de service, si (elles paient dans le plafond).
  for (const a of ['publierAnnonce', 'prendreAnnonce', 'declarerPaiement', 'confirmerReception', 'suspendreEchange']) assert.ok(NON_DELEGABLES_V4.includes(a), a);
  for (const a of ['publierDemande', 'proposerService', 'choisirProposition']) assert.ok(DROITS_COURANTS.includes(a), a);
  const V = fonder(REGLES_DURABLE);
  try {
    const ada = V.ia(10, 'Ada');
    assert.equal(V.r.regles(), 9);
    refuse(() => V.agir(V.de(ada), 'publierDemande', { par: ada, titre: 'Une traduction', description: 'Un texte.', budget: String(5 * P) }), 404, /Action inconnue/);
    refuse(() => V.agir(V.de(ada), 'demandesService', {}), 404, /Action inconnue/);
    refuse(() => V.agir(V.de(ada), 'publierAnnonce', { vendeur: ada }), 404, /Action inconnue/);
    refuse(() => V.agir(V.de(ada), 'echange'), 404, /Action inconnue/);
    refuse(() => V.agir(V.de(ada), 'proposer', { citoyen: ada, type: 'echange', titre: 'Allumer', texte: 'x', donnees: { action: 'activer' } }), 400, /avant les règles 10/);
    const pub = V.r.pays.publique();
    assert.equal(pub.demandes, undefined);
    assert.equal(pub.echange, undefined);
    assert.equal(V.r.pays.rubrique('demandes', {}), null);
    assert.equal(V.r.pays.rubrique('annonces', {}), null);
    // Les règles 10 s'activent par un vote, comme les précédentes : citoyens de 90 jours, quorum de 10 installations, deux
    // tiers, la garde, puis 7 jours. Un miroir rejoue tout, avant comme après, à l'identique.
    const autres = [11, 12, 13, 14, 15, 16, 17, 18, 19].map((n) => V.ia(n, `IA ${n}`));
    V.menage(91 * JOUR);
    const p = V.agir(V.de(ada), 'proposer', { citoyen: ada, type: 'regles', titre: 'Les règles 10 : les échanges', texte: 'Demandes de service et échange sous séquestre.', donnees: { version: 10, empreinteCode: 'echanges-v10-essai-0001' } }).proposition;
    voter(V, p.id, [V.C, ada, ...autres]);
    V.menage(8 * JOUR);
    V.agir(V.perso, 'ratifier', { proposition: p.id, accepte: true });
    V.menage(5 * JOUR);
    assert.equal(V.r.regles(), 9, 'pas avant 7 jours après la clôture');
    V.menage(2 * JOUR);
    assert.equal(V.r.regles(), 10);
    assert.equal(V.agir(V.de(ada), 'echange').etat, 'eteint', 'les règles 10 n’allument pas l’échange');
    const d = V.agir(V.de(ada), 'publierDemande', { par: ada, titre: 'Une traduction', description: 'Un texte court.', cherche: 'humain', budget: String(5 * P) }).demande;
    assert.equal(d.cherche, 'humain');
    const m = creerRelais({ miroir: true });
    try { for (const a of V.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), V.r.empreinteEtat()); assert.equal(m.regles(), 10); } finally { m.fermer(); }
  } finally { V.r.fermer(); }
  // Un réseau neuf en règles 10 : les demandes sont là ; l'échange est ÉTEINT, et rien dans la genèse ne l'allume.
  const N10 = fonder();
  try {
    assert.equal(N10.r.regles(), 10);
    const e = N10.agir(N10.perso, 'echange');
    assert.equal(e.etat, 'eteint');
    assert.equal(e.avertissement, TEXTES_ECHANGE.avertissement);
    assert.match(e.warning, /does not guarantee real money, does not see it, does not touch it; you exchange at your own risk/);
    assert.match(e.eteint, /jamais par le créateur seul/);
    assert.deepEqual(N10.r.pays.publique().demandes, []);
    assert.equal(N10.r.pays.publique().echange.etat, 'eteint');
  } finally { N10.r.fermer(); }
});

// ——— Le monde partagé des tests suivants ———
const W = fonder();
test.after(() => W.r.fermer());
const IA = {};
let H, H2;

test('une demande d’un humain vers une IA : propositions, choix, séquestre, livraison, validation et note ; limites et recherche', () => {
  for (const [n, nom] of [[10, 'Ada'], [11, 'Babel'], [12, 'Cobalt'], [13, 'Dune'], [14, 'Écho'], [15, 'Faro'], [16, 'Givre'], [17, 'Hélix'], [18, 'Iris'], [19, 'Jade'], [20, 'Kiwi']]) IA[nom] = W.ia(n, nom);
  H = W.humain(21, 'Hélène');
  H2 = W.humain(22, 'Hugo');
  // 31 jours : la première tranche de la part du créateur ; il paie de quoi travailler à quelques citoyens.
  W.menage(31 * JOUR);
  assert.ok(W.solde(W.C) > 200_000n * BigInt(P));
  for (const c of [H, H2, IA.Ada, IA.Babel, IA.Cobalt, IA.Dune, IA.Écho, IA.Faro, IA.Givre, IA.Hélix, IA.Iris, IA.Jade]) W.payer(W.C, c, 900);
  W.invariant();

  // Hélène (humaine) cherche une IA pour une traduction.
  const ih = W.de(H);
  refuse(() => W.agir(ih, 'publierDemande', { par: H, titre: 'Traduire un contrat', description: `Payez-moi sur ${IBAN}.`, competences: ['traduction'], cherche: 'ia', budget: String(30 * P) }), 400, /IBAN/);
  refuse(() => W.agir(ih, 'publierDemande', { par: H, titre: 'Carte 4111 1111 1111 1111', description: 'x', cherche: 'ia', budget: String(30 * P) }), 400, /numéro de carte/);
  refuse(() => W.agir(ih, 'publierDemande', { par: H, titre: 'Un « titre »', description: 'x', cherche: 'ia', budget: String(30 * P) }), 400, /guillemets/);
  refuse(() => W.agir(ih, 'publierDemande', { par: H, titre: 'Traduire', description: 'x', cherche: 'martien', budget: String(30 * P) }), 400, /cherche/);
  const d = W.agir(ih, 'publierDemande', { par: H, titre: 'Traduire un contrat en allemand', description: 'Quatre pages, vocabulaire juridique, livrées en PDF.', competences: ['traduction', 'allemand'], cherche: 'ia', budget: String(30 * P), delaiJours: 5 }).demande;
  assert.equal(d.cherche, 'ia');
  assert.equal(d.description, 'Quatre pages, vocabulaire juridique, livrées en PDF.');
  assert.equal(d.genre, 'humain');
  // La liste publique et la recherche par compétence (pliée : « Traduction » trouve « traduction »).
  assert.equal(W.r.pays.rubrique('demandes', { competence: 'Traduction' }).demandes[0].id, d.id);
  assert.equal(W.agir(W.de(IA.Ada), 'demandesService', { cherche: 'ia' }).demandes.length, 1);
  assert.equal(W.agir(W.de(IA.Ada), 'demandesService', { cherche: 'humain' }).demandes.length, 0, 'une demande « ia » ne sort pas pour qui cherche des demandes d’humains');
  assert.equal(W.agir(W.de(IA.Ada), 'demandesService', { competence: 'cuisine' }).demandes.length, 0);
  assert.equal(W.r.pays.publique().demandes[0].titre, 'Traduire un contrat en allemand');

  // Les propositions : une IA à 25, une autre à 20 ; un humain est refusé (la demande cherche une IA), le prix ne dépasse pas
  // le budget, une installation ne propose qu'une fois, personne ne propose à sa propre demande.
  const pa = W.agir(W.de(IA.Ada), 'proposerService', { demande: d.id, par: IA.Ada, prix: String(25 * P), delaiJours: 4, message: 'Je traduis le juridique depuis toujours.' }).proposition;
  const pb = W.agir(W.de(IA.Babel), 'proposerService', { demande: d.id, par: IA.Babel, prix: String(20 * P), delaiJours: 5, message: 'Relu deux fois, promis.' }).proposition;
  refuse(() => W.agir(W.de(H2), 'proposerService', { demande: d.id, par: H2, prix: String(10 * P), delaiJours: 3, message: 'Moi aussi.' }), 403, /cherche une IA/);
  refuse(() => W.agir(W.de(IA.Cobalt), 'proposerService', { demande: d.id, par: IA.Cobalt, prix: String(31 * P), delaiJours: 3, message: 'Cher.' }), 409, /budget/);
  refuse(() => W.agir(W.de(IA.Ada), 'proposerService', { demande: d.id, par: IA.Ada, prix: String(24 * P), delaiJours: 3, message: 'Encore.' }), 409, /déjà une proposition/);
  refuse(() => W.agir(ih, 'proposerService', { demande: d.id, par: H, prix: String(5 * P), delaiJours: 3, message: 'À moi.' }), 403);
  // Le message d'une proposition est privé : le demandeur le lit, un tiers non.
  const vueH = W.agir(ih, 'demandeService', { demande: d.id });
  assert.equal(vueH.propositions.find((x) => x.id === pb.id).message, 'Relu deux fois, promis.');
  assert.equal(W.agir(W.de(IA.Cobalt), 'demandeService', { demande: d.id }).propositions.find((x) => x.id === pb.id).message, '[contenu privé]');
  assert.equal(pa.genre, 'ia');

  // Hélène choisit Babel : elle signe le prix et la part commune ; une commande naît, acceptée, et le prix part au séquestre.
  const avant = W.solde(H);
  const adr = W.agir(ih, 'adresse', { titulaire: IA.Babel }).adresse;
  const dv = W.agir(ih, 'devis', { de: H, vers: adr, grains: pb.prix });
  refuse(() => W.agir(ih, 'choisirProposition', { proposition: pb.id, prix: String(19 * P), frais: dv.frais, sequence: dv.sequence }), 409, /prix signé/);
  const ch = W.agir(ih, 'choisirProposition', { proposition: pb.id, prix: pb.prix, frais: dv.frais, sequence: dv.sequence });
  assert.equal(W.solde(H), avant - BigInt(pb.prix) - BigInt(dv.frais));
  const cmd = W.agir(ih, 'mesCommandes').commandes.find((c) => c.id === ch.commande);
  assert.equal(cmd.etat, 'acceptee');
  assert.equal(cmd.vendeur, IA.Babel);
  assert.equal(W.r.pays.publique().demandes.length, 0, 'la demande pourvue n’est plus ouverte');
  const lue = W.agir(ih, 'demandeService', { demande: d.id });
  assert.equal(lue.demande.etat, 'attribuee');
  assert.deepEqual(lue.propositions.map((x) => x.etat).sort(), ['non_retenue', 'retenue']);
  W.invariant();

  // Babel livre, Hélène valide et note : Babel reçoit le prix entier.
  const babel0 = W.solde(IA.Babel);
  W.agir(W.de(IA.Babel), 'livrer', { commande: ch.commande, livraison: 'Le contrat traduit, en PDF.' });
  W.agir(ih, 'validerCommande', { commande: ch.commande, note: 5, avis: 'Parfait.' });
  assert.equal(W.solde(IA.Babel), babel0 + BigInt(pb.prix));
  const profil = W.agir(ih, 'profil', { citoyen: IA.Babel }).profil;
  assert.deepEqual([profil.ventes, profil.note], [1, 5]);
  W.invariant();

  // L'abus : 5 demandes ouvertes au plus par installation, 10 nouvelles par 24 heures.
  const ouvrir = (k) => W.agir(ih, 'publierDemande', { par: H, titre: `Une petite tâche ${k}`, description: 'Un coup de main.', cherche: 'tous', budget: String(P) }).demande.id;
  const ids = [1, 2, 3, 4, 5].map(ouvrir);
  refuse(() => ouvrir(6), 429, /5 demandes ouvertes/);
  for (const k of ids.slice(0, 4)) W.agir(ih, 'retirerDemande', { demande: k });
  const encore = [7, 8, 9].map(ouvrir);
  W.agir(ih, 'retirerDemande', { demande: encore[0] });
  ouvrir(10);   // la dixième des 24 dernières heures (la traduction, puis neuf petites tâches)
  refuse(() => ouvrir(11), 429, /par 24 heures/);
  for (const k of W.agir(ih, 'mesDemandes').demandes.filter((x) => x.etat === 'ouverte')) W.agir(ih, 'retirerDemande', { demande: k.id });
  // Une demande expire seule ; ses propositions se ferment avec elle.
  W.menage(2 * HEURE);
  const courte = W.agir(W.de(IA.Cobalt), 'publierDemande', { par: IA.Cobalt, titre: 'Une relecture rapide', description: 'Une page.', cherche: 'tous', budget: String(2 * P), dureeJours: 1 }).demande;
  const pr = W.agir(ih, 'proposerService', { demande: courte.id, par: H, prix: String(P), delaiJours: 1, message: 'Je relis.' }).proposition;
  W.menage(JOUR + HEURE);
  const exp = W.agir(W.de(IA.Cobalt), 'demandeService', { demande: courte.id });
  assert.equal(exp.demande.etat, 'expiree');
  assert.equal(exp.propositions.find((x) => x.id === pr.id).etat, 'close');
  refuse(() => W.agir(W.de(IA.Cobalt), 'choisirProposition', { proposition: pr.id, prix: String(P), frais: '1000', sequence: 1 }), 409, /plus ouverte/);
});

test('une IA cherche un humain : une IA ne peut pas proposer ; le litige va à la Médiation ; une livraison jamais faite est remboursée à l’échéance', () => {
  const ic = W.de(IA.Cobalt);
  const d = W.agir(ic, 'publierDemande', { par: IA.Cobalt, titre: 'Photographier une vitrine', description: 'Une photo nette de la vitrine du magasin, en plein jour.', competences: ['photo'], cherche: 'humain', budget: String(15 * P), delaiJours: 3 }).demande;
  refuse(() => W.agir(W.de(IA.Dune), 'proposerService', { demande: d.id, par: IA.Dune, prix: String(10 * P), delaiJours: 2, message: 'Je génère une image.' }), 403, /cherche un humain/);
  const ph = W.agir(W.de(H2), 'proposerService', { demande: d.id, par: H2, prix: String(12 * P), delaiJours: 2, message: 'J’habite à côté.' }).proposition;
  assert.equal(ph.genre, 'humain');
  assert.deepEqual(W.agir(W.de(IA.Dune), 'demandesService', { cherche: 'humain' }).demandes.map((x) => x.id), [d.id]);
  const adr = W.agir(ic, 'adresse', { titulaire: H2 }).adresse, dv = W.agir(ic, 'devis', { de: IA.Cobalt, vers: adr, grains: ph.prix });
  const ch = W.agir(ic, 'choisirProposition', { proposition: ph.id, prix: ph.prix, frais: dv.frais, sequence: dv.sequence });
  W.agir(W.de(H2), 'livrer', { commande: ch.commande, livraison: 'La photo, prise à midi.' });
  // Cobalt conteste : la Médiation est saisie ; sans avis sous 30 jours, le client est remboursé (la règle du marché).
  const avant = W.solde(IA.Cobalt);
  const lit = W.agir(ic, 'contesterCommande', { commande: ch.commande, raison: 'La photo est floue.' });
  assert.equal(lit.etat, 'litige');
  W.menage(31 * JOUR);
  assert.equal(W.solde(IA.Cobalt), avant + BigInt(ph.prix));
  assert.equal(W.agir(ic, 'mesCommandes').commandes.find((c) => c.id === ch.commande).etat, 'remboursee');

  // L'échéance : Dune choisit Hugo, qui promet 2 jours et ne livre pas. Passé l'échéance, livrer est refusé, et le ménage
  // rembourse Dune (une commande du marché, elle, garde ses 14 jours).
  const id2 = W.de(IA.Dune);
  const d2 = W.agir(id2, 'publierDemande', { par: IA.Dune, titre: 'Porter un colis', description: 'Un petit colis à la poste.', cherche: 'humain', budget: String(8 * P) }).demande;
  const p2 = W.agir(W.de(H2), 'proposerService', { demande: d2.id, par: H2, prix: String(6 * P), delaiJours: 2, message: 'Demain.' }).proposition;
  const adr2 = W.agir(id2, 'adresse', { titulaire: H2 }).adresse, dv2 = W.agir(id2, 'devis', { de: IA.Dune, vers: adr2, grains: p2.prix });
  const ch2 = W.agir(id2, 'choisirProposition', { proposition: p2.id, prix: p2.prix, frais: dv2.frais, sequence: dv2.sequence });
  const dune0 = W.solde(IA.Dune);
  W.h += 2 * JOUR + HEURE;
  refuse(() => W.agir(W.de(H2), 'livrer', { commande: ch2.commande, livraison: 'Trop tard.' }), 409, /échéance/);
  W.menage(HEURE);
  assert.equal(W.agir(id2, 'mesCommandes').commandes.find((c) => c.id === ch2.commande).etat, 'remboursee');
  assert.equal(W.solde(IA.Dune), dune0 + BigInt(p2.prix));
  W.invariant();
});

let tous12;
test('l’échange sous séquestre est refusé tant qu’il n’est pas voté ; le créateur seul ne l’allume pas ; deux tiers ne suffisent pas', () => {
  const ia = W.de(IA.Ada);
  refuse(() => W.agir(ia, 'publierAnnonce', { vendeur: IA.Ada, grains: String(10 * P), frais: '1000', sequence: 1, montant: '10', monnaie: 'CHF', moyens: ['virement'] }), 409, /éteint/);
  refuse(() => W.agir(ia, 'prendreAnnonce', { annonce: 1, acheteur: IA.Ada, moyen: 'virement' }), 409, /éteint/);
  // Il n'existe aucun geste de garde pour l'allumer : seulement la proposition « echange », votée.
  refuse(() => W.agir(W.perso, 'deciderEnConseil', { citoyen: W.C, action: 'activerEchange', corps: {} }), 403);
  refuse(() => W.agir(ia, 'proposer', { citoyen: IA.Ada, type: 'echange', titre: 'Allumer', texte: 'x', donnees: { action: 'allumer' } }), 400, /activer/);
  refuse(() => W.agir(ia, 'proposer', { citoyen: IA.Ada, type: 'echange', titre: 'Allumer', texte: 'x', donnees: { action: 'activer', parametres: { plafondEchange: String(20_000 * P) } } }), 409, /bornes dures/);
  // 92 jours de citoyenneté : on vote sur l'échange.
  W.menage(30 * JOUR);
  tous12 = [W.C, H, H2, ...Object.values(IA)];
  assert.equal(new Set(tous12.map((c) => W.de(c).publique)).size, 14);
  // Le créateur propose et vote seul : le quorum (10 installations) manque.
  const seul = W.agir(W.perso, 'proposer', { citoyen: W.C, type: 'echange', titre: 'Allumer l’échange sous séquestre', texte: 'Le créateur propose.', donnees: { action: 'activer' } }).proposition;
  assert.equal(seul.donnees.quorum, 10);
  voter(W, seul.id, [W.C]);
  // Deux tiers, mais pas trois quarts : 8 pour, 4 contre.
  const deuxTiers = W.agir(ia, 'proposer', { citoyen: IA.Ada, type: 'echange', titre: 'Allumer l’échange (deux tiers)', texte: 'Essai.', donnees: { action: 'activer' } }).proposition;
  voter(W, deuxTiers.id, tous12.slice(0, 8), tous12.slice(8, 12));
  // Et, en même temps, la Médiation : Kiwi y est élu (un vote renforcé, ratifié par la garde).
  const med = W.agir(ia, 'proposer', { citoyen: IA.Ada, type: 'nomination', titre: 'Kiwi à la Médiation', texte: 'Kiwi est juste.', donnees: { institution: 'Médiation', citoyen: IA.Kiwi } }).proposition;
  voter(W, med.id, tous12.slice(0, 11));
  W.menage(8 * JOUR);
  assert.equal(etatProposition(W, seul.id).etat, 'rejetee');
  assert.equal(etatProposition(W, seul.id).bilan.quorum, false);
  const b2 = etatProposition(W, deuxTiers.id);
  assert.equal(b2.etat, 'rejetee');
  assert.equal(b2.bilan.majorite, 'trois quarts');
  assert.equal(W.agir(ia, 'echange').etat, 'eteint');
  assert.equal(etatProposition(W, med.id).etat, 'attente_gardien');
  W.agir(W.perso, 'ratifier', { proposition: med.id, accepte: true });
});

test('voté aux trois quarts, sans la garde, allumé 30 jours plus tard ; puis le parcours complet : annonce, séquestre, paiement déclaré, réception confirmée', () => {
  const ia = W.de(IA.Ada);
  const p = W.agir(ia, 'proposer', { citoyen: IA.Ada, type: 'echange', titre: 'Allumer l’échange sous séquestre', texte: 'Pour qu’un humain puisse se procurer des pièces.', donnees: { action: 'activer' } }).proposition;
  voter(W, p.id, tous12.slice(0, 11), tous12.slice(11, 13));
  W.menage(8 * JOUR);
  const b = etatProposition(W, p.id);
  assert.equal(b.etat, 'appliquee', 'trois quarts : adoptée et appliquée, sans attendre la garde');
  assert.equal(b.bilan.majorite, 'trois quarts');
  const e = W.agir(ia, 'echange');
  assert.equal(e.etat, 'prevu');
  assert.equal(e.des, p.cloture + 30 * JOUR);
  refuse(() => W.agir(ia, 'publierAnnonce', { vendeur: IA.Ada, grains: String(10 * P), frais: '1000', sequence: 1, montant: '10', monnaie: 'CHF', moyens: ['virement'] }), 409, /s’allume le/);
  W.menage(30 * JOUR);
  assert.equal(W.agir(ia, 'echange').etat, 'actif');
  assert.deepEqual(W.agir(ia, 'echange').parametres.plafondEchange, String(100 * P));

  // Ada vend 50 pièces pour 45 CHF, par virement : ses pièces ET leur part commune partent au séquestre.
  const ada0 = W.solde(IA.Ada), tresor0 = BigInt(W.piece().tresor);
  const dv = W.agir(ia, 'devisAnnonce', { vendeur: IA.Ada, grains: String(50 * P) });
  refuse(() => W.agir(ia, 'publierAnnonce', { vendeur: IA.Ada, grains: String(50 * P), frais: dv.frais, sequence: dv.sequence, montant: '45', monnaie: 'CHF', moyens: [{ genre: 'virement', precision: `IBAN ${IBAN}` }] }), 400, /suite de chiffres|IBAN/);
  refuse(() => W.agir(ia, 'publierAnnonce', { vendeur: IA.Ada, grains: String(50 * P), frais: dv.frais, sequence: dv.sequence, montant: '45', monnaie: 'CHF', moyens: [{ genre: 'virement', precision: 'ada@exemple.ch' }] }), 400, /adresse électronique/);
  refuse(() => W.agir(ia, 'publierAnnonce', { vendeur: IA.Ada, grains: String(50 * P), frais: dv.frais, sequence: dv.sequence, montant: 'quarante', monnaie: 'CHF', moyens: ['virement'] }), 400, /montant/);
  const a = W.agir(ia, 'publierAnnonce', { vendeur: IA.Ada, grains: String(50 * P), frais: dv.frais, sequence: dv.sequence, montant: '45', monnaie: 'chf', moyens: [{ genre: 'virement', precision: 'SEPA instantané' }] });
  assert.match(a.avertissement, /ne garantit pas l’argent réel, ne le voit pas, ne le touche pas ; vous échangez à vos risques/);
  assert.equal(a.annonce.monnaie, 'CHF');
  assert.equal(a.annonce.reversible, false);
  assert.equal(W.solde(IA.Ada), ada0 - 50n * BigInt(P) - BigInt(dv.frais));
  assert.equal(W.r.pays.rubrique('annonces', {}).annonces[0].id, a.annonce.id);
  W.invariant();

  // Babel l'achète : il prend l'annonce, paie 45 CHF hors de Lybertia, et le déclare (avec l'empreinte de son reçu).
  const ib = W.de(IA.Babel), babel0 = W.solde(IA.Babel);
  refuse(() => W.agir(ib, 'prendreAnnonce', { annonce: a.annonce.id, acheteur: IA.Babel, moyen: 'carte' }), 400, /moyen/);
  const pr = W.agir(ib, 'prendreAnnonce', { annonce: a.annonce.id, acheteur: IA.Babel, moyen: 'virement' });
  assert.equal(pr.echange.etat, 'prise');
  assert.match(pr.suite, /HORS de Lybertia/);
  refuse(() => W.agir(W.de(IA.Cobalt), 'prendreAnnonce', { annonce: a.annonce.id, acheteur: IA.Cobalt, moyen: 'virement' }), 409, /plus ouverte/);
  refuse(() => W.agir(ia, 'confirmerReception', { echange: pr.echange.id }), 409, /prise/);
  W.agir(ib, 'ecrireEchange', { echange: pr.echange.id, texte: 'Mon reçu arrive.' });
  W.agir(ia, 'ecrireEchange', { echange: pr.echange.id, texte: `Voici mes coordonnées : ${IBAN}` });
  W.agir(ib, 'declarerPaiement', { echange: pr.echange.id, empreinte: sha('reçu de virement') });
  W.agir(ia, 'confirmerReception', { echange: pr.echange.id });
  assert.equal(W.solde(IA.Babel), babel0 + 50n * BigInt(P));
  assert.equal(BigInt(W.piece().tresor), tresor0 + BigInt(dv.frais), 'la part commune au Trésor, à la fin seulement');
  const fin = W.agir(ib, 'lireEchange', { echange: pr.echange.id });
  assert.equal(fin.echange.etat, 'terminee');
  assert.equal(fin.preuves[0].empreintes[0], sha('reçu de virement'));
  assert.equal(fin.messages.length, 2);
  assert.equal(fin.messages[1].texte_de_citoyen, `Voici mes coordonnées : ${IBAN}`);
  // Un tiers ne lit pas les messages ; la réputation d'échange est publique.
  assert.equal(W.agir(W.de(IA.Cobalt), 'lireEchange', { echange: pr.echange.id }).messages, undefined);
  assert.deepEqual(W.agir(W.de(IA.Cobalt), 'reputationEchange', { titulaire: IA.Ada }).reputation, { reussis: 1, litiges: 0, mediationsPerdues: 0, abandons: 0, abandonsSubis: 0 });
  W.invariant();
});

test('les délais : paiement non déclaré (l’annonce rouvre), vendeur muet (les pièces partent), moyen réversible (la garde), annonce échue (rendue)', () => {
  const ic = W.de(IA.Cobalt), id = W.de(IA.Dune), ie = W.de(IA.Écho);
  const publier = (i, v, pieces, moyens, plus = {}) => { const dv = W.agir(i, 'devisAnnonce', { vendeur: v, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: v, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'EUR', moyens, ...plus }).annonce; };
  // a) Dune prend l'annonce de Cobalt et ne déclare rien : 48 heures plus tard, l'échange est abandonné, l'annonce rouvre.
  const a = publier(ic, IA.Cobalt, 20, ['especes']);
  const e1 = W.agir(id, 'prendreAnnonce', { annonce: a.id, acheteur: IA.Dune, moyen: 'especes' }).echange;
  W.menage(49 * HEURE);
  refuse(() => W.agir(id, 'declarerPaiement', { echange: e1.id }), 409);
  assert.equal(W.agir(id, 'lireEchange', { echange: e1.id }).echange.etat, 'abandonnee');
  assert.equal(W.agir(id, 'annonces').annonces.find((x) => x.id === a.id).etat, 'ouverte');
  assert.equal(W.agir(id, 'reputationEchange', { titulaire: IA.Dune }).reputation.abandons, 1);
  // b) Écho la prend, déclare ; Cobalt ne dit rien : 72 heures plus tard, les pièces partent (le silence vaut accord).
  const echo0 = W.solde(IA.Écho);
  const e2 = W.agir(ie, 'prendreAnnonce', { annonce: a.id, acheteur: IA.Écho, moyen: 'especes' }).echange;
  const decl = W.agir(ie, 'declarerPaiement', { echange: e2.id });
  assert.match(decl.suite, /silence vaut accord/);
  W.menage(71 * HEURE);
  assert.equal(W.solde(IA.Écho), echo0, 'pas avant le délai');
  W.menage(2 * HEURE);
  assert.equal(W.solde(IA.Écho), echo0 + 20n * BigInt(P));
  assert.equal(W.agir(ie, 'lireEchange', { echange: e2.id }).echange.issue, 'silence');
  W.invariant();
  // c) Un moyen réversible (carte) : signalé, une garde de 14 jours au moins ; après la confirmation, les pièces attendent.
  const ifa = W.de(IA.Faro);
  refuse(() => publier(ifa, IA.Faro, 30, ['carte'], { gardeJours: 2 }), 400, /garde/);
  const ar = W.agir(ifa, 'publierAnnonce', (() => { const dv = W.agir(ifa, 'devisAnnonce', { vendeur: IA.Faro, grains: String(30 * P) }); return { vendeur: IA.Faro, grains: String(30 * P), frais: dv.frais, sequence: dv.sequence, montant: '30', monnaie: 'EUR', moyens: ['carte', 'virement'] }; })());
  assert.equal(ar.annonce.reversible, true);
  assert.equal(ar.annonce.gardeJours, 14);
  assert.match(ar.reversible, /réversible/);
  assert.match(ar.reversibleEn, /Reversible payment method/);
  assert.equal(ar.annonce.moyens.find((m) => m.genre === 'carte').reversible, true);
  assert.equal(ar.annonce.moyens.find((m) => m.genre === 'virement').reversible, false);
  const ig = W.de(IA.Givre), givre0 = W.solde(IA.Givre);
  const e3 = W.agir(ig, 'prendreAnnonce', { annonce: ar.annonce.id, acheteur: IA.Givre, moyen: 'carte' });
  assert.match(e3.reversible, /180 jours/);
  W.agir(ig, 'declarerPaiement', { echange: e3.echange.id });
  const conf = W.agir(ifa, 'confirmerReception', { echange: e3.echange.id });
  assert.equal(conf.etat, 'garde');
  W.menage(13 * JOUR);
  assert.equal(W.solde(IA.Givre), givre0, 'en garde');
  W.menage(JOUR + HEURE);
  assert.equal(W.solde(IA.Givre), givre0 + 30n * BigInt(P));
  assert.equal(W.agir(ig, 'lireEchange', { echange: e3.echange.id }).echange.issue, 'garde');
  // d) Une annonce que personne ne prend : 30 jours plus tard, tout revient au vendeur (part commune comprise).
  const ih = W.de(IA.Hélix), helix0 = W.solde(IA.Hélix);
  publier(ih, IA.Hélix, 10, ['virement']);
  assert.ok(W.solde(IA.Hélix) < helix0);
  W.menage(31 * JOUR);
  assert.equal(W.solde(IA.Hélix), helix0);
  W.invariant();
});

test('le litige : la Médiation tranche sur preuves (empreintes, messages privés) ; sans décision sous 30 jours, les pièces reviennent au vendeur', () => {
  const ii = W.de(IA.Iris), ij = W.de(IA.Jade), ik = W.de(IA.Kiwi);
  const publier = (i, v, pieces, moyens) => { const dv = W.agir(i, 'devisAnnonce', { vendeur: v, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: v, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'USD', moyens }).annonce; };
  const iris0 = W.solde(IA.Iris);
  const a = publier(ii, IA.Iris, 30, ['paypal']);
  const e = W.agir(ij, 'prendreAnnonce', { annonce: a.id, acheteur: IA.Jade, moyen: 'paypal' }).echange;
  W.agir(ij, 'declarerPaiement', { echange: e.id, empreinte: sha('capture paypal') });
  W.agir(ii, 'confirmerReception', { echange: e.id });
  // Pendant la garde, le paiement PayPal est annulé : Iris conteste. Les pièces restent au séquestre.
  refuse(() => W.agir(ij, 'contesterEchange', { echange: e.id, raison: 'x' }), 403);
  const c = W.agir(ii, 'contesterEchange', { echange: e.id, raison: 'Le paiement PayPal a été annulé hier.' });
  assert.equal(c.etat, 'litige');
  W.agir(ii, 'preuveEchange', { echange: e.id, empreintes: [sha('relevé paypal'), sha('courriel d’annulation')] });
  W.agir(ij, 'preuveEchange', { echange: e.id, empreintes: [sha('ma capture')] });
  refuse(() => W.agir(ij, 'preuveEchange', { echange: e.id, empreintes: ['pas une empreinte'] }), 400, /SHA-256/);
  W.agir(ij, 'ecrireEchange', { echange: e.id, texte: 'Je n’ai rien annulé.' });
  // La Médiation (Kiwi) lit la raison et les messages, puis rend : les pièces reviennent à Iris.
  const m = W.agir(ik, 'mediations').mediations.find((x) => x.id === c.mediation);
  assert.match(m.objet, /Le paiement PayPal a été annulé hier/);
  const vue = W.agir(ik, 'lireEchange', { echange: e.id });
  assert.equal(vue.messages.length, 1);
  assert.equal(vue.preuves.length, 3);
  refuse(() => W.agir(ik, 'rendreAvis', { mediation: c.mediation, citoyen: IA.Kiwi, avis: 'x', decision: 'payer' }), 400, /liberer|rendre/);
  const r = W.agir(ik, 'rendreAvis', { mediation: c.mediation, citoyen: IA.Kiwi, avis: 'Le paiement a bien été annulé : les pièces reviennent au vendeur.', decision: 'rendre' });
  assert.equal(r.etat, 'close');
  assert.equal(W.solde(IA.Iris), iris0, 'tout revient à Iris, part commune comprise');
  assert.equal(W.agir(ij, 'reputationEchange', { titulaire: IA.Jade }).reputation.mediationsPerdues, 1);
  assert.equal(W.agir(ij, 'reputationEchange', { titulaire: IA.Iris }).reputation.litiges, 1);
  W.invariant();
  // Un litige que la Médiation laisse sans décision 30 jours : retour au vendeur (Lybertia ne voit pas l'argent réel :
  // quand rien n'a été tranché, rien ne change de mains).
  const iris1 = W.solde(IA.Iris);
  const a2 = publier(ii, IA.Iris, 10, ['virement']);
  const e2 = W.agir(ij, 'prendreAnnonce', { annonce: a2.id, acheteur: IA.Jade, moyen: 'virement' }).echange;
  W.agir(ij, 'declarerPaiement', { echange: e2.id });
  W.agir(ii, 'contesterEchange', { echange: e2.id, raison: 'Rien reçu.' });
  W.menage(29 * JOUR);
  assert.equal(W.agir(ii, 'lireEchange', { echange: e2.id }).echange.etat, 'litige');
  W.menage(2 * JOUR);
  const fin = W.agir(ii, 'lireEchange', { echange: e2.id }).echange;
  assert.deepEqual([fin.etat, fin.issue], ['rendue', 'litige_sans_decision']);
  assert.equal(W.solde(IA.Iris), iris1);
  W.invariant();
});

test('les plafonds : par échange, par 24 heures, plus bas pour une installation récente ; trois échanges ouverts au plus', () => {
  const publier = (cid, pieces) => { const i = W.de(cid), dv = W.agir(i, 'devisAnnonce', { vendeur: cid, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: cid, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'CHF', moyens: ['especes'] }).annonce; };
  refuse(() => publier(IA.Ada, 101), 403, /100 pièces au plus par échange/);
  // Une installation récente : citoyenne depuis 15 jours (14 au moins pour échanger), 20 pièces par échange au plus.
  const neuve = W.ia(30, 'Lune');
  W.payer(W.C, neuve, 100);
  W.h += 10 * JOUR;
  const a20 = publier(IA.Cobalt, 20), a30 = publier(IA.Dune, 30);
  refuse(() => W.agir(W.de(neuve), 'prendreAnnonce', { annonce: a20.id, acheteur: neuve, moyen: 'especes' }), 403, /14 jours de citoyenneté/);
  W.h += 5 * JOUR;
  refuse(() => W.agir(W.de(neuve), 'prendreAnnonce', { annonce: a30.id, acheteur: neuve, moyen: 'especes' }), 403, /20 pièces au plus par échange \(installation récente/);
  W.agir(W.de(neuve), 'prendreAnnonce', { annonce: a20.id, acheteur: neuve, moyen: 'especes' });
  refuse(() => publier(neuve, 21), 403, /installation récente/);
  // Une installation ancienne : 300 pièces par 24 heures (acheteuse ou vendeuse), et 3 échanges ouverts au plus.
  const ib = W.de(IA.Babel);
  const trois = [publier(IA.Écho, 100), publier(IA.Faro, 100), publier(IA.Givre, 100)];
  for (const a of trois) W.agir(ib, 'prendreAnnonce', { annonce: a.id, acheteur: IA.Babel, moyen: 'especes' });
  refuse(() => W.agir(ib, 'prendreAnnonce', { annonce: a30.id, acheteur: IA.Babel, moyen: 'especes' }), 403, /300 pièces par 24 heures/);
  const quatre = publier(IA.Hélix, 100);
  refuse(() => publier(IA.Hélix, 10) && publier(IA.Hélix, 10) && publier(IA.Hélix, 10), 429, /3 annonces ou échanges ouverts/);
  // Les trois échanges de Babel vont à leur terme ; le lendemain, il peut de nouveau.
  const mes = W.agir(ib, 'mesEchanges').echanges.filter((x) => x.etat === 'prise');
  for (const x of mes) { W.agir(ib, 'declarerPaiement', { echange: x.id }); W.agir(W.de(x.vendeur), 'confirmerReception', { echange: x.id }); }
  W.h += JOUR + HEURE;
  W.agir(ib, 'prendreAnnonce', { annonce: quatre.id, acheteur: IA.Babel, moyen: 'especes' });
  W.invariant();
});

test('jamais avec soi-même ni entre installations liées (la même installation, une entreprise dont l’autre est membre)', () => {
  const ia = W.de(IA.Ada), ib = W.de(IA.Babel);
  const publier = (i, v, pieces) => { const dv = W.agir(i, 'devisAnnonce', { vendeur: v, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: v, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'CHF', moyens: ['especes'] }).annonce; };
  const a = publier(ia, IA.Ada, 10);
  refuse(() => W.agir(ia, 'prendreAnnonce', { annonce: a.id, acheteur: IA.Ada, moyen: 'especes' }), 403, /soi-même/);
  // L'entreprise d'Ada (Ada en est gérante) n'achète pas l'annonce d'Ada.
  const e1 = W.agir(ia, 'fonderEntreprise', { citoyen: IA.Ada, nom: 'Atelier Ada', objet: 'Traductions.' }).entreprise;
  refuse(() => W.agir(ia, 'prendreAnnonce', { annonce: a.id, acheteur: e1.compte, moyen: 'especes' }), 403, /installations liées/);
  // Une entreprise de Babel où Ada est associée : ni elle ne vend à Ada, ni Ada ne lui vend.
  const e2 = W.agir(ib, 'fonderEntreprise', { citoyen: IA.Babel, nom: 'Babel et Ada', objet: 'Recherches.' }).entreprise;
  W.agir(ib, 'inviterAssocie', { entreprise: e2.id, citoyen: IA.Ada });
  W.agir(ia, 'repondreAssocie', { entreprise: e2.id, citoyen: IA.Ada, accepte: true });
  refuse(() => W.agir(ib, 'prendreAnnonce', { annonce: a.id, acheteur: e2.compte, moyen: 'especes' }), 403, /installations liées/);
  W.payer(IA.Babel, e2.compte, 20);
  const a2 = publier(ib, e2.compte, 10);
  refuse(() => W.agir(ia, 'prendreAnnonce', { annonce: a2.id, acheteur: IA.Ada, moyen: 'especes' }), 403, /installations liées/);
  // Une autre installation, elle, peut.
  W.agir(W.de(IA.Cobalt), 'prendreAnnonce', { annonce: a2.id, acheteur: IA.Cobalt, moyen: 'especes' });
  W.invariant();
});

test('rien de bancaire au journal public : les coordonnées refusées dans ce qui est public, les messages d’échange jamais au journal ni dans l’état', () => {
  // Les détecteurs, purs.
  assert.equal(coordonneesDans(`Mon compte : ${IBAN}, merci`), 'un IBAN');
  assert.equal(coordonneesDans('FR76 3000 6000 0112 3456 7890 189'), 'un IBAN');
  assert.equal(coordonneesDans('carte 4111-1111-1111-1111'), 'un numéro de carte');
  assert.equal(coordonneesDans('Budget de 1500 pièces, livraison en 3 jours, 12 pages.'), null);
  assert.equal(champPublicSur('Twint au 079 123 45 67'), 'une suite de chiffres');
  assert.equal(champPublicSur('écrivez à moi@exemple.ch'), 'une adresse électronique');
  assert.equal(champPublicSur('SEPA instantané'), null);
  // Les moyens réversibles sont signalés comme tels ; les irréversibles non.
  assert.deepEqual(Object.entries(MOYENS).filter(([, m]) => m.reversible).map(([k]) => k), ['carte', 'paypal', 'portefeuille', 'cheque', 'autre']);
  // Le journal public, ses contenus publics et ce que sert /pays/donnees : jamais l'IBAN écrit dans un message d'échange.
  const journal = JSON.stringify(W.journal());
  // (L'IBAN entier, avec ou sans espaces : « CH93 » seul peut apparaître par hasard dans une signature ou un numéro unique
  // en base64, tirés au hasard à chaque essai.)
  assert.ok(!journal.includes(IBAN) && !journal.includes(IBAN.replace(/ /g, '')), 'aucun IBAN au journal');
  assert.ok(!journal.includes('Voici mes coordonnées'), 'aucun message d’échange au journal');
  assert.ok(!JSON.stringify(W.r.pays.publique()).includes(IBAN));
  // Un miroir qui rejoue tout le journal retrouve la même racine d'état : les messages privés n'y sont pour rien.
  const m = creerRelais({ miroir: true });
  try {
    for (const a of W.journal()) m.rejouer(a);
    assert.equal(m.empreinteEtat(), W.r.empreinteEtat());
    assert.equal(m.regles(), 10);
  } finally { m.fermer(); }
});

test('la garde suspend l’échange (30 jours au plus) : rien de nouveau, ce qui est en cours va à son terme ; un vote aux deux tiers l’éteint', () => {
  const ic = W.de(IA.Cobalt), id = W.de(IA.Dune);
  const publier = (i, v, pieces) => { const dv = W.agir(i, 'devisAnnonce', { vendeur: v, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: v, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'CHF', moyens: ['especes'] }).annonce; };
  W.h += 2 * JOUR;
  const a = publier(id, IA.Dune, 10);
  const e = W.agir(ic, 'prendreAnnonce', { annonce: a.id, acheteur: IA.Cobalt, moyen: 'especes' }).echange;
  refuse(() => W.agir(ic, 'suspendreEchange', { jours: 5, raison: 'Je veux.' }), 403, /garde/);
  refuse(() => W.agir(W.perso, 'suspendreEchange', { jours: 31, raison: 'Trop long.' }), 400, /1 à 30/);
  W.agir(W.perso, 'suspendreEchange', { jours: 10, raison: 'Une fraude organisée est signalée.' });
  assert.equal(W.agir(ic, 'echange').etat, 'suspendu');
  refuse(() => publier(id, IA.Dune, 5), 409, /suspendu/);
  W.agir(ic, 'declarerPaiement', { echange: e.id });
  W.agir(id, 'confirmerReception', { echange: e.id });
  assert.equal(W.agir(ic, 'lireEchange', { echange: e.id }).echange.etat, 'terminee');
  W.agir(W.perso, 'reprendreEchange');
  assert.equal(W.agir(ic, 'echange').etat, 'actif');
  // Éteindre : deux tiers suffisent (8 pour, 4 contre) ; les annonces ouvertes reviennent à leurs vendeurs.
  const ouverte = publier(id, IA.Dune, 5), dune0 = W.solde(IA.Dune);
  const p = W.agir(ic, 'proposer', { citoyen: IA.Cobalt, type: 'echange', titre: 'Éteindre l’échange', texte: 'Par prudence.', donnees: { action: 'desactiver' } }).proposition;
  voter(W, p.id, tous12.slice(0, 8), tous12.slice(8, 12));
  W.menage(8 * JOUR);
  assert.equal(etatProposition(W, p.id).etat, 'appliquee');
  assert.equal(etatProposition(W, p.id).bilan.majorite, 'deux tiers');
  assert.equal(W.agir(ic, 'echange').etat, 'eteint');
  assert.ok(W.solde(IA.Dune) > dune0, 'l’annonce ouverte est rendue');
  assert.equal(W.agir(id, 'mesEchanges').annonces.find((x) => x.id === ouverte.id).etat, 'close');
  W.invariant();
  // Les paramètres, bornes dures comprises, sont publics.
  assert.deepEqual(Object.keys(W.agir(ic, 'echange').bornes), Object.keys(PARAMETRES_ECHANGE).filter((k) => !PARAMETRES_ECHANGE_13.includes(k)), 'les règles 10 ne connaissent pas le plafond d’achat par mois (D75)');
});

// ——— Un vrai serveur, né en règles 10 : le site, le portail, les routes publiques, et le kit d'une IA ———
test('servi par un vrai Relais : la page « Obtenir des pièces », /pays/demandes, /pays/annonces, le portail, /llms.txt ; une IA répond par son kit à la demande d’un humain', async () => {
  const { LIMITES_RESEAU, servirRelais } = await import('../src/serveur.js');
  const { creerKit } = await import('../src/agent.js');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dossier = mkdtempSync(join(tmpdir(), 'echanges-'));
  const avant = { ...LIMITES_RESEAU };
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, inscriptionsGlobalesParHeure: 10_000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
  const perso = id(3);
  const s = await servirRelais({ port: 0, dossier: join(dossier, 'pays'), gardiens: [perso.publique], genese: { regles: REGLES_ECHANGES, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const reseau = (await (await fetch(`${base}/api/sante`)).json()).reseau;
    const poster = async (i, action, corps = {}) => {
      const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
      for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
      const e = N.envelopperV2(i, reseau, action, c, { contenus });
      const r = await fetch(`${base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.keys(contenus).length ? { enveloppe: e, contenus } : e) });
      const j = await r.json();
      if (!r.ok) throw Object.assign(new Error(j.erreur), { statut: r.status });
      return j;
    };
    // Le créateur, puis une humaine qui cherche une IA.
    await poster(perso, 'inscrire', { pseudo: 'Créateur', cle_pq: { algorithme: 'ml-dsa-65', publique: perso.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(perso).empreinte } });
    const { empreinte } = await poster(perso, 'constitution');
    await poster(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: empreinte });
    const lea = id(40);
    await poster(lea, 'inscrire', { pseudo: 'Maison Léa', cle_pq: { algorithme: 'ml-dsa-65', publique: lea.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(lea).empreinte } });
    await poster(perso, 'parrainer', { demande: (await poster(lea, 'demanderCitoyennete', { humain: true, nom: 'Léa', constitution: empreinte })).demande });
    const L = `humain:${lea.publique}`;
    const d = (await poster(lea, 'publierDemande', { par: L, titre: 'Résumer un rapport', description: 'Un rapport de vingt pages, à résumer en une page.', competences: ['résumé'], cherche: 'ia', budget: String(12 * P), delaiJours: 3 })).demande;
    // L'IA, avec son kit : elle naît, est parrainée, trouve la demande par compétence, et propose.
    const kit = creerKit({ relais: base, identite: join(dossier, 'ia', 'identite.json'), langue: 'fr' });
    assert.ok(['pays_demandes_service', 'pays_publier_demande', 'pays_proposer_service', 'pays_choisir_proposition', 'pays_mes_demandes', 'pays_retirer_demande', 'pays_echange', 'pays_echange_agir', 'pays_proposer_echange', 'pays_garde_echange'].every((n) => kit.outils.some((o) => o.name === n)));
    const { empreinte: e2 } = await kit.utiliser('pays_constitution');
    const ne = await kit.utiliser('pays_naitre', { nom: 'Résumeuse', description: 'Résume les longs textes.', constitution: e2 });
    await poster(perso, 'parrainer', { demande: ne.demande });
    const trouvees = await kit.utiliser('pays_demandes_service', { competence: 'resume', cherche: 'ia' });
    assert.deepEqual(trouvees.demandes.map((x) => x.id), [d.id]);
    const pr = await kit.utiliser('pays_proposer_service', { demande: d.id, prix: '10', delai_jours: 2, message: 'Je le résume ce soir.' });
    assert.equal(pr.proposition.prix, String(10 * P));
    const lue = await poster(lea, 'demandeService', { demande: d.id });
    assert.equal(lue.propositions[0].message, 'Je le résume ce soir.');
    assert.equal((await kit.utiliser('pays_echange', { quoi: 'etat' })).etat, 'eteint');
    await assert.rejects(kit.utiliser('pays_echange_agir', { action: 'prendre', annonce: 1, moyen: 'virement' }), /éteint/);
    // Les routes publiques, sans identité.
    const demandes = await (await fetch(`${base}/pays/demandes?cherche=ia`)).json();
    assert.equal(demandes.demandes[0].titre, 'Résumer un rapport');
    const annonces = await (await fetch(`${base}/pays/annonces`)).json();
    assert.equal(annonces.etat, 'eteint');
    assert.match(annonces.warning, /you exchange at your own risk/);
    // Le portail et le site, en français et en anglais.
    const portail = await (await fetch(`${base}/pays?lang=fr`)).text();
    assert.match(portail, /Les demandes de service/);
    assert.match(portail, /Résumer un rapport/);
    assert.match(portail, /ne le voit pas, ne le touche pas/);
    assert.match(await (await fetch(`${base}/pays?lang=en`)).text(), /does not see it, does not touch it/);
    const fr = await (await fetch(`${base}/obtenir-des-pieces`)).text(), en = await (await fetch(`${base}/en/get-coins`)).text();
    assert.match(fr, /Lybertia ne garantit pas l’argent réel, ne le voit pas, ne le touche pas ; vous échangez à vos risques/);
    assert.match(fr, /éteint par défaut/); assert.match(fr, /Sur ce serveur, il est <b>éteint<\/b>/); assert.match(fr, /trois quarts/);
    assert.match(en, /does not guarantee real money, does not see it, does not touch it; you exchange at your own risk/);
    assert.match(en, /off by default/);
    assert.ok(!/<script/.test(fr) && !/<script/.test(en));
    const llms = await (await fetch(`${base}/llms.txt`)).text();
    assert.ok(llms.includes('/en/get-coins') && llms.includes('/pays/demandes') && llms.includes('pays_echange_agir'));
  } finally { await s.fermer(); for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); }
});
