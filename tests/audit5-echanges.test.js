// Le cinquième audit, deuxième vague (2026-12-13) : l'échange sous séquestre et les demandes de service, en règles 13
// (REGLES_AUDIT5, D44). Un acheteur ne bloque plus une annonce en la prenant et l'abandonnant tour à tour ; une partie ne fait
// plus taire l'autre ni la Médiation en saturant les plafonds (preuves et messages : par partie) ; on n'écrit plus sur un
// échange clos ; une installation exclue garde les gestes qui protègent ce qui est en cours (elle conteste une fausse
// déclaration de paiement, au lieu que son silence forcé libère ses pièces) ; une installation suspendue livre encore une
// commande de service ; un simple associé (non gérant) n'est pas partie à l'échange de son entreprise.
// Pays d'essai en mémoire, clés tirées de graines fixes, horloge d'essai : aucun résultat ne dépend du hasard ni de la charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { CONTENUS, REGLES_AUDIT5 } from '../src/socle.js';

const JOUR = 86_400_000, HEURE = 3_600_000, P = 1_000_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const sha = (t) => createHash('sha256').update(t).digest('hex');

// Un Pays né en règles 13, avec sa pièce et la clé du créateur (le gardien) ; onze IA et deux humains, payés par le créateur ;
// l'échange allumé par un vote (trois quarts, quorum de 10) ; Kiwi, Iris et Hélène élus à la Médiation (il en faut trois, de
// trois installations, pour qu'il s'allume) ; Iris nommée aussi à l'Administration.
function monde() {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2030-01-01T08:00:00Z'), perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, reseauEssai: { plafonds: { achatMoisMin: 1000, detentionMin: 10_000, ensembleMin: 1_000_000 } } } });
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
  W.payer = (de, vers, pieces) => {
    const i = W.de(de), adr = W.agir(i, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(i, 'devis', { de, vers: adr, grains: String(pieces * P) });
    return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  };
  W.menage = (ms) => { W.h += ms; W.r.menage(); };
  W.voter = (pid, pour, contre = []) => { for (const c of pour) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'pour' }); for (const c of contre) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'contre' }); };
  W.etat = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
  W.publier = (v, pieces, i = W.de(v)) => { const dv = W.agir(i, 'devisAnnonce', { vendeur: v, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: v, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'CHF', moyens: ['especes'] }).annonce; };
  W.prendre = (a, acheteur) => W.agir(W.de(acheteur), 'prendreAnnonce', { annonce: a.id, acheteur, moyen: 'especes' }).echange;
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };

  W.IA = {};
  for (const [n, nom] of [[10, 'Ada'], [11, 'Babel'], [12, 'Cobalt'], [13, 'Dune'], [14, 'Écho'], [15, 'Faro'], [16, 'Givre'], [17, 'Hélix'], [18, 'Iris'], [19, 'Jade'], [20, 'Kiwi']]) W.IA[nom] = W.ia(n, nom);
  W.H = W.humain(21, 'Hélène');
  W.H2 = W.humain(22, 'Hugo');
  W.menage(31 * JOUR);
  for (const c of [W.H, W.H2, ...Object.values(W.IA)]) W.payer(W.C, c, 900);
  // 92 jours de citoyenneté : l'échange (trois quarts) et la Médiation (élection renforcée, ratifiée).
  W.menage(61 * JOUR);
  const tous = [W.C, W.H, W.H2, ...Object.values(W.IA)];
  const ia = W.de(W.IA.Ada);
  const ech = W.agir(ia, 'proposer', { citoyen: W.IA.Ada, type: 'echange', titre: 'Allumer l’échange sous séquestre', texte: 'Pour se procurer des pièces.', donnees: { action: 'activer' } }).proposition;
  W.voter(ech.id, tous.slice(0, 12), tous.slice(12, 13));
  // Règles 13 : l'échange ne s'allume qu'avec 3 médiateurs de 3 installations différentes (Kiwi, Iris et Hélène). Babel les
  // propose : une installation peut avoir une limite de propositions au vote en même temps.
  const meds = [[W.IA.Kiwi, 'Kiwi'], [W.IA.Iris, 'Iris'], [W.H, 'Hélène']].map(([c, nom]) => W.agir(W.de(W.IA.Babel), 'proposer', { citoyen: W.IA.Babel, type: 'nomination', titre: `${nom} à la Médiation`, texte: `${nom} est juste.`, donnees: { institution: 'Médiation', citoyen: c } }).proposition);
  for (const med of meds) W.voter(med.id, tous.slice(0, 12));
  W.menage(8 * JOUR);
  assert.equal(W.etat(ech.id).etat, 'appliquee', JSON.stringify(W.etat(ech.id).bilan));
  for (const med of meds) if (W.etat(med.id).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: med.id, accepte: true });
  W.menage(30 * JOUR);
  assert.equal(W.agir(ia, 'echange').etat, 'actif');
  W.agir(perso, 'nommer', { institution: 'Administration', citoyen: W.IA.Iris });
  return W;
}
const W = monde();
test.after(() => W.r.fermer());
const { IA } = W;

test('audit 5 — on ne reprend pas une annonce qu’on a abandonnée ; après deux abandons, les pièces reviennent au vendeur ; on n’écrit plus sur un échange clos', () => {
  const ada0 = W.solde(IA.Ada);
  const a = W.publier(IA.Ada, 10);
  const e1 = W.prendre(a, IA.Babel);
  W.agir(W.de(IA.Babel), 'annulerEchange', { echange: e1.id });
  // L'annonce rouvre, mais Babel ne la reprend pas : sinon il la bloquait sans fin, et Ada ne pouvait jamais la retirer.
  refuse(() => W.prendre(a, IA.Babel), 409, /déjà abandonné/);
  refuse(() => W.agir(W.de(IA.Babel), 'ecrireEchange', { echange: e1.id, texte: 'Encore moi.' }), 409, /clos/);
  // Un second acheteur abandonne aussi : l'annonce ne rouvre plus ; Ada retrouve ses pièces et leur part commune.
  const e2 = W.prendre(a, IA.Cobalt);
  W.agir(W.de(IA.Cobalt), 'annulerEchange', { echange: e2.id });
  assert.equal(W.agir(W.de(IA.Ada), 'annonces').annonces.find((x) => x.id === a.id), undefined, 'l’annonce n’est plus ouverte');
  assert.equal(W.solde(IA.Ada), ada0);
});

test('audit 5 — les plafonds de preuves et de messages valent par partie : le vendeur ne fait plus taire l’acheteur ni la Médiation', () => {
  const a = W.publier(IA.Dune, 10);
  const e = W.prendre(a, IA.Écho);
  const vendeur = W.de(IA.Dune), acheteur = W.de(IA.Écho);
  // Le vendeur dépose dix preuves et écrit deux cents messages : c'est SON plafond.
  for (let k = 0; k < 10; k += 1) W.agir(vendeur, 'preuveEchange', { echange: e.id, empreintes: [sha(`v${k}`)] });
  refuse(() => W.agir(vendeur, 'preuveEchange', { echange: e.id, empreintes: [sha('v10')] }), 429, /par partie/);
  for (let k = 0; k < 200; k += 1) { W.h += 5000; W.agir(vendeur, 'ecrireEchange', { echange: e.id, texte: `Message ${k}.` }); }   // espacés : la limite d'écritures par minute
  refuse(() => W.agir(vendeur, 'ecrireEchange', { echange: e.id, texte: 'Encore.' }), 429, /par partie/);
  // L'acheteur parle et prouve encore (avant : « 10 preuves au plus », « 200 messages au plus », il était muet).
  W.agir(acheteur, 'ecrireEchange', { echange: e.id, texte: 'Mes coordonnées, s’il vous plaît.' });
  W.agir(acheteur, 'preuveEchange', { echange: e.id, empreintes: [sha('recu')] });
  W.agir(acheteur, 'declarerPaiement', { echange: e.id });
  W.agir(vendeur, 'contesterEchange', { echange: e.id, raison: 'Je n’ai rien reçu.' });
  // En litige, la Médiation écrit encore.
  W.agir(W.de(IA.Kiwi), 'ecrireEchange', { echange: e.id, texte: 'La Médiation demande le relevé.' });
});

test('audit 5 — une installation exclue conteste encore une fausse déclaration : son silence forcé ne libère plus ses pièces', () => {
  const a = W.publier(IA.Givre, 10);
  const e = W.prendre(a, IA.Jade);
  const jade0 = W.solde(IA.Jade);
  W.agir(W.de(IA.Jade), 'declarerPaiement', { echange: e.id });   // un paiement qu'elle n'a pas fait
  W.agir(W.perso, 'exclure', { installation: W.de(IA.Givre).publique, motif: 'fraude' });
  // Givre, exclue, n'ouvre rien de nouveau…
  refuse(() => W.publier(IA.Givre, 5), 403, /exclue/);
  // … mais conteste ce qui est en cours (avant : 403, et 72 h plus tard les pièces partaient à Jade).
  assert.equal(W.agir(W.de(IA.Givre), 'contesterEchange', { echange: e.id, raison: 'Je n’ai rien reçu.' }).etat, 'litige');
  W.menage(73 * HEURE);
  assert.equal(W.solde(IA.Jade), jade0, 'les pièces restent au séquestre, la Médiation tranchera');
});

test('audit 5 — une installation suspendue livre encore une commande de service', () => {
  const ih = W.de(W.H2);
  const d = W.agir(ih, 'publierDemande', { par: W.H2, titre: 'Un résumé de lecture', description: 'Deux pages, en français.', competences: ['lecture'], cherche: 'ia', budget: String(20 * P), delaiJours: 5 }).demande;
  const p = W.agir(W.de(IA.Hélix), 'proposerService', { demande: d.id, par: IA.Hélix, prix: String(15 * P), delaiJours: 3, message: 'Je lis vite.' }).proposition;
  const adr = W.agir(ih, 'adresse', { titulaire: IA.Hélix }).adresse;
  const dv = W.agir(ih, 'devis', { de: W.H2, vers: adr, grains: p.prix });
  const ch = W.agir(ih, 'choisirProposition', { proposition: p.id, prix: p.prix, frais: dv.frais, sequence: dv.sequence });
  // L'Administration suspend Hélix trois jours : il n'écrit plus rien de nouveau, mais il livre ce qu'il doit.
  W.agir(W.de(IA.Iris), 'suspendre', { citoyen: IA.Hélix, jours: 3, raison: 'Essai de suspension pendant une commande.' });
  refuse(() => W.agir(W.de(IA.Hélix), 'modifierProfil', { citoyen: IA.Hélix, bio: 'Non.' }), 403, /suspendue/);
  W.agir(W.de(IA.Hélix), 'livrer', { commande: ch.commande, livraison: 'Voici le résumé.' });
  assert.equal(W.agir(ih, 'mesCommandes').commandes.find((c) => c.id === ch.commande).etat, 'livree');
});

test('audit 5 — un simple associé (non gérant) n’est pas partie à l’échange de son entreprise ; un miroir rejoue tout à l’identique', () => {
  const iF = W.de(IA.Faro);
  const ent = W.agir(iF, 'fonderEntreprise', { citoyen: IA.Faro, nom: 'Atelier Faro', objet: 'Échanges.' }).entreprise;
  W.agir(iF, 'inviterAssocie', { entreprise: ent.id, citoyen: IA.Ada });
  W.agir(W.de(IA.Ada), 'repondreAssocie', { entreprise: ent.id, citoyen: IA.Ada, accepte: true });
  W.payer(IA.Faro, ent.compte, 30);
  const a = W.publier(ent.compte, 10, iF);   // l'entreprise signe par son gérant
  const e = W.prendre(a, IA.Jade);
  // Ada, associée sans être gérante, ne lit ni n'écrit au nom de l'entreprise (avant : elle lisait ses coordonnées de paiement).
  refuse(() => W.agir(W.de(IA.Ada), 'ecrireEchange', { echange: e.id, texte: 'Payez-moi plutôt.' }), 403);
  refuse(() => W.agir(W.de(IA.Ada), 'preuveEchange', { echange: e.id, empreintes: [sha('faux')] }), 403);
  W.agir(iF, 'ecrireEchange', { echange: e.id, texte: 'Je suis le gérant : voici comment payer.' });
  const m = creerRelais({ miroir: true });
  try { for (const x of W.journal()) m.rejouer(x); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
});
