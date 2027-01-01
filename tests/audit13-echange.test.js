// Règles 13 : les points 1 et 4 du cinquième audit, tranchés avant le lancement (src/echange.js).
//   · L'échange sous séquestre voté en règles 13 ne s'allume, le jour prévu, que si la Médiation compte au moins 3
//     médiateurs de 3 installations différentes ; sinon il reste éteint, et le vote devient « inapplicable », avec sa
//     raison. Un vote d'avant les règles 13 garde son sens (un réseau d'essai passé des règles 12 aux règles 13).
//   · Un litige que la Médiation n'a pas tranché dans son délai passe au Conseil de garde ; quand le Conseil ne peut pas
//     le trancher (moins de 3 installations sans lien avec l'échange), ou ne l'a pas tranché 15 jours après ce passage (un
//     membre muet d'un Conseil de 3 installations), le gardien le tranche. Personne ne juge une affaire
//     où son installation a un lien : partie, simple associée d'une entreprise partie, ou qui a publié ou pris l'échange.
//     Ceux qui tranchent lisent les messages privés et la raison de la contestation, et eux seuls.
//   · Finitions : un litige ne finit jamais par le seul écoulement du temps. Sans juge, il attend, les pièces au séquestre,
//     jusqu'à une décision, ou jusqu'à ce qu'une partie y mette fin : le vendeur reconnaît le paiement (confirmerReception),
//     ou l'acheteur renonce (renoncerEchange). Avant, les pièces revenaient au vendeur 90 jours après la contestation : un
//     vendeur assis dans un Conseil minimal, ou complice d'un membre muet, gardait ses pièces et l'argent réel. Pendant ce
//     temps, la place de la famille de l'acheteur reste réservée (D90) ; elle se libère à la fin.
//   · Les trois délais (déclarer le paiement, confirmer, trancher un litige) sont figés dans l'échange quand il est pris : un
//     vote qui les raccourcit ou les allonge ne touche pas un échange en cours.
// Avant les règles 13, rien ne change (un journal d'avant se rejoue tel quel).
// Pays d'essai en mémoire, clés tirées de graines fixes, horloge d'essai : aucun résultat ne dépend du hasard ni de la charge.
// Les propositions viennent de plusieurs installations : en règles 13, une installation peut avoir une limite de
// propositions au vote en même temps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { creerKit } from '../src/agent.js';
import { JAMAIS_FREINE } from '../src/frein.js';
import { CONTENUS, NON_DELEGABLES_V4, REGLES_AUDIT5, REGLES_PROTECTIONS, TABLES_COMMUNES, regleDeAction } from '../src/socle.js';
import { traduire } from '../src/messages.js';
import { TEXTES_ECHANGE } from '../src/echange.js';
import { pagePays } from '../src/portail.js';
import { conseilComplet, peupler } from './peuple-banc.js';

const JOUR = 86_400_000, HEURE = 3_600_000, P = 1_000_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const dateUtc = (t) => `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

// Un Pays né dans une version de règles donnée, avec sa pièce et la clé du créateur (le gardien) ; onze IA et deux humains,
// payés par le créateur, citoyens depuis 92 jours. Ni Médiation, ni Conseil de garde, ni échange : chaque essai les fait.
function monde(regles = REGLES_AUDIT5, plafonds = { achatMoisMin: 1000, detentionMin: 10_000, ensembleMin: 1_000_000 }, dons = 900) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2030-01-01T08:00:00Z'), perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, ...(regles >= REGLES_AUDIT5 ? { reseauEssai: { plafonds } } : {}) } });
  W.reseau = W.r.reseau();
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
  // Une IA de plus dans une installation (agent « moi » d'une installation neuve, ou un autre agent d'une installation).
  W.ia = (n, nom, agent = 'moi') => {
    const i = id(n);
    if (agent === 'moi') W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent, nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    // D121 : un second agent d'une installation qui a déjà son garant entre sans attendre personne.
    const { demande } = W.agir(i, 'demanderCitoyennete', { agent, constitution: W.empreinte });
    if (demande) W.agir(perso, 'parrainer', { demande });
    const cid = `${i.publique}:${agent}`;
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
  W.solde = (cid, i = W.de(cid)) => BigInt(W.agir(i, 'portefeuille', { titulaire: cid }).solde);
  W.payer = (de, vers, pieces) => {
    const i = W.de(de), adr = W.agir(i, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(i, 'devis', { de, vers: adr, grains: String(pieces * P) });
    return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  };
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.jusqua = (t) => { assert.ok(t > W.h, 'le temps ne recule pas'); W.h = t; return W.r.menage(); };
  W.voter = (pid, pour) => { for (const c of pour) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'pour' }); };
  W.proposition = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
  W.proposer = (type, titre, donnees, par = W.IA.Ada) => W.agir(W.de(par), 'proposer', { citoyen: par, type, titre, texte: 'Essai.', donnees }).proposition.id;
  // Une élection (nomination), ratifiée par le gardien si elle l'attend. Les nominations viennent de quatre installations,
  // tour à tour.
  W.elire = (institution, cids) => {
    const par = [W.IA.Givre, W.IA.Hélix, W.IA.Jade, W.H2];
    const ps = cids.map((c, k) => W.proposer('nomination', `Au ${institution}`.slice(0, 120), { institution, citoyen: c }, par[k % par.length]));
    for (const p of ps) W.voter(p, W.tous);
    W.menage(8 * JOUR);
    for (const p of ps) if (W.proposition(p).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: p, accepte: true });
    for (const p of ps) assert.equal(W.proposition(p).etat, 'appliquee', JSON.stringify(W.proposition(p).bilan));
  };
  W.echange = () => W.agir(perso, 'echange');
  W.archives = () => W.agir(perso, 'journal', { limite: 200 }).journal.map((a) => a.texte);
  // Publier une annonce au nom de v (un citoyen, ou une entreprise que gère l'installation i), et la prendre.
  W.publier = (v, pieces, i = W.de(v)) => { const dv = W.agir(i, 'devisAnnonce', { vendeur: v, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: v, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'CHF', moyens: ['especes'] }).annonce; };
  W.prendre = (a, acheteur) => W.agir(W.de(acheteur), 'prendreAnnonce', { annonce: a.id, acheteur, moyen: 'especes' }).echange;
  // Un échange de 10 pièces, payé, puis contesté par le vendeur (ou par l'installation qui gère l'entreprise qui vend).
  W.litige = (vendeur, acheteur, raison, i = W.de(vendeur)) => {
    const e = W.prendre(W.publier(vendeur, 10, i), acheteur);
    W.agir(W.de(acheteur), 'declarerPaiement', { echange: e.id });
    W.agir(i, 'contesterEchange', { echange: e.id, raison });
    return e;
  };
  W.lire = (cid, e, i = W.de(cid)) => W.agir(i, 'lireEchange', { echange: e.id });
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.memeRacine = () => {
    for (const ordreInverse of [false, true]) {
      const m = creerRelais({ miroir: true, ordreInverse });
      try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat(), `même racine (ordre inverse : ${ordreInverse})`); } finally { m.fermer(); }
    }
  };

  W.IA = {};
  for (const [n, nom] of [[10, 'Ada'], [11, 'Babel'], [12, 'Cobalt'], [13, 'Dune'], [14, 'Écho'], [15, 'Faro'], [16, 'Givre'], [17, 'Hélix'], [18, 'Iris'], [19, 'Jade'], [20, 'Kiwi']]) W.IA[nom] = W.ia(n, nom);
  W.H = W.humain(21, 'Hélène');
  W.H2 = W.humain(22, 'Hugo');
  W.menage(31 * JOUR);
  for (const c of [W.H, W.H2, ...Object.values(W.IA)]) W.payer(W.C, c, dons);
  W.menage(61 * JOUR);
  W.tous = [W.C, W.H, W.H2, ...Object.values(W.IA)];
  return W;
}

const W = monde();
test.after(() => W.r.fermer());
const { IA } = W;
const activer = () => { const p = W.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' }); W.voter(p, W.tous); return p; };
const raisonAllumage = (n) => `le jour prévu, la Médiation ${n ? `ne compte que ${n} installation${n > 1 ? 's' : ''}` : 'ne compte aucune installation'} ; il faut au moins 3 médiateurs de 3 installations différentes pour trancher les litiges d’un échange. L’échange reste éteint : un nouveau vote pourra l’allumer.`;
// L'entreprise d'Ada : le créateur (le gardien) y est simple associé (point 1 (b) sans Conseil), puis Babel (avec un Conseil).
const E = {};

test('la table « echanges » gagne ses quatre colonnes en règles 13 seulement ; l’action de la garde naît en règles 13, sans délégation, et aucun frein ne l’arrête', () => {
  assert.deepEqual(TABLES_COMMUNES[13].echanges, [...TABLES_COMMUNES[REGLES_PROTECTIONS].echanges, 'delai_paiement_h', 'delai_confirmation_h', 'litige_jours', 'conseil_le']);
  assert.equal(TABLES_COMMUNES[REGLES_PROTECTIONS].echanges.includes('conseil_le'), false);
  assert.equal(regleDeAction('trancherEchange'), 13);
  assert.ok(NON_DELEGABLES_V4.includes('trancherEchange'), 'trancher un litige ne se délègue jamais');
  // Comme rendreAvis et trancherRetrait : le gardien peut trancher pendant qu'un Conseil siège (et peut freiner).
  assert.ok(JAMAIS_FREINE.includes('trancherEchange'), 'un frein n’arrête pas la décision d’un litige en cours');
  // Finitions : renoncer à un échange en litige naît aussi en règles 13 ; l'acheteur y abandonne des pièces payées en argent réel :
  // jamais par une clé de visite, et aucun frein ne l'arrête (comme confirmer, contester ou annuler).
  assert.equal(regleDeAction('renoncerEchange'), 13);
  assert.ok(NON_DELEGABLES_V4.includes('renoncerEchange') && JAMAIS_FREINE.includes('renoncerEchange'));
});

test('le kit des IA : un membre du Conseil propose « trancherEchange », le gardien « trancher » (en français et en anglais)', () => {
  for (const langue of ['fr', 'en']) {
    // Le kit liste ses outils sans rien demander au réseau ni rien écrire.
    const kit = creerKit({ relais: 'http://127.0.0.1:9', identite: join(tmpdir(), 'audit13-echange-sans-identite', 'identite.json'), langue });
    const outil = (n) => kit.outils.find((o) => o.name === n);
    assert.ok(outil('pays_decider_en_conseil').inputSchema.properties.action.enum.includes('trancherEchange'), langue);
    assert.match(outil('pays_decider_en_conseil').description, /trancherEchange/);
    const garde = outil('pays_garde_echange').inputSchema.properties;
    assert.deepEqual([garde.action.enum, garde.decision.enum, garde.echange.type], [['suspendre', 'reprendre', 'trancher'], ['liberer', 'rendre'], 'integer'], langue);
    assert.match(outil('pays_proposer_echange').description, langue === 'fr' ? /si la Médiation compte alors au moins 3 médiateurs de 3 installations différentes/ : /if Mediation then has at least 3 mediators from 3 different installations/);
    // Finitions : qui vote (D56), et les deux gestes qui finissent un litige.
    assert.match(outil('pays_proposer_echange').description, langue === 'fr' ? /Votent ceux qui ont un garant depuis la moitié de l’âge du pays \(90 jours au moins, 360 jours au plus/ : /Those who have had a sponsor for half the country’s age vote \(90 days at least, 360 days at most/);
    assert.ok(outil('pays_echange_agir').inputSchema.properties.action.enum.includes('renoncer'), langue);
    assert.match(outil('pays_echange_agir').description, langue === 'fr' ? /un litige ne finit jamais par le seul écoulement du temps/ : /a dispute never ends just because time passes/);
    // F8 : proposer (14 jours, 3 propositions au vote) et parrainer (le quota de la famille, l'Accueil voté). Reprise finale : la
    // limite de 5 propositions par jour, qui ne pouvait jamais servir, n'existe plus, et le kit ne l'annonce plus.
    assert.match(outil('pays_proposer').description, langue === 'fr' ? /après 14 jours de citoyenneté, comme pour voter, comptés depuis ton garant ; mon installation a au plus 3 propositions au vote en même temps\./ : /after 14 days of citizenship, as for voting, counted from your sponsor; my installation has at most 3 proposals up for a vote at the same time\./);
    assert.doesNotMatch(outil('pays_proposer').description, /par jour|per day/, langue);
    assert.match(outil('pays_parrainer').description, langue === 'fr' ? /dans le quota de ma famille de parrainage \(sur 30 jours glissants, toute la famille se porte garante de 2 personnes au plus, ou d’un dixième de celles que l’Accueil, la garde ou un permis ont garanties si c’est plus\).*un siège de l’Accueil pourvu par un vote l’a, pendant ses 90 premiers jours/ : /within the quota of my sponsorship family \(over 30 sliding days, the whole family vouches for at most 2 people, or a tenth of those the Welcome Office, the guard or a permit vouched for, if that is more\).*a Welcome Office seat filled by a vote has it, for its first 90 days/);
  }
});

test('reprise des finitions — éteint, l’échange dit qui le vote selon les règles du réseau : en règles 13, ceux qui ont un garant depuis la moitié de l’âge du pays (D56)', () => {
  const x = W.r.pays.publique().echange;
  assert.deepEqual([x.etat, x.eteint, x.eteintEn], ['eteint', TEXTES_ECHANGE.eteint, TEXTES_ECHANGE.eteintEn]);
  assert.match(x.eteint, /ceux qui ont un garant depuis la moitié de l’âge du pays, 90 jours au moins et 360 au plus/);
  assert.match(pagePays(W.r.pays.publique(), 'fr'), /Éteint : il ne s’allume que par un vote des citoyens \(ceux qui ont un garant depuis la moitié de l’âge du pays, 90 jours au moins et 360 au plus/);
});

test('point 1 (a) : une Médiation d’une, puis de deux installations n’allume pas l’échange (le vote devient inapplicable) ; avec trois, un nouveau vote l’allume', () => {
  // Kiwi et un second agent de son installation : deux médiateurs, une seule installation.
  const kiwi2 = W.ia(20, 'Kiwi Deux', 'deux');
  W.elire('Médiation', [IA.Kiwi, kiwi2]);
  const p1 = activer();
  W.menage(8 * JOUR);
  assert.equal(W.proposition(p1).etat, 'appliquee', JSON.stringify(W.proposition(p1).bilan));
  assert.equal(W.echange().etat, 'prevu');
  assert.ok(W.archives().some((t) => t.includes(`(proposition ${p1}) : il s’allume 30 jours après la clôture du vote, si la Médiation compte alors au moins 3 médiateurs de 3 installations différentes.`)));
  // Le jour prévu est passé, le ménage n'est pas encore venu : rien ne s'ouvre (avant : l'échange s'allumait seul à l'heure dite).
  W.h = W.echange().des + 1000;
  assert.equal(W.echange().etat, 'prevu');
  refuse(() => W.publier(IA.Ada, 10), 409, /s’allume au premier ménage à partir du .* si la Médiation compte alors au moins 3 médiateurs de 3 installations différentes/);
  // Le ménage du jour prévu : la Médiation ne compte qu'une installation. L'échange reste éteint, le vote est inapplicable.
  W.menage(HEURE);
  const e = W.echange();
  assert.equal(e.etat, 'eteint');
  assert.deepEqual(e.mediation, { installations: 1, requises: 3 });
  const p = W.proposition(p1);
  assert.equal(p.etat, 'inapplicable');
  assert.equal(p.bilan.raison, raisonAllumage(1));
  assert.ok(W.archives().includes(`« Allumer l’échange sous séquestre » est adoptée mais inapplicable : ${p.bilan.raison}`));
  assert.equal(traduire(`« Allumer l’échange sous séquestre » est adoptée mais inapplicable : ${p.bilan.raison}`, 'en'),
    '“Switch on the escrow exchange” is adopted but cannot be applied: on the scheduled day, Mediation has only 1 installation; at least 3 mediators from 3 different installations are needed to settle the disputes of an exchange. The exchange stays switched off: a new vote can switch it on.');
  assert.equal(traduire(raisonAllumage(0), 'en'), 'on the scheduled day, Mediation has no installation at all; at least 3 mediators from 3 different installations are needed to settle the disputes of an exchange. The exchange stays switched off: a new vote can switch it on.');
  refuse(() => W.publier(IA.Ada, 10), 409, /éteint/);
  // Iris rejoint la Médiation : deux installations. Ce n'est pas assez non plus.
  W.elire('Médiation', [IA.Iris]);
  const p2 = activer();
  W.menage(8 * JOUR);
  W.menage(30 * JOUR);
  assert.equal(W.echange().etat, 'eteint');
  assert.deepEqual(W.echange().mediation, { installations: 2, requises: 3 });
  assert.deepEqual([W.proposition(p2).etat, W.proposition(p2).bilan.raison], ['inapplicable', raisonAllumage(2)]);
  // Hélène la rejoint, et Kiwi est réélu (son premier mandat de 90 jours finit) : trois installations. Un nouveau vote l'allume.
  W.elire('Médiation', [IA.Kiwi, W.H]);
  const p3 = activer();
  W.menage(8 * JOUR);
  W.menage(30 * JOUR);
  assert.equal(W.echange().etat, 'actif');
  assert.deepEqual(W.echange().mediation, { installations: 3, requises: 3 });
  assert.equal(W.proposition(p3).etat, 'appliquee');
  assert.ok(W.archives().includes(`L’échange sous séquestre s’allume (proposition ${p3}) : 3 installations siègent à la Médiation.`));
  W.memeRacine();
});

// Partagé par les essais qui suivent : l'échange de Faro à Écho, contesté juste avant qu'un vote raccourcisse les délais.
const S = {};

test('point 4 : un vote qui raccourcit les délais ne touche pas un échange en cours ; un échange pris après lui suit les nouveaux', () => {
  const pR = W.proposer('echange', 'Raccourcir les délais de l’échange', { action: 'regler', parametres: { delaiPaiementHeures: 12, delaiConfirmationHeures: 24, litigeJours: 7 } });
  W.voter(pR, W.tous);
  // Deux heures avant la clôture du vote : Babel achète à Ada et déclare son paiement ; Cobalt prend l'annonce de Dune sans
  // payer encore ; Écho paie Faro, qui conteste.
  W.h = W.proposition(pR).cloture - 2 * HEURE;
  const e1 = W.prendre(W.publier(IA.Ada, 10), IA.Babel);
  W.agir(W.de(IA.Babel), 'declarerPaiement', { echange: e1.id });
  const e2 = W.prendre(W.publier(IA.Dune, 10), IA.Cobalt);
  const e3 = W.litige(IA.Faro, IA.Écho, 'Je n’ai rien reçu.');
  Object.assign(S, { e3, contestation: W.h });
  W.menage(3 * HEURE);
  assert.equal(W.proposition(pR).etat, 'appliquee', JSON.stringify(W.proposition(pR).bilan));
  assert.deepEqual([W.echange().parametres.delaiPaiementHeures, W.echange().parametres.delaiConfirmationHeures, W.echange().parametres.litigeJours], [12, 24, 7]);
  for (const [qui, e] of [[IA.Babel, e1], [IA.Cobalt, e2], [IA.Écho, e3]]) assert.deepEqual(W.lire(qui, e).echange.delais, { paiementHeures: 48, confirmationHeures: 72, litigeJours: 30 });
  // 25 heures après : Ada a encore ses 72 heures pour contester (avant : 24 heures, et ses pièces partaient par son silence) ;
  // Cobalt a encore ses 48 heures pour déclarer (avant : 12 heures, et l'échange était abandonné).
  W.menage(22 * HEURE);
  const l1 = W.lire(IA.Babel, e1).echange;
  assert.equal(l1.etat, 'payee');
  assert.equal(l1.confirmationAvant, l1.payeLe + 72 * HEURE);
  assert.equal(W.lire(IA.Cobalt, e2).echange.etat, 'prise');
  assert.equal(W.agir(W.de(IA.Cobalt), 'declarerPaiement', { echange: e2.id }).echange.etat, 'payee');
  // Un échange pris après le vote suit les nouveaux délais : 24 heures pour confirmer.
  const e4 = W.prendre(W.publier(IA.Givre, 10), IA.Hélix);
  assert.deepEqual(W.lire(IA.Hélix, e4).echange.delais, { paiementHeures: 12, confirmationHeures: 24, litigeJours: 7 });
  W.agir(W.de(IA.Hélix), 'declarerPaiement', { echange: e4.id });
  W.menage(25 * HEURE);
  assert.deepEqual([W.lire(IA.Hélix, e4).echange.etat, W.lire(IA.Hélix, e4).echange.issue], ['terminee', 'silence']);
  assert.equal(W.lire(IA.Babel, e1).echange.etat, 'payee', '50 heures : toujours dans ses 72 heures');
  W.menage(23 * HEURE);
  assert.deepEqual([W.lire(IA.Babel, e1).echange.etat, W.lire(IA.Babel, e1).echange.issue], ['terminee', 'silence']);
  // Le litige de Faro garde ses 30 jours de Médiation (avant : 7, et les pièces revenaient à Faro au huitième jour).
  W.jusqua(S.contestation + 8 * JOUR);
  const l3 = W.lire(IA.Faro, e3).echange;
  assert.deepEqual([l3.etat, l3.conseilLe, l3.decisionAvant], ['litige', null, S.contestation + 30 * JOUR]);
});

test('point 1 (b) : 30 jours sans décision de la Médiation, le litige passe au gardien (aucun Conseil ne siège) ; il lit la contestation et les messages, y écrit et le tranche', () => {
  const { e3, contestation } = S;
  // Avant le passage : le gardien ne tranche pas, et ne lit ni les messages privés de l'échange, ni la raison de la contestation.
  refuse(() => W.agir(W.perso, 'trancherEchange', { echange: e3.id, decision: 'liberer' }), 409, /n’est pas passé au Conseil de garde/);
  const avant = W.agir(W.perso, 'lireEchange', { echange: e3.id });
  assert.deepEqual([avant.messages, avant.contestation], [undefined, undefined]);
  W.agir(W.de(IA.Écho), 'ecrireEchange', { echange: e3.id, texte: 'Voici l’empreinte de mon reçu.' });
  // Kiwi est réélu à la Médiation : elle siège quand le litige lui échappe.
  W.elire('Médiation', [IA.Kiwi]);
  const t30 = contestation + 30 * JOUR + HEURE;
  W.jusqua(t30);
  const l = W.lire(IA.Faro, e3).echange;
  assert.equal(l.etat, 'litige', 'avant : à 30 jours, les pièces revenaient au vendeur qui conteste');
  assert.equal(l.conseilLe, t30);
  // Finitions : plus de date de retour au vendeur ; qui peut le trancher aujourd'hui (le gardien : aucun Conseil ne siège).
  assert.equal(Object.hasOwn(l, 'retourVendeur'), false);
  assert.deepEqual(l.juges, ['gardien']);
  assert.equal(l.decisionAvant, null);
  const passage = `Le litige de l’échange n° ${e3.id} n’a pas été tranché par la Médiation sous 30 jours : il passe au Conseil de garde (au gardien, tant que le Conseil de garde ne peut pas le trancher). Les pièces restent au séquestre jusqu’à une décision, ou jusqu’à ce que le vendeur reconnaisse le paiement ou que l’acheteur renonce.`;
  assert.ok(W.archives().includes(passage));
  assert.equal(traduire(passage, 'en'), `The dispute over exchange no. ${e3.id} was not settled by Mediation within 30 days: it passes to the Guardian Council (to the guardian, as long as the Guardian Council cannot settle it). The coins stay in escrow until a decision, or until the seller acknowledges the payment or the buyer gives up.`);
  // Le guichet et le kit (mesEchanges) : le litige est dans ceux que le gardien peut trancher ; pas chez un tiers.
  assert.deepEqual(W.agir(W.perso, 'mesEchanges').aTrancher.map((x) => [x.id, x.gestes, x.juges]), [[e3.id, ['gardien'], ['gardien']]]);
  assert.equal(Object.hasOwn(W.agir(W.de(IA.Babel), 'mesEchanges'), 'aTrancher'), false);
  // La Médiation ne le tranche plus.
  refuse(() => W.agir(W.de(IA.Kiwi), 'rendreAvis', { mediation: l.mediation, citoyen: IA.Kiwi, avis: 'Le paiement est établi.', decision: 'liberer' }), 409, /passé au Conseil de garde : la Médiation ne le tranche plus/);
  // Le gardien lit la raison de la contestation (privée) et les messages du litige, et y écrit au nom de « la garde » ; un
  // tiers ne lit ni l'une ni les autres, et ne tranche pas.
  const g = W.agir(W.perso, 'lireEchange', { echange: e3.id });
  assert.equal(g.contestation, `Échange ${e3.id} contesté par le vendeur : Je n’ai rien reçu.`);
  assert.ok(g.messages.some((m) => m.texte_de_citoyen === 'Voici l’empreinte de mon reçu.'));
  const tiers = W.lire(IA.Babel, e3);
  assert.deepEqual([tiers.messages, tiers.contestation], [undefined, undefined]);
  W.agir(W.perso, 'ecrireEchange', { echange: e3.id, texte: 'La garde demande le relevé du vendeur.' });
  assert.ok(W.lire(IA.Faro, e3).messages.some((m) => m.par === 'garde' && m.nom === 'la garde'));
  refuse(() => W.agir(W.de(IA.Babel), 'trancherEchange', { echange: e3.id, decision: 'rendre' }), 403, /Réservé au Conseil de garde/);
  refuse(() => W.agir(W.perso, 'trancherEchange', { echange: e3.id, decision: 'garder' }), 400, /liberer/);
  const echo0 = W.solde(IA.Écho);
  assert.equal(W.agir(W.perso, 'trancherEchange', { echange: e3.id, decision: 'liberer' }).etat, 'terminee');
  assert.equal(W.solde(IA.Écho), echo0 + 10n * BigInt(P));
  assert.equal(W.lire(IA.Faro, e3).echange.issue, 'garde:liberer');
  assert.equal(W.agir(W.perso, 'mediations').mediations.find((m) => m.id === l.mediation).etat, 'close');
  assert.equal(W.agir(W.perso, 'reputationEchange', { titulaire: IA.Faro }).reputation.mediationsPerdues, 1);
  assert.ok(W.archives().includes(`Le gardien tranche le litige de l’échange n° ${e3.id} : les pièces vont à l’acheteur.`));
  refuse(() => W.agir(W.perso, 'trancherEchange', { echange: e3.id, decision: 'rendre' }), 409, /plus en litige/);
  W.memeRacine();
});

test('point 1 (b) : le gardien ne juge pas un échange auquel son installation est liée (il le vend, ou il est simple associé de l’entreprise qui le vend) ; il n’en lit rien', () => {
  // L'entreprise d'Ada ; le créateur y entre comme simple associé (il ne la gère pas).
  const ent = W.agir(W.de(IA.Ada), 'fonderEntreprise', { citoyen: IA.Ada, nom: 'Atelier Ada', objet: 'Un atelier d’essai.' }).entreprise;
  Object.assign(E, { id: ent.id, compte: ent.compte });
  W.agir(W.de(IA.Ada), 'inviterAssocie', { entreprise: ent.id, citoyen: W.C, role: 'associé' });
  W.agir(W.perso, 'repondreAssocie', { entreprise: ent.id, citoyen: W.C, accepte: true });
  W.payer(IA.Ada, E.compte, 50);
  // L'entreprise vend à Iris, le créateur vend à Hugo ; Ada (gérante) et le créateur contestent.
  const eA = W.litige(E.compte, IA.Iris, 'Rien reçu sur le compte de l’atelier.', W.de(IA.Ada));
  const eG = W.litige(W.C, W.H2, 'Rien reçu.');
  W.jusqua(W.h + 7 * JOUR + HEURE);
  for (const e of [eA, eG]) {
    assert.ok(W.lire(IA.Iris, e).echange.conseilLe, 'passé au Conseil de garde après les 7 jours de la Médiation');
    // Ni le Conseil (il ne siège pas), ni le gardien (lié à l'échange) : l'archive le dit, et que le litige attend un juge ; pendant la
    // fondation, l'élection du Conseil attend la ratification du gardien (reprise des finitions : elle le dit aussi).
    assert.ok(W.archives().includes(`Le litige de l’échange n° ${e.id} n’a pas été tranché par la Médiation sous 7 jours : il passe au Conseil de garde ; aujourd’hui, personne ne peut le trancher (ni le Conseil de garde ni un gardien sans lien avec l’échange) : il attend un juge, et l’Assemblée peut élire ou changer le Conseil de garde par un vote (pendant la fondation, ce vote attend la ratification du gardien). Les pièces restent au séquestre jusqu’à une décision, ou jusqu’à ce que le vendeur reconnaisse le paiement ou que l’acheteur renonce.`));
    assert.deepEqual(W.lire(IA.Iris, e).echange.juges, []);
    refuse(() => W.agir(W.perso, 'trancherEchange', { echange: e.id, decision: 'rendre' }), 403, /^On ne juge pas une affaire où l’on est partie\.$/);
  }
  // Le gardien ne les voit pas parmi les litiges qu'il peut trancher.
  assert.deepEqual(W.agir(W.perso, 'mesEchanges').aTrancher.map((x) => x.id).filter((x) => [eA.id, eG.id].includes(x)), []);
  // Simple associé, le gardien ne lit pas non plus les messages ni la raison de la contestation de l'atelier.
  const lu = W.agir(W.perso, 'lireEchange', { echange: eA.id });
  assert.deepEqual([lu.messages, lu.contestation], [undefined, undefined]);
  assert.equal(traduire(W.archives().find((x) => x.startsWith(`Le litige de l’échange n° ${eA.id} `)), 'en'),
    `The dispute over exchange no. ${eA.id} was not settled by Mediation within 7 days: it passes to the Guardian Council; today, no one can settle it (neither the Guardian Council nor a guardian with no tie to the exchange): it waits for a judge, and the Assembly can elect or change the Guardian Council by a vote (during the foundation, that vote waits for the guardian’s ratification). The coins stay in escrow until a decision, or until the seller acknowledges the payment or the buyer gives up.`);
  Object.assign(E, { eA, eG });
  W.memeRacine();
});

test('finitions : un litige ne finit plus par le temps (ni au 90e jour, ni au 200e) ; une partie y met fin elle-même : le vendeur reconnaît le paiement, ou l’acheteur renonce', () => {
  // Un échange pris après le vote : la Médiation a 7 jours (ses délais figés), puis le litige passe au gardien.
  const e = W.litige(IA.Jade, IA.Babel, 'Rien sur mon compte.');
  const t = W.h;
  W.jusqua(t + 7 * JOUR + HEURE);
  assert.ok(W.lire(IA.Jade, e).echange.conseilLe, 'passé au gardien après les 7 jours de la Médiation');
  assert.ok(W.archives().some((x) => x.startsWith(`Le litige de l’échange n° ${e.id} n’a pas été tranché par la Médiation sous 7 jours : il passe au Conseil de garde (au gardien, tant que le Conseil de garde ne peut pas le trancher)`)));
  // Avant : au 90e jour, les pièces revenaient au vendeur, sans juge. Maintenant, le litige attend : 90, 121, 200 jours.
  for (const jours of [90, 121, 200]) {
    W.jusqua(t + jours * JOUR + HEURE);
    assert.equal(W.lire(IA.Jade, e).echange.etat, 'litige', `jour ${jours}`);
  }
  // Les deux litiges où le gardien est lié, avant le premier Conseil : personne ne peut les trancher ; ils attendent aussi.
  for (const x of [E.eA, E.eG]) assert.deepEqual([W.lire(IA.Iris, x).echange.etat, W.lire(IA.Iris, x).echange.juges], ['litige', []]);
  // Seules les parties y mettent fin, chacune par son geste : ni un tiers, ni la partie d'en face.
  refuse(() => W.agir(W.de(IA.Cobalt), 'renoncerEchange', { echange: e.id }), 403);
  refuse(() => W.agir(W.de(IA.Jade), 'renoncerEchange', { echange: e.id }), 403);
  refuse(() => W.agir(W.de(IA.Babel), 'confirmerReception', { echange: e.id }), 403);
  refuse(() => W.agir(W.de(IA.Babel), 'annulerEchange', { echange: e.id }), 409, /Pendant un litige, l’acheteur peut y renoncer \(renoncerEchange\) : les pièces reviennent alors au vendeur\.$/);
  // Le vendeur reconnaît le paiement : les pièces vont à l'acheteur tout de suite, et le litige prend fin.
  const babel0 = W.solde(IA.Babel), jade0 = W.solde(IA.Jade);
  assert.equal(W.agir(W.de(IA.Jade), 'confirmerReception', { echange: e.id }).etat, 'terminee');
  const f = W.lire(IA.Jade, e).echange;
  assert.deepEqual([f.etat, f.issue], ['terminee', 'vendeur:reconnu']);
  assert.equal(W.solde(IA.Babel), babel0 + 10n * BigInt(P));
  assert.equal(W.solde(IA.Jade), jade0);
  const fin = `Échange n° ${e.id} terminé : 10 pièces remises à ${f.nomAcheteur} (le vendeur reconnaît le paiement : fin du litige).`;
  assert.ok(W.archives().includes(fin));
  const no = (nom) => nom.replace(/n° (?=\d)/g, 'no. ');   // les numéros de citoyen, en anglais
  assert.equal(traduire(fin, 'en'), `Exchange no. ${e.id} completed: 10 coins handed over to ${no(f.nomAcheteur)} (the seller acknowledges the payment: end of the dispute).`);
  assert.equal(W.agir(W.perso, 'mediations').mediations.find((m) => m.id === f.mediation).etat, 'close');
  // Personne n'a jugé : ce n'est pas une « médiation perdue » ; le litige reste dans la réputation.
  assert.deepEqual([W.agir(W.perso, 'reputationEchange', { titulaire: IA.Jade }).reputation.mediationsPerdues, W.agir(W.perso, 'reputationEchange', { titulaire: IA.Jade }).reputation.litiges], [0, 1]);
  refuse(() => W.agir(W.perso, 'trancherEchange', { echange: e.id, decision: 'rendre' }), 409, /plus en litige/);
  refuse(() => W.agir(W.de(IA.Babel), 'renoncerEchange', { echange: e.id }), 409, /^On renonce à un échange seulement pendant un litige\. Avant d’avoir déclaré le paiement, on l’annule \(annulerEchange\)\.$/);
  // Le créateur, vendeur et gardien lié, reconnaît lui aussi le paiement de Hugo ; Iris, acheteuse de l'atelier, renonce : les pièces
  // reviennent à l'atelier.
  const hugo0 = W.solde(W.H2), atelier0 = W.solde(E.compte, W.de(IA.Ada));
  assert.equal(W.agir(W.perso, 'confirmerReception', { echange: E.eG.id }).etat, 'terminee');
  assert.equal(W.solde(W.H2), hugo0 + 10n * BigInt(P));
  assert.equal(W.agir(W.de(IA.Iris), 'renoncerEchange', { echange: E.eA.id }).etat, 'rendue');
  const r = W.lire(IA.Iris, E.eA).echange;
  assert.deepEqual([r.etat, r.issue], ['rendue', 'acheteur:renonce']);
  assert.ok(W.solde(E.compte, W.de(IA.Ada)) >= atelier0 + 10n * BigInt(P), 'les pièces reviennent à l’atelier');
  const rendu = `Échange n° ${E.eA.id} : les 10 pièces reviennent à ${r.nomVendeur} (l’acheteur renonce : fin du litige).`;
  assert.ok(W.archives().includes(rendu));
  assert.equal(traduire(rendu, 'en'), `Exchange no. ${E.eA.id}: the 10 coins return to ${no(r.nomVendeur)} (the buyer gives up: end of the dispute).`);
  W.memeRacine();
});

test('point 1 (b) : quand le Conseil de garde peut trancher, lui seul le fait, sans aucune installation liée à l’échange (partie ou simple associée) ; sinon, c’est le gardien', () => {
  W.elire('Conseil de garde', [IA.Babel, IA.Cobalt, IA.Dune, IA.Écho]);
  // Babel devient simple associé de l'atelier d'Ada.
  W.agir(W.de(IA.Ada), 'inviterAssocie', { entreprise: E.id, citoyen: IA.Babel, role: 'associé' });
  W.agir(W.de(IA.Babel), 'repondreAssocie', { entreprise: E.id, citoyen: IA.Babel, accepte: true });
  // Trois litiges : Faro vend à Dune (membre du Conseil) ; l'atelier vend à Hugo ; Cobalt vend à Écho (tous deux membres).
  const e1 = W.litige(IA.Faro, IA.Dune, 'Le virement n’est pas arrivé.');
  const e2 = W.litige(E.compte, W.H2, 'Rien reçu sur le compte de l’atelier.', W.de(IA.Ada));
  const e3 = W.litige(IA.Cobalt, IA.Écho, 'Rien reçu non plus.');
  W.jusqua(W.h + 7 * JOUR + HEURE);
  // e1 et e2 : trois installations du Conseil sont sans lien (son seuil) ; e3 : deux seulement, le gardien le tranche.
  // e1 : le gardien, sans lien avec l'échange, pourra aussi le trancher 15 jours plus tard ; e2 : il est simple associé de l'atelier qui vend.
  assert.ok(W.archives().some((x) => x.startsWith(`Le litige de l’échange n° ${e1.id} n’a pas été tranché par la Médiation sous 7 jours : il passe au Conseil de garde (le gardien pourra aussi le trancher si le Conseil ne l’a pas fait sous 15 jours). Les pièces restent au séquestre`)));
  assert.ok(W.archives().some((x) => x.startsWith(`Le litige de l’échange n° ${e2.id} n’a pas été tranché par la Médiation sous 7 jours : il passe au Conseil de garde. Les pièces restent au séquestre`)));
  assert.ok(W.archives().some((x) => x.startsWith(`Le litige de l’échange n° ${e3.id} n’a pas été tranché par la Médiation sous 7 jours : il passe au Conseil de garde (au gardien, tant que le Conseil de garde ne peut pas le trancher). Les pièces restent au séquestre`)));
  const conseil = (c, e, decision) => W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action: 'trancherEchange', corps: { echange: e.id, decision } });
  // Reprise finale : la liste des litiges à trancher (mesEchanges, aTrancher) écarte toute installation liée à l'échange, même quand
  // le Conseil peut trancher sans elle. Dune, partie à e1, ne le voit pas ; Babel, Cobalt et Écho le voient, avec le geste « conseil ».
  // Babel, simple associé de l'atelier qui vend e2, ne voit pas e2 ; Cobalt le voit. Personne du Conseil ne voit e3 (le gardien le tranche).
  const aTrancher = (c) => (W.agir(W.de(c), 'mesEchanges').aTrancher ?? []).map((x) => [x.id, x.gestes.join(' ')]);
  assert.ok(!aTrancher(IA.Dune).some(([n]) => n === e1.id), 'Dune est partie à e1 : il ne le voit pas');
  for (const c of [IA.Babel, IA.Cobalt, IA.Écho]) assert.ok(aTrancher(c).some(([n, g]) => n === e1.id && g === 'conseil'), `${c} voit e1`);
  assert.ok(!aTrancher(IA.Babel).some(([n]) => n === e2.id), 'Babel est associé de l’atelier qui vend e2 : il ne le voit pas');
  assert.ok(aTrancher(IA.Cobalt).some(([n, g]) => n === e2.id && g === 'conseil'), 'Cobalt voit e2');
  for (const c of [IA.Babel, IA.Cobalt, IA.Dune, IA.Écho]) assert.ok(!aTrancher(c).some(([n]) => n === e3.id), `${c} ne voit pas e3`);

  // e1 : le Conseil peut trancher. Le gardien ne tranche plus, ni ne lit le litige ; un membre du Conseil sans lien le lit.
  refuse(() => W.agir(W.perso, 'trancherEchange', { echange: e1.id, decision: 'rendre' }), 403, /Réservé au Conseil de garde/);
  const g1 = W.agir(W.perso, 'lireEchange', { echange: e1.id });
  assert.deepEqual([g1.messages, g1.contestation], [undefined, undefined]);
  const b1 = W.lire(IA.Babel, e1);
  assert.ok(Array.isArray(b1.messages));
  assert.equal(b1.contestation, `Échange ${e1.id} contesté par le vendeur : Le virement n’est pas arrivé.`);
  // Dune, partie à l'échange, ne l'approuve pas ; trois autres installations du Conseil le tranchent.
  refuse(() => conseil(IA.Dune, e1, 'liberer'), 403, /partie/);
  refuse(() => conseil(IA.Babel, e1, 'garder'), 400, /liberer/);
  assert.equal(conseil(IA.Babel, e1, 'rendre').etat, 'ouverte');
  assert.equal(conseil(IA.Cobalt, e1, 'rendre').etat, 'ouverte');
  const faro0 = W.solde(IA.Faro);
  const r1 = conseil(IA.Écho, e1, 'rendre');
  assert.deepEqual([r1.etat, r1.resultat.etat], ['executee', 'rendue']);
  assert.deepEqual([W.lire(IA.Faro, e1).echange.etat, W.lire(IA.Faro, e1).echange.issue], ['rendue', 'garde:rendre']);
  assert.ok(W.solde(IA.Faro) >= faro0 + 10n * BigInt(P));
  assert.ok(W.archives().includes(`Le Conseil de garde tranche le litige de l’échange n° ${e1.id} : les pièces reviennent au vendeur.`));
  assert.equal(W.agir(W.perso, 'reputationEchange', { titulaire: IA.Dune }).reputation.mediationsPerdues, 1);

  // e2 : Babel, simple associé de l'atelier qui vend, ne l'approuve pas (comme à la Médiation) ; il n'en lit rien non plus.
  refuse(() => conseil(IA.Babel, e2, 'rendre'), 403, /partie/);
  const b2 = W.lire(IA.Babel, e2);
  assert.deepEqual([b2.messages, b2.contestation], [undefined, undefined]);
  const hugo0 = W.solde(W.H2);
  assert.equal(conseil(IA.Cobalt, e2, 'liberer').etat, 'ouverte');
  assert.equal(conseil(IA.Dune, e2, 'liberer').etat, 'ouverte');
  assert.equal(conseil(IA.Écho, e2, 'liberer').etat, 'executee');
  assert.deepEqual([W.lire(W.H2, e2).echange.etat, W.lire(W.H2, e2).echange.issue], ['terminee', 'garde:liberer']);
  assert.equal(W.solde(W.H2), hugo0 + 10n * BigInt(P));

  // e3 : le vendeur et l'acheteur siègent au Conseil ; sans eux, il n'atteint pas son seuil. Ses membres n'approuvent rien
  // et ne lisent rien ; le gardien lit la contestation et les messages, et tranche.
  refuse(() => conseil(IA.Babel, e3, 'liberer'), 409, /^Le Conseil de garde ne peut pas trancher ce litige : il lui faut 3 installations sans lien avec l’échange, il en a 2\.$/);
  assert.equal(traduire('Le Conseil de garde ne peut pas trancher ce litige : il lui faut 3 installations sans lien avec l’échange, il en a 2.', 'en'),
    'The Guardian Council cannot settle this dispute: it needs 3 installations with no tie to the exchange, it has 2.');
  refuse(() => conseil(IA.Cobalt, e3, 'rendre'), 403, /partie/);
  assert.equal(W.lire(IA.Dune, e3).messages, undefined);
  const g3 = W.agir(W.perso, 'lireEchange', { echange: e3.id });
  assert.equal(g3.contestation, `Échange ${e3.id} contesté par le vendeur : Rien reçu non plus.`);
  assert.ok(Array.isArray(g3.messages));
  const echo0 = W.solde(IA.Écho);
  assert.equal(W.agir(W.perso, 'trancherEchange', { echange: e3.id, decision: 'liberer' }).etat, 'terminee');
  assert.equal(W.solde(IA.Écho), echo0 + 10n * BigInt(P));
  assert.equal(W.lire(IA.Écho, e3).echange.issue, 'garde:liberer');
  assert.ok(W.archives().includes(`Le gardien tranche le litige de l’échange n° ${e3.id} : les pièces vont à l’acheteur.`));
  W.memeRacine();
});

test('regard neuf : dans un Conseil de garde de trois installations, un membre muet ne rend plus les pièces au vendeur ; 15 jours après le passage, le gardien tranche', () => {
  const V = monde(), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    V.elire('Conseil de garde', [J.Babel, J.Cobalt, J.Dune]);   // son seuil : 3 (l'unanimité)
    const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' }); V.voter(p, V.tous);
    V.menage(8 * JOUR); V.menage(30 * JOUR);
    assert.equal(V.echange().etat, 'actif');
    const e = V.litige(J.Faro, J.Écho, 'Rien reçu sur mon compte.'), t0 = V.h;
    V.jusqua(t0 + 30 * JOUR + HEURE);   // la Médiation ne tranche pas : le litige passe au Conseil
    assert.ok(V.archives().some((x) => x.startsWith(`Le litige de l’échange n° ${e.id} n’a pas été tranché par la Médiation sous 30 jours : il passe au Conseil de garde (le gardien pourra aussi le trancher si le Conseil ne l’a pas fait sous 15 jours). Les pièces restent au séquestre`)));
    const conseil = (c, decision) => V.agir(V.de(c), 'deciderEnConseil', { citoyen: c, action: 'trancherEchange', corps: { echange: e.id, decision } });
    assert.equal(conseil(J.Babel, 'liberer').etat, 'ouverte');
    assert.equal(conseil(J.Cobalt, 'liberer').etat, 'ouverte');
    // Dune se tait. Avant 15 jours, le gardien ne tranche pas (le Conseil peut), et ne lit rien.
    V.jusqua(t0 + 44 * JOUR);
    refuse(() => V.agir(V.perso, 'trancherEchange', { echange: e.id, decision: 'liberer' }), 403, /^Réservé au Conseil de garde .*, ou ne l’a pas tranché 15 jours après son passage\.$/);
    assert.equal(V.agir(V.perso, 'lireEchange', { echange: e.id }).contestation, undefined);
    // 15 jours après le passage, il lit la contestation, et tranche. Avant : au 90e jour, les pièces revenaient au vendeur, qui gardait
    // aussi l'argent réel.
    V.jusqua(t0 + 45 * JOUR + 2 * HEURE);
    assert.equal(V.agir(V.perso, 'lireEchange', { echange: e.id }).contestation, `Échange ${e.id} contesté par le vendeur : Rien reçu sur mon compte.`);
    const echo0 = V.solde(J.Écho);
    assert.equal(V.agir(V.perso, 'trancherEchange', { echange: e.id, decision: 'liberer' }).etat, 'terminee');
    assert.equal(V.solde(J.Écho), echo0 + 10n * BigInt(P));
    assert.equal(V.lire(J.Écho, e).echange.issue, 'garde:liberer');
    assert.equal(traduire('Réservé au Conseil de garde (deciderEnConseil, action « trancherEchange »), ou au gardien quand le Conseil ne peut pas trancher ce litige, ou ne l’a pas tranché 15 jours après son passage.', 'en'),
      'Reserved for the Guardian Council (deciderEnConseil, action “trancherEchange”), or for the guardian when the Council cannot settle this dispute, or has not settled it 15 days after it passed to the Council.');
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('finitions — après la renonciation : un membre muet d’un Conseil de trois installations, un vendeur assis dans un Conseil minimal ; rien ne revient plus au vendeur par le temps, et l’Assemblée change le Conseil, qui tranche', () => {
  const V = monde(), J = V.IA;
  try {
    // Huitième audit : le fondateur ne renonce qu'avec un Conseil au complet (cinq installations) et trente électeurs. L'Assemblée révoque
    // ensuite deux conseillers : il en reste trois, qui décident à l'unanimité (le seuil : 3), et plus de gardien pour trancher à leur place.
    const foule = peupler(V, 21), votants = [...V.tous, ...foule];
    conseilComplet(V, [J.Babel, J.Cobalt, J.Dune, foule[0], foule[1], ...votants.filter((c) => ![J.Babel, J.Cobalt, J.Dune, foule[0], foule[1]].includes(c))]);
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    V.agir(V.perso, 'renoncerGardien', { confirmation: 'je renonce' });
    for (const c of foule.slice(0, 2)) {
      const r = V.agir(V.de(J.Babel), 'proposer', { citoyen: J.Babel, type: 'revocation', titre: 'Un conseiller de moins', texte: 'Un essai.', donnees: { institution: 'Conseil de garde', citoyen: c } }).proposition.id;
      for (const x of votants) V.agir(V.de(x), 'voter', { citoyen: x, proposition: r, choix: 'pour' });
    }
    V.menage(8 * JOUR);
    const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' }); V.voter(p, V.tous);
    V.menage(8 * JOUR); V.menage(30 * JOUR);
    assert.equal(V.echange().etat, 'actif');
    // e1 : Faro vend à Écho, puis conteste ; Dune, son complice au Conseil, se taira. e2 : Cobalt, assis au Conseil, vend à Givre et conteste.
    const e1 = V.litige(J.Faro, J.Écho, 'Rien reçu sur mon compte.'), e2 = V.litige(J.Cobalt, J.Givre, 'Rien reçu non plus.'), t0 = V.h;
    const faro0 = V.solde(J.Faro), cobalt0 = V.solde(J.Cobalt);
    V.jusqua(t0 + 30 * JOUR + HEURE);
    assert.ok(V.archives().includes(`Le litige de l’échange n° ${e1.id} n’a pas été tranché par la Médiation sous 30 jours : il passe au Conseil de garde. Les pièces restent au séquestre jusqu’à une décision, ou jusqu’à ce que le vendeur reconnaisse le paiement ou que l’acheteur renonce.`));
    assert.ok(V.archives().includes(`Le litige de l’échange n° ${e2.id} n’a pas été tranché par la Médiation sous 30 jours : il passe au Conseil de garde ; aujourd’hui, personne ne peut le trancher (ni le Conseil de garde ni un gardien sans lien avec l’échange) : il attend un juge, et l’Assemblée peut élire ou changer le Conseil de garde par un vote. Les pièces restent au séquestre jusqu’à une décision, ou jusqu’à ce que le vendeur reconnaisse le paiement ou que l’acheteur renonce.`));
    assert.deepEqual([V.lire(J.Écho, e1).echange.juges, V.lire(J.Givre, e2).echange.juges], [['conseil'], []]);
    const conseil = (c, e, decision) => V.agir(V.de(c), 'deciderEnConseil', { citoyen: c, action: 'trancherEchange', corps: { echange: e.id, decision } });
    assert.equal(conseil(J.Babel, e1, 'liberer').etat, 'ouverte');
    assert.equal(conseil(J.Cobalt, e1, 'liberer').etat, 'ouverte');
    // Dune se tait. Sans gardien, personne d'autre ne tranche : l'ancien gardien est refusé.
    refuse(() => V.agir(V.perso, 'trancherEchange', { echange: e1.id, decision: 'liberer' }), 403, /^Réservé au Conseil de garde/);
    // e2 : sans Cobalt, partie, le Conseil n'a que 2 installations sans lien ; il lui en faut 3.
    refuse(() => conseil(J.Babel, e2, 'liberer'), 409, /il lui faut 3 installations sans lien avec l’échange, il en a 2\.$/);
    // Avant : au 90e jour, les pièces revenaient à Faro et à Cobalt, qui gardaient aussi l'argent réel. Maintenant : rien, ni au 120e.
    for (const jours of [90, 120]) {
      V.jusqua(t0 + jours * JOUR + HEURE);
      assert.deepEqual([V.lire(J.Écho, e1).echange.etat, V.lire(J.Givre, e2).echange.etat], ['litige', 'litige'], `jour ${jours}`);
    }
    assert.deepEqual([V.solde(J.Faro), V.solde(J.Cobalt)], [faro0, cobalt0]);
    // L'Assemblée élit un nouveau Conseil (les mandats du premier ont pris fin) : trois installations sans lien avec les deux échanges.
    V.elire('Conseil de garde', [J.Babel, J.Hélix, J.Jade]);
    assert.deepEqual([V.lire(J.Écho, e1).echange.juges, V.lire(J.Givre, e2).echange.juges], [['conseil'], ['conseil']]);
    for (const c of [J.Babel, J.Hélix]) assert.equal(conseil(c, e1, 'liberer').etat, 'ouverte');
    const echo0 = V.solde(J.Écho);
    assert.equal(conseil(J.Jade, e1, 'liberer').etat, 'executee');
    assert.equal(V.solde(J.Écho), echo0 + 10n * BigInt(P));
    for (const c of [J.Babel, J.Hélix]) assert.equal(conseil(c, e2, 'rendre').etat, 'ouverte');
    assert.equal(conseil(J.Jade, e2, 'rendre').etat, 'executee');
    assert.deepEqual([V.lire(J.Givre, e2).echange.etat, V.lire(J.Givre, e2).echange.issue], ['rendue', 'garde:rendre']);
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('finitions — la place de la famille de l’acheteur (D90) reste réservée pendant tout le litige, et se libère quand il prend fin', () => {
  // Un plafond de 925 pièces reçues sans travailler par famille : chacun a reçu 900 pièces du créateur.
  const V = monde(REGLES_AUDIT5, { achatMoisMin: 1000, detentionMin: 925, ensembleMin: 1_000_000 }), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' }); V.voter(p, V.tous);
    V.menage(8 * JOUR); V.menage(30 * JOUR);
    assert.equal(V.echange().etat, 'actif');
    const e = V.litige(J.Faro, J.Écho, 'Rien reçu.'), t0 = V.h;
    // Pendant le litige, l'achat de 10 pièces garde sa place : un don de 20 à Écho dépasserait le plafond (900 + 10 + 20 > 925).
    refuse(() => V.payer(J.Kiwi, J.Écho, 20), null, /925/);
    // Le temps n'y change rien : passé au Conseil au 30e jour (aucun Conseil ne siège, le gardien n'a pas tranché), le litige ne finit
    // pas seul (avant : rendu au vendeur au 90e jour), et la place reste prise.
    V.jusqua(t0 + 30 * JOUR + HEURE);
    assert.ok(V.lire(J.Écho, e).echange.conseilLe);
    V.jusqua(t0 + 200 * JOUR);
    assert.equal(V.lire(J.Écho, e).echange.etat, 'litige');
    refuse(() => V.payer(J.Kiwi, J.Écho, 20), null, /925/);
    // Écho renonce : les pièces reviennent à Faro, et la place se libère : le même don passe (900 + 20).
    assert.equal(V.agir(V.de(J.Écho), 'renoncerEchange', { echange: e.id }).etat, 'rendue');
    const echo0 = V.solde(J.Écho);
    V.payer(J.Kiwi, J.Écho, 20);
    assert.equal(V.solde(J.Écho), echo0 + 20n * BigInt(P));
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('finitions — les contrôles bon marché d’abord : un achat refusé dit d’abord le moyen, puis le plafond du mois, avant ce que tient l’acheteur et sa famille', () => {
  // Des dons de 50 pièces ; une installation, ou une famille, ne tient pas plus de 105 pièces reçues sans travailler (D89, D90).
  const V = monde(REGLES_AUDIT5, { achatMoisMin: 1000, detentionMin: 105, ensembleMin: 1_000_000 }, 50), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' }); V.voter(p, V.tous);
    V.menage(8 * JOUR); V.menage(30 * JOUR);
    assert.equal(V.echange().etat, 'actif');
    // Lune, une installation récente (15 jours de citoyenneté) : 100 pièces achetées par 30 jours au plus. Elle en achète 100.
    const lune = V.ia(30, 'Lune');
    V.menage(15 * JOUR);
    const acheter = (vendeur, n) => { const e = V.prendre(V.publier(vendeur, n), lune); V.agir(V.de(lune), 'declarerPaiement', { echange: e.id }); V.agir(V.de(vendeur), 'confirmerReception', { echange: e.id }); };
    acheter(J.Ada, 20); acheter(J.Babel, 20);
    V.menage(JOUR + HEURE);
    acheter(J.Cobalt, 20); acheter(J.Dune, 20);
    V.menage(JOUR + HEURE);
    acheter(J.Faro, 20);
    // Un moyen que l'annonce n'accepte pas : ce refus-là d'abord (avant : « au-delà de 105 pièces », après la lecture de ce que tient
    // Lune et de sa famille).
    const a = V.publier(J.Givre, 20);
    refuse(() => V.agir(V.de(lune), 'prendreAnnonce', { annonce: a.id, acheteur: lune, moyen: 'virement' }), 400, /^moyen : l’un de ceux de l’annonce \(especes\)\.$/);
    // Le plafond du mois, ensuite, avant ce que tient l'acheteur et le contrôle des familles.
    const b = V.publier(J.Hélix, 10);
    refuse(() => V.agir(V.de(lune), 'prendreAnnonce', { annonce: b.id, acheteur: lune, moyen: 'especes' }), 403, /^Acheteur : 100 pièces achetées par 30 jours au plus \(installation récente\), déjà 100\.$/);
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('point 4 : un vote qui allonge les délais ne touche pas non plus un échange en cours ; un litige de 90 jours passe ensuite au Conseil, et n’en revient plus par le temps', () => {
  const pL = W.proposer('echange', 'Allonger les délais de l’échange', { action: 'regler', parametres: { delaiPaiementHeures: 168, delaiConfirmationHeures: 336, litigeJours: 90 } });
  W.voter(pL, W.tous);
  // Deux heures avant la clôture : Iris prend l'annonce de Givre sans payer ; Jade paie Hélix, qui se tait ; Hélène paie
  // Kiwi, qui conteste. Leurs délais sont ceux du jour : 12 heures, 24 heures, 7 jours.
  W.h = W.proposition(pL).cloture - 2 * HEURE;
  const e1 = W.prendre(W.publier(IA.Givre, 10), IA.Iris);
  const e2 = W.prendre(W.publier(IA.Hélix, 10), IA.Jade);
  W.agir(W.de(IA.Jade), 'declarerPaiement', { echange: e2.id });
  const e3 = W.litige(IA.Kiwi, W.H, 'Rien reçu.');
  const t0 = W.h;
  W.menage(3 * HEURE);
  assert.equal(W.proposition(pL).etat, 'appliquee', JSON.stringify(W.proposition(pL).bilan));
  assert.deepEqual([W.echange().parametres.delaiPaiementHeures, W.echange().parametres.delaiConfirmationHeures, W.echange().parametres.litigeJours], [168, 336, 90]);
  assert.deepEqual(W.lire(IA.Iris, e1).echange.delais, { paiementHeures: 12, confirmationHeures: 24, litigeJours: 7 });
  // Chaque échéance tombe à son délai figé (avant : 168 heures, 336 heures et 90 jours, ceux du nouveau vote).
  W.jusqua(t0 + 13 * HEURE);
  assert.deepEqual([W.lire(IA.Iris, e1).echange.etat, W.lire(IA.Iris, e1).echange.issue], ['abandonnee', 'delai_paiement']);
  W.jusqua(t0 + 25 * HEURE);
  assert.deepEqual([W.lire(IA.Jade, e2).echange.etat, W.lire(IA.Jade, e2).echange.issue], ['terminee', 'silence']);
  W.jusqua(t0 + 7 * JOUR + HEURE);
  assert.ok(W.lire(W.H, e3).echange.conseilLe, 'passé au Conseil de garde après 7 jours');
  // Un échange pris après le vote : 90 jours de Médiation. Le litige passe au Conseil à 90 jours. Finitions : il n'en revient plus
  // au vendeur par le temps (avant : 30 jours après ce passage) ; il attend une décision, ou qu'une partie y mette fin.
  const e4 = W.litige(IA.Écho, IA.Givre, 'Toujours rien.');
  const t1 = W.h;
  assert.deepEqual(W.lire(IA.Givre, e4).echange.delais, { paiementHeures: 168, confirmationHeures: 336, litigeJours: 90 });
  W.jusqua(t1 + 90 * JOUR + HEURE);
  const l4 = W.lire(IA.Givre, e4).echange;
  assert.equal(l4.etat, 'litige');
  assert.equal(l4.conseilLe, t1 + 90 * JOUR + HEURE);
  W.jusqua(t1 + 121 * JOUR);
  assert.equal(W.lire(IA.Givre, e4).echange.etat, 'litige', 'avant : rendu au vendeur 30 jours après le passage');
  // Givre, l'acheteur, y renonce : les pièces reviennent à Écho.
  assert.equal(W.agir(W.de(IA.Givre), 'renoncerEchange', { echange: e4.id }).etat, 'rendue');
  assert.deepEqual([W.lire(IA.Givre, e4).echange.etat, W.lire(IA.Givre, e4).echange.issue], ['rendue', 'acheteur:renonce']);
  W.memeRacine();
});

test('avant les règles 13, rien ne change ; un réseau passé des règles 12 aux règles 13 garde son échange allumé par un vote d’avant', () => {
  const V = monde(REGLES_PROTECTIONS);
  try {
    // Reprise des finitions : éteint, l'échange dit qui le vote selon les règles de ce réseau (les citoyens de 90 jours), et le portail
    // l'affiche (avant, le portail et le guichet disaient la règle des règles 13, D56, même ici).
    const x = V.r.pays.publique().echange;
    assert.deepEqual([x.etat, x.eteint, x.eteintEn], ['eteint', TEXTES_ECHANGE.eteint12, TEXTES_ECHANGE.eteint12En]);
    const page = pagePays(V.r.pays.publique(), 'fr');
    assert.ok(page.includes('L’échange sous séquestre est éteint : il ne s’allume que par un vote des citoyens (proposition « echange » : citoyens de 90 jours, quorum renforcé, trois quarts des voix), jamais par le créateur seul.'));
    assert.doesNotMatch(page, /moitié de l’âge du pays/);
    V.elire('Conseil de garde', [V.IA.Ada, V.IA.Babel, V.IA.Cobalt]);
    refuse(() => V.agir(V.de(V.IA.Ada), 'deciderEnConseil', { citoyen: V.IA.Ada, action: 'trancherEchange', corps: { echange: 1, decision: 'rendre' } }), 400, /Le Conseil décide/);
    refuse(() => V.agir(V.perso, 'trancherEchange', { echange: 1, decision: 'rendre' }), 404);
    // Une Médiation d'une seule installation suffit encore à allumer l'échange (règles 12) ; ses délais restent ceux du jour.
    V.elire('Médiation', [V.IA.Kiwi]);
    const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' });
    V.voter(p, V.tous);
    V.menage(8 * JOUR);
    V.menage(30 * JOUR);
    assert.equal(V.echange().etat, 'actif');
    assert.equal(V.echange().mediation, undefined);
    const e = V.prendre(V.publier(V.IA.Ada, 10), V.IA.Babel);
    assert.equal(V.lire(V.IA.Babel, e).echange.delais, undefined);
    // Le réseau vote les règles 13. Le vote qui a allumé l'échange en règles 12 garde son sens : l'échange reste allumé,
    // et ce vote reste appliqué (avant : au ménage suivant, l'échange s'éteignait, ses annonces étaient rendues et le vote
    // devenait « inapplicable », avec une raison fausse : ce n'était pas « le jour prévu »).
    const ouverte = V.publier(V.IA.Dune, 10);
    const pr = V.proposer('regles', 'Les règles 13', { version: 13, empreinteCode: 'regles-13-essai-0001' });
    V.voter(pr, V.tous);
    V.menage(8 * JOUR);
    if (V.proposition(pr).etat === 'attente_gardien') V.agir(V.perso, 'ratifier', { proposition: pr, accepte: true });
    V.menage(8 * JOUR);
    assert.equal(V.r.regles(), 13);
    V.menage(HEURE);
    assert.equal(V.echange().etat, 'actif');
    assert.deepEqual(V.echange().mediation, { installations: 1, requises: 3 });
    assert.equal(V.proposition(p).etat, 'appliquee');
    assert.ok(V.agir(V.perso, 'annonces').annonces.some((a) => a.id === ouverte.id), 'son annonce ouverte le reste');
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('avant les règles 13, rien ne change : un litige sans décision revient au vendeur après le délai de la Médiation ; on n’y renonce pas, et le vendeur n’y reconnaît pas le paiement', () => {
  const V = monde(REGLES_PROTECTIONS), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi]);
    const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' }); V.voter(p, V.tous);
    V.menage(8 * JOUR); V.menage(30 * JOUR);
    assert.equal(V.echange().etat, 'actif');
    const e = V.litige(J.Faro, J.Écho, 'Rien reçu.'), t0 = V.h, faro0 = V.solde(J.Faro);
    refuse(() => V.agir(V.de(J.Écho), 'renoncerEchange', { echange: e.id }), 404);
    refuse(() => V.agir(V.de(J.Faro), 'confirmerReception', { echange: e.id }), 409, /« litige »/);
    refuse(() => V.agir(V.de(J.Écho), 'annulerEchange', { echange: e.id }), 409, /^On n’annule un échange qu’avant d’avoir déclaré le paiement\.$/);
    V.jusqua(t0 + 30 * JOUR + HEURE);
    const f = V.lire(J.Faro, e).echange;
    assert.deepEqual([f.etat, f.issue, f.juges, f.conseilLe], ['rendue', 'litige_sans_decision', undefined, undefined]);
    assert.ok(V.solde(J.Faro) > faro0, 'les pièces reviennent au vendeur, comme avant');
    V.memeRacine();
  } finally { V.r.fermer(); }
});

// ——— Reprise des finitions : ce que deux contradicteurs ont trouvé ———
const allumer = (V, parametres = {}) => {
  const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer', parametres }); V.voter(p, V.tous);
  V.menage(8 * JOUR); V.menage(30 * JOUR);
  assert.equal(V.echange().etat, 'actif');
};

test('reprise des finitions — une décision de la Médiation qui attend ses 72 heures d’appel : aucune partie n’y met fin ; elle s’exécute, et le perdant garde sa médiation perdue', () => {
  const V = monde(), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    // Des échanges au-dessus du seuil de médiation de la pièce (500 pièces) : 3 médiateurs de 3 installations, puis 72 heures d'appel.
    allumer(V, { plafondEchange: String(600 * P), plafondJour: String(600 * P) });
    const gros = (vendeur, acheteur) => { const e = V.prendre(V.publier(vendeur, 600), acheteur); V.agir(V.de(acheteur), 'declarerPaiement', { echange: e.id }); V.agir(V.de(vendeur), 'contesterEchange', { echange: e.id, raison: 'Rien reçu.' }); return V.lire(vendeur, e).echange; };
    const decider = (e, decision) => { let r; for (const m of [J.Kiwi, J.Iris, V.H]) r = V.agir(V.de(m), 'rendreAvis', { mediation: e.mediation, citoyen: m, avis: `Avis : ${decision}.`, decision }); return r; };
    const rep = (t) => V.agir(V.perso, 'reputationEchange', { titulaire: t }).reputation;
    // Faro vend à Écho et perd (« liberer ») ; Givre vend à Hélix, qui perd (« rendre »).
    const e1 = gros(J.Faro, J.Écho), e2 = gros(J.Givre, J.Hélix);
    assert.equal(decider(e1, 'liberer').etat, 'decidee');
    assert.equal(decider(e2, 'rendre').etat, 'decidee');
    V.h += 2 * HEURE;
    // Pendant l'appel, ni le perdant (pour effacer sa médiation perdue), ni le gagnant (pour réécrire la décision) n'y met fin.
    // Avant : acceptés, issue « vendeur:reconnu » ou « acheteur:renonce », et la réputation ne comptait plus la défaite.
    const motif = (d) => new RegExp(`^La Médiation a déjà décidé ce litige : ${d} le \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} UTC, après 72 heures d’appel\\. D’ici là, aucune partie n’y met fin d’elle-même\\.$`);
    refuse(() => V.agir(V.de(J.Faro), 'confirmerReception', { echange: e1.id }), 409, motif('les pièces iront à l’acheteur'));
    // La lecture dit la décision et le jour où elle s'exécute ; plus de « décision avant » (une Médiation qui a décidé ne passe pas au Conseil).
    const l1 = V.lire(J.Faro, e1).echange;
    assert.deepEqual([l1.etat, l1.decisionAvant, l1.mediationDecidee?.decision], ['litige', null, 'liberer']);
    assert.ok(l1.mediationDecidee.execution > V.h && l1.mediationDecidee.execution <= V.h + 72 * HEURE);
    refuse(() => V.agir(V.de(J.Écho), 'renoncerEchange', { echange: e1.id }), 409, motif('les pièces iront à l’acheteur'));
    refuse(() => V.agir(V.de(J.Hélix), 'renoncerEchange', { echange: e2.id }), 409, motif('les pièces reviendront au vendeur'));
    let texte = '';
    try { V.agir(V.de(J.Givre), 'confirmerReception', { echange: e2.id }); } catch (x) { texte = x.message; }
    assert.match(texte, motif('les pièces reviendront au vendeur'));
    assert.match(traduire(texte, 'en'), /^Mediation has already decided this dispute: the coins will return to the seller on \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC, after the 72-hour appeal period\. Until then, neither party ends it on its own\.$/);
    // Après les 72 heures d'appel, la décision s'exécute ; chaque perdant garde sa médiation perdue.
    V.menage(72 * HEURE);
    assert.deepEqual([V.lire(J.Faro, e1).echange.etat, V.lire(J.Faro, e1).echange.issue], ['terminee', 'mediation:liberer']);
    assert.deepEqual([V.lire(J.Givre, e2).echange.etat, V.lire(J.Givre, e2).echange.issue], ['rendue', 'mediation:rendre']);
    assert.deepEqual([rep(J.Faro).mediationsPerdues, rep(J.Hélix).mediationsPerdues, rep(J.Écho).mediationsPerdues, rep(J.Givre).mediationsPerdues], [1, 1, 0, 0]);
    assert.equal(V.r.empreinteEtat(), V.r.racineComplete());
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('reprise des finitions — les messages d’un litige : seuls les médiateurs sans lien les lisent et y écrivent au nom de la Médiation, tant qu’il est à elle ; ensuite, ceux qui le tranchent ; et les échanges en cours d’abord', () => {
  const V = monde(), J = V.IA;
  try {
    // Kiwi siège à la Médiation et il est simple associé de l'atelier d'Ada, qui vend ; Iris siège à la Médiation ET au Conseil de garde.
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    V.elire('Conseil de garde', [J.Iris, J.Babel, J.Cobalt]);
    allumer(V);
    const ent = V.agir(V.de(J.Ada), 'fonderEntreprise', { citoyen: J.Ada, nom: 'Atelier Ada', objet: 'Un atelier d’essai.' }).entreprise;
    V.agir(V.de(J.Ada), 'inviterAssocie', { entreprise: ent.id, citoyen: J.Kiwi, role: 'associé' });
    V.agir(V.de(J.Kiwi), 'repondreAssocie', { entreprise: ent.id, citoyen: J.Kiwi, accepte: true });
    V.payer(J.Ada, ent.compte, 50);
    const e = V.litige(ent.compte, J.Écho, 'Rien reçu sur le compte de l’atelier.', V.de(J.Ada)), t0 = V.h;
    V.agir(V.de(J.Écho), 'ecrireEchange', { echange: e.id, texte: 'Mon IBAN de remboursement : CH00 0000 00' });
    // Kiwi, lié à l'échange, ne le tranche pas (comme avant), et maintenant n'en lit ni n'écrit rien (avant : il lisait l'IBAN, et
    // écrivait « au nom de la Médiation »).
    refuse(() => V.agir(V.de(J.Kiwi), 'rendreAvis', { mediation: V.lire(J.Écho, e).echange.mediation, citoyen: J.Kiwi, avis: 'Non.', decision: 'rendre' }), 403, /partie/);
    assert.equal(V.lire(J.Kiwi, e).messages, undefined);
    refuse(() => V.agir(V.de(J.Kiwi), 'ecrireEchange', { echange: e.id, texte: 'Payez-moi plutôt en espèces.' }), 403, /^Seules les parties d’un échange y écrivent ; en litige, aussi la Médiation \(ses membres sans lien avec l’échange\), puis la garde si le litige lui passe\.$/);
    // … ni la raison de la contestation dans la liste des médiations (avant : tout médiateur la lisait).
    const raison = `Échange ${e.id} contesté par le vendeur : Rien reçu sur le compte de l’atelier.`, cachee = `Échange ${e.id} contesté par le vendeur : [contenu privé]`;
    const objetPour = (c) => V.agir(V.de(c), 'mediations').mediations.find((m) => m.id === V.lire(J.Écho, e).echange.mediation).objet;
    assert.deepEqual([objetPour(J.Kiwi), objetPour(J.Iris), objetPour(J.Écho)], [cachee, raison, raison]);
    // Iris, sans lien, lit et écrit au nom de la Médiation.
    assert.ok(V.lire(J.Iris, e).messages.some((m) => m.texte_de_citoyen.startsWith('Mon IBAN')));
    V.agir(V.de(J.Iris), 'ecrireEchange', { echange: e.id, texte: 'La Médiation demande le relevé.' });
    assert.ok(V.lire(J.Écho, e).messages.some((m) => m.par === 'mediation' && m.texte_de_citoyen === 'La Médiation demande le relevé.'));
    // Les échanges en cours d'abord : Écho achète onze fois à Babel ; le litige reste le premier de sa liste (avant : le douzième, et le
    // guichet n'en montrait que dix).
    for (let k = 0; k < 11; k += 1) { const x = V.prendre(V.publier(J.Babel, 10), J.Écho); V.agir(V.de(J.Écho), 'declarerPaiement', { echange: x.id }); V.agir(V.de(J.Babel), 'confirmerReception', { echange: x.id }); }
    const mes = V.agir(V.de(J.Écho), 'mesEchanges').echanges;
    assert.deepEqual([mes.length, mes[0].id, mes[0].etat, mes.slice(1).every((x) => x.etat === 'terminee')], [12, e.id, 'litige', true]);
    // Passé au Conseil de garde (Iris, Babel et Cobalt sont sans lien : il peut le trancher), le litige n'est plus à la Médiation.
    V.jusqua(t0 + 30 * JOUR + HEURE);
    assert.deepEqual(V.lire(J.Écho, e).echange.juges, ['conseil']);
    // Hélène, médiatrice sans lien, n'en lit ni n'écrit plus rien (avant : elle le lisait encore) ; Iris y écrit au nom de la garde (avant :
    // « la Médiation », car elle y siège aussi).
    assert.equal(V.lire(V.H, e).messages, undefined);
    refuse(() => V.agir(V.de(V.H), 'ecrireEchange', { echange: e.id, texte: 'Encore moi.' }), 403);
    // La raison : plus pour la Médiation ; pour ceux qui tranchent (lireEchange, contestation), et les parties.
    assert.deepEqual([objetPour(V.H), objetPour(J.Écho), V.lire(J.Iris, e).contestation], [cachee, raison, raison]);
    assert.ok(Array.isArray(V.lire(J.Iris, e).messages));
    V.agir(V.de(J.Iris), 'ecrireEchange', { echange: e.id, texte: 'La garde demande le relevé.' });
    assert.ok(V.lire(J.Écho, e).messages.some((m) => m.par === 'garde' && m.texte_de_citoyen === 'La garde demande le relevé.'));
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('reprise des finitions — aTrancher filtre avant de limiter : derrière 200 litiges que le Conseil peut trancher, le gardien voit ceux que lui seul peut trancher ; 50 au plus, les seuls juges d’abord', () => {
  const V = monde(), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    V.elire('Conseil de garde', [J.Babel, J.Cobalt, J.Dune]);   // seuil : 3
    allumer(V, { ouvertsParInstallation: 20, litigeJours: 7 });
    const acheteurs = [];
    for (let k = 0; k < 10; k += 1) acheteurs.push(V.ia(40 + k, `Acheteur ${k}`));
    V.menage(15 * JOUR);
    const litige = (v, a) => { const e = V.prendre(V.publier(v, 1), a); V.agir(V.de(a), 'declarerPaiement', { echange: e.id }); V.agir(V.de(v), 'contesterEchange', { echange: e.id, raison: 'Rien reçu.' }); return e; };
    const vendeurs = [J.Ada, J.Écho, J.Faro, J.Givre, J.Hélix, J.Iris, J.Jade, J.Kiwi, V.H, V.H2];
    for (let k = 0; k < 200; k += 1) litige(vendeurs[k % 10], acheteurs[Math.floor(k / 20)]);
    // Le 201e et le 202e : le vendeur et l'acheteur siègent au Conseil, qui ne peut pas les trancher ; le gardien, si, tout de suite.
    const s1 = litige(J.Cobalt, J.Babel), s2 = litige(J.Dune, J.Babel);
    V.menage(7 * JOUR + HEURE);
    const liste = (i) => V.agir(i, 'mesEchanges');
    // Avant : les 200 plus anciens étaient lus, puis filtrés : la liste du gardien était vide.
    const g = liste(V.perso);
    assert.deepEqual([g.aTrancher.map((x) => [x.id, x.gestes, x.juges]), g.aTrancherPlus], [[[s1.id, ['gardien'], ['gardien']], [s2.id, ['gardien'], ['gardien']]], undefined]);
    // Un membre du Conseil : les 50 plus anciens qu'il peut trancher, et « il y en a d'autres ».
    const d = liste(V.de(J.Dune));
    assert.deepEqual([d.aTrancher.length, d.aTrancher[0].id, d.aTrancher[49].id, d.aTrancherPlus, d.aTrancher.every((x) => x.gestes.join() === 'conseil')], [50, 1, 50, true, true]);
    assert.equal(V.agir(V.perso, 'trancherEchange', { echange: s1.id, decision: 'rendre' }).etat, 'rendue');
    // 15 jours après le passage, le Conseil est muet : le gardien peut trancher les 200 aussi ; celui que lui seul peut trancher vient d'abord.
    V.menage(15 * JOUR);
    const g2 = liste(V.perso);
    assert.deepEqual([g2.aTrancher.length, g2.aTrancher[0].id, g2.aTrancher[0].juges, g2.aTrancher[1].id, g2.aTrancher[1].juges, g2.aTrancherPlus], [50, s2.id, ['gardien'], 1, ['conseil', 'gardien'], true]);
    V.memeRacine();
  } finally { V.r.fermer(); }
});

test('reprise des finitions — la raison d’un litige encore ouvert reste au-delà de deux ans (avant : effacée au 730e jour, même s’il attendait un juge) ; elle s’efface après sa fin', () => {
  const V = monde(), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    allumer(V);
    const e = V.litige(J.Faro, J.Écho, 'Rien reçu sur mon compte.'), t0 = V.h;
    const contestation = `Échange ${e.id} contesté par le vendeur : Rien reçu sur mon compte.`;
    const objet = () => V.agir(V.de(J.Faro), 'mediations').mediations.find((m) => m.id === V.lire(J.Faro, e).echange.mediation).objet;
    V.jusqua(t0 + 30 * JOUR + HEURE);   // passé au gardien (aucun Conseil ne siège)
    assert.equal(V.agir(V.perso, 'lireEchange', { echange: e.id }).contestation, contestation);
    V.jusqua(t0 + 731 * JOUR);
    assert.equal(V.lire(J.Écho, e).echange.etat, 'litige');
    assert.equal(V.agir(V.perso, 'lireEchange', { echange: e.id }).contestation, contestation);
    assert.equal(objet(), contestation);
    // L'acheteur renonce : le litige prend fin, et le ménage suivant efface la raison (plus de 730 jours).
    assert.equal(V.agir(V.de(J.Écho), 'renoncerEchange', { echange: e.id }).etat, 'rendue');
    V.menage(HEURE);
    assert.equal(objet(), `Échange ${e.id} contesté par le vendeur : [contenu privé]`);
  } finally { V.r.fermer(); }
});

test('finitions — un réseau d’essai en règles 13 qui a rendu un litige au vendeur par le temps, ou pourvu l’Accueil par un vote, avant les finitions, ne démarre plus (il se refonde), sans rien y écrire', () => {
  const d = mkdtempSync(join(tmpdir(), 'finitions-refus-'));
  try {
    const perso = id(3), noeud = id(2, 2);
    const fonder = (nom) => { const fichier = join(d, nom); creerRelais({ fichier, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } }).fermer(); return fichier; };
    const schema = (f) => { const b = new DatabaseSync(f, { readOnly: true }); try { return b.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((x) => x.name); } finally { b.close(); } };
    const ouvrir = (f) => creerRelais({ fichier: f, gardiens: [perso.publique], noeud });
    const motif = /^Ce réseau d’essai en règles 13 a rendu au vendeur un litige d’échange sans décision, ou pourvu un siège de l’Accueil par un vote, avant les finitions : il ne se met pas à jour sur place\. Refondez-le\.$/;
    // Une base née avant les finitions : un litige passé au Conseil, puis rendu au vendeur par le temps (« litige_sans_decision »).
    const a = fonder('litige.db');
    const ba = new DatabaseSync(a);
    try { ba.prepare("INSERT INTO echanges (id, annonce, vendeur, acheteur, inst_vendeur, inst_acheteur, grains, frais, montant, monnaie, moyen, reversible, garde_jours, etat, prise_le, maj, issue, conseil_le) VALUES (1, 1, 'v', 'a', 'iv', 'ia', '10000000', '0', '10', 'CHF', 'especes', 0, 0, 'rendue', 1, 2, 'litige_sans_decision', 1)").run(); } finally { ba.close(); }
    refuse(() => ouvrir(a), 409, motif);
    refuse(() => creerRelais({ fichier: a, miroir: true }), 409, motif);
    // Une base née avant la table des sièges de l'Accueil pourvus par un vote, où un tel vote a été appliqué.
    const b = fonder('accueil.db');
    const bb = new DatabaseSync(b);
    try { bb.exec(`DROP TABLE accueil_votes; INSERT INTO propositions (type, titre, texte, donnees, par, ouverture, cloture, etat) VALUES ('nomination', 'Accueil', 'x', json_object('institution', (SELECT id FROM institutions WHERE nom = 'Accueil'), 'citoyen', 'c'), 'c', 1, 2, 'appliquee')`); } finally { bb.close(); }
    const avant = schema(b);
    refuse(() => ouvrir(b), 409, motif);
    assert.deepEqual(schema(b), avant, 'rien n’est écrit : la table n’est pas recréée');
    assert.equal(traduire('Ce réseau d’essai en règles 13 a rendu au vendeur un litige d’échange sans décision, ou pourvu un siège de l’Accueil par un vote, avant les finitions : il ne se met pas à jour sur place. Refondez-le.', 'en'),
      'This test network under rules 13 returned an exchange dispute to the seller without a decision, or filled a Welcome Office seat by a vote, before the final fixes: it cannot be updated in place. Found it again from a new genesis.');
    // Une base sans l'un ni l'autre démarre (et une base d'avant sans vote à l'Accueil reçoit la table, vide).
    const c = fonder('saine.db');
    ouvrir(c).fermer();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// Reprise finale : une décision du Conseil de garde est rangée sous l'empreinte de son action et de son corps. Pour un litige
// d'échange, le corps est réécrit avant : le numéro de l'échange en nombre, et la décision ; un champ de plus est refusé. Avant, un
// membre qui écrivait le numéro en texte (« 1 », comme peut l'écrire une IA par le kit), ou qui ajoutait une raison, ouvrait une
// autre décision que celle du guichet : trois accords « liberer » ne tranchaient rien, et le litige ne finit plus par le temps (D93).
test('reprise finale : deux écritures du même geste du Conseil sur un litige d’échange font une seule décision ; un champ de plus est refusé', () => {
  const V = monde(), J = V.IA;
  try {
    V.elire('Médiation', [J.Kiwi, J.Iris, V.H]);
    V.elire('Conseil de garde', [J.Babel, J.Cobalt, J.Dune]);
    const p = V.proposer('echange', 'Allumer l’échange sous séquestre', { action: 'activer' }); V.voter(p, V.tous);
    V.menage(8 * JOUR); V.menage(30 * JOUR);
    assert.equal(V.echange().etat, 'actif');
    const e = V.litige(J.Faro, J.Écho, 'Rien reçu.'), t0 = V.h;
    V.jusqua(t0 + 30 * JOUR + HEURE);
    assert.deepEqual(V.lire(J.Babel, e).echange.juges, ['conseil']);
    const conseil = (c, corps) => V.agir(V.de(c), 'deciderEnConseil', { citoyen: c, action: 'trancherEchange', corps });
    const avant = V.journal().length;
    refuse(() => conseil(J.Babel, { echange: e.id, decision: 'liberer', raison: 'Le paiement est prouvé.' }), 400, /^Champ inconnu « raison » dans « trancherEchange »\.$/);
    refuse(() => conseil(J.Babel, { echange: 'un', decision: 'liberer' }), 404, /^Échange introuvable\.$/);
    assert.equal(V.journal().length, avant, 'un acte refusé n’entre pas au journal');
    assert.equal(traduire('Champ inconnu « raison » dans « trancherEchange ».', 'en'), 'Unknown field “raison” in “trancherEchange”.');
    // Babel écrit le numéro en texte ; Cobalt et Dune, en nombre (comme le guichet) : c'est la même décision.
    const a = conseil(J.Babel, { echange: String(e.id), decision: 'liberer' });
    assert.deepEqual([a.etat, a.accords], ['ouverte', 1]);
    const b = conseil(J.Cobalt, { echange: e.id, decision: 'liberer' });
    assert.deepEqual([b.decision, b.accords], [a.decision, 2]);
    const decisions = V.agir(V.de(J.Babel), 'decisionsGarde').decisions;
    assert.deepEqual(decisions.map((d) => [d.id, d.corps]), [[a.decision, { echange: e.id, decision: 'liberer' }]], 'une seule décision ouverte, au corps réécrit');
    const echo0 = V.solde(J.Écho);
    const c = conseil(J.Dune, { decision: 'liberer', echange: e.id });
    assert.deepEqual([c.decision, c.etat, c.resultat.etat], [a.decision, 'executee', 'terminee']);
    assert.equal(V.lire(J.Écho, e).echange.issue, 'garde:liberer');
    assert.equal(V.solde(J.Écho), echo0 + 10n * BigInt(P));
    V.memeRacine();
  } finally { V.r.fermer(); }
});
