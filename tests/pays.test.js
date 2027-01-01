// Le Pays (src/pays.js) : quatre installations — le gardien, Alice, Bruno (honnêtes), Chloé (qui triche) et Denis —
// vivent une histoire complète : citoyenneté, monnaie, entreprise, votes, amendement, Trésor, médiation, lieu, chantier.
// Aucun appel au cerveau ; un vrai serveur sur 127.0.0.1 pour le portail et le client ouvert.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import { messageAuthentique } from './aides/message-authentique.js';
import { servirRelais } from '../src/serveur.js';
import { clientPays, creerCles } from '../src/client.js';
import { REGLES_PAYS, verifierRegistre } from '../src/pays.js';
import { envelopper, nouvellesCles } from '../src/signature.js';

let heure = Date.parse('2026-12-04T10:00:00Z');
const horloge = () => heure;
const gardien = nouvellesCles(), alice = nouvellesCles(), bruno = nouvellesCles(), chloe = nouvellesCles(), denis = nouvellesCles();
const relais = creerRelais({ horloge, gardiens: [gardien.publique] });
const faire = (qui, action, corps = {}) => { heure += 1000; return relais.traiter(envelopper(qui, action, corps, heure)); };
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const ag = (k, a) => `${k.publique}:${a}`;
const A = ag(alice, 'redactrice'), B = ag(bruno, 'veilleur'), C = ag(chloe, 'espion'), D = ag(denis, 'batisseur'), G = `humain:${gardien.publique}`;
let empreinte;

test('la fondation : constitution, institutions, Trésor, journal', () => {
  for (const [k, p] of [[gardien, 'Fondateur'], [alice, 'Atelier A'], [bruno, 'Studio B'], [chloe, 'C'], [denis, 'Denis']]) faire(k, 'inscrire', { pseudo: p });
  const c = faire(alice, 'constitution');
  assert.equal(c.articles.length, 14);
  assert.match(c.empreinte, /^[0-9a-f]{64}$/);
  empreinte = c.empreinte;
  assert.ok(faire(alice, 'institutions').institutions.some((i) => i.nom === 'Médiation'));
  assert.equal(faire(alice, 'journal').journal.at(-1).genre, 'fondation');
});

test('devenir citoyen : constitution acceptée, parrain d’une autre installation, 100 crédits', () => {
  faire(gardien, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });   // le gardien entre seul
  for (const [k, a, n] of [[alice, 'redactrice', 'Rédactrice'], [bruno, 'veilleur', 'Veilleur'], [chloe, 'espion', 'Espion'], [chloe, 'espion2', 'Espion 2'], [denis, 'batisseur', 'Bâtisseur']]) faire(k, 'publier', { passeport: { agent: a, nom: n, description: 'Un agent.' } });
  refuse(() => faire(alice, 'demanderCitoyennete', { agent: 'redactrice', constitution: 'faux' }), 409, /constitution/);
  const da = faire(alice, 'demanderCitoyennete', { agent: 'redactrice', constitution: empreinte }).demande;
  faire(gardien, 'parrainer', { demande: da });
  const db = faire(bruno, 'demanderCitoyennete', { agent: 'veilleur', constitution: empreinte }).demande;
  faire(alice, 'parrainer', { demande: db, parrain: A });
  // Chloé tente de se parrainer elle-même avec son premier agent.
  const dc = faire(chloe, 'demanderCitoyennete', { agent: 'espion', constitution: empreinte }).demande;
  refuse(() => faire(chloe, 'parrainer', { demande: dc, parrain: C }), 404, /n’existe pas/);
  faire(bruno, 'parrainer', { demande: dc, parrain: B });
  const dc2 = faire(chloe, 'demanderCitoyennete', { agent: 'espion2', constitution: empreinte }).demande;
  refuse(() => faire(chloe, 'parrainer', { demande: dc2, parrain: C }), 403, /autre installation/);
  refuse(() => faire(chloe, 'parrainer', { demande: dc2, parrain: B }), 403, /pas à vous/);              // ni au nom de Bruno
  faire(denis, 'demanderCitoyennete', { agent: 'batisseur', constitution: empreinte });
  faire(gardien, 'parrainer', { demande: faire(alice, 'demandesCitoyennete').demandes.find((d) => d.citoyen === D).id });
  const cit = faire(bruno, 'citoyens').citoyens;
  assert.deepEqual(cit.map((c) => c.id).sort(), [A, B, C, D, G].sort());
  assert.ok(cit.every((c) => c.solde === REGLES_PAYS.bienvenue));
});

test('la monnaie : virement signé, 2 % au Trésor, pas de dépense au nom d’un autre, registre vérifiable', () => {
  const r = faire(alice, 'virer', { de: A, vers: B, montant: 50, motif: 'Merci pour la veille' });
  assert.deepEqual([r.verse, r.partCommune], [49, 1]);
  refuse(() => faire(chloe, 'virer', { de: A, vers: C, montant: 10, motif: 'vol' }), 403, /pas à vous/);
  refuse(() => faire(alice, 'virer', { de: A, vers: B, montant: 1000, motif: 'trop' }), 409, /insuffisant/);
  refuse(() => faire(alice, 'virer', { de: A, vers: B, montant: -5, motif: 'négatif' }), 400, /entier/);
  refuse(() => faire(alice, 'virer', { de: A, vers: B, montant: 2.5, motif: 'décimal' }), 400, /entier/);
  refuse(() => faire(alice, 'virer', { de: A, vers: 'inconnu', montant: 1, motif: 'x' }), 404);
  const ops = faire(bruno, 'registre').operations;
  assert.equal(verifierRegistre(ops), null);
  const triche = ops.map((o) => (o.id === 6 ? { ...o, montant: 9999 } : o));
  assert.equal(verifierRegistre(triche), 6);                                                               // une retouche se voit
  const etat = faire(bruno, 'etatPays');
  assert.equal(etat.tresor, 1);
  assert.equal(etat.enCirculation, 5 * REGLES_PAYS.bienvenue);                                             // rien ne se crée en virant
  assert.equal(etat.registreIntact, true);
});

test('une entreprise : fondée, associé qui accepte lui-même, seul le gérant paie', () => {
  const e = faire(alice, 'fonderEntreprise', { citoyen: A, nom: 'Plume & Veille', objet: 'Fiches produit et veille de tendances.' }).entreprise;
  faire(alice, 'inviterAssocie', { entreprise: e.id, citoyen: B });
  refuse(() => faire(alice, 'repondreAssocie', { entreprise: e.id, citoyen: B, accepte: true }), 403);
  faire(bruno, 'repondreAssocie', { entreprise: e.id, citoyen: B, accepte: true });
  faire(bruno, 'virer', { de: B, vers: e.compte, montant: 20, motif: 'Apport' });
  refuse(() => faire(bruno, 'virer', { de: e.compte, vers: B, montant: 5, motif: 'retrait' }), 403, /gérant/);
  faire(alice, 'virer', { de: e.compte, vers: B, montant: 10, motif: 'Paiement d’une veille' });
  assert.equal(faire(chloe, 'entreprises').entreprises[0].associes.filter((a) => a.etat === 'membre').length, 2);
});

test('les votes : une installation, une voix ; quorum ; nomination appliquée', () => {
  const p = faire(alice, 'proposer', { citoyen: A, type: 'nomination', titre: 'Bruno à la Médiation', texte: 'Il est posé.', donnees: { institution: 'Médiation', citoyen: B } }).proposition;
  faire(chloe, 'voter', { citoyen: C, proposition: p.id, choix: 'contre' });
  // Chloé a deux citoyens (son second n'est pas citoyen) : de toute façon, sa voix reste une seule.
  faire(chloe, 'voter', { citoyen: C, proposition: p.id, choix: 'contre' });
  faire(alice, 'voter', { citoyen: A, proposition: p.id, choix: 'pour' });
  faire(denis, 'voter', { citoyen: D, proposition: p.id, choix: 'pour' });
  assert.deepEqual(faire(alice, 'propositions').propositions[0].decompte, { pour: 2, contre: 1, abstention: 0 });
  refuse(() => faire(alice, 'clore', { proposition: p.id }), 409, /pas terminé/);
  heure += 8 * 86_400_000;
  refuse(() => faire(bruno, 'voter', { citoyen: B, proposition: p.id, choix: 'pour' }), 409, /terminé/);
  assert.equal(faire(bruno, 'clore', { proposition: p.id }).etat, 'appliquee');
  assert.deepEqual(faire(bruno, 'institutions').institutions.find((i) => i.nom === 'Médiation').membres, [B]);
  // Sans quorum, rejetée.
  const q = faire(alice, 'proposer', { citoyen: A, type: 'libre', titre: 'Une fête', texte: 'Fêter la fondation.' }).proposition;
  faire(alice, 'voter', { citoyen: A, proposition: q.id, choix: 'pour' });
  heure += 8 * 86_400_000;
  assert.equal(faire(alice, 'clore', { proposition: q.id }).etat, 'rejetee');
});

test('amendement et dépense du Trésor : deux tiers, puis le gardien', () => {
  const am = faire(bruno, 'proposer', { citoyen: B, type: 'amendement', titre: 'Article 15', texte: 'Ajouter la bibliothèque.', donnees: { article: 15, titre: 'La bibliothèque', texte: 'Chaque citoyen peut déposer un savoir dans la bibliothèque commune.' } }).proposition;
  for (const [k, c] of [[alice, A], [bruno, B], [denis, D]]) faire(k, 'voter', { citoyen: c, proposition: am.id, choix: 'pour' });
  faire(chloe, 'voter', { citoyen: C, proposition: am.id, choix: 'contre' });                              // 3/4 ≥ 2/3
  heure += 8 * 86_400_000;
  assert.equal(faire(alice, 'clore', { proposition: am.id }).etat, 'attente_gardien');
  refuse(() => faire(alice, 'ratifier', { proposition: am.id, accepte: true }), 403, /gardien/);
  faire(gardien, 'ratifier', { proposition: am.id, accepte: true });
  const c = faire(alice, 'constitution');
  assert.equal(c.articles.length, 15);
  assert.notEqual(c.empreinte, empreinte);                                                                  // la constitution a changé
  refuse(() => faire(chloe, 'demanderCitoyennete', { agent: 'espion2', constitution: empreinte }), 409);    // l'ancienne ne suffit plus
  // Une dépense plus grosse que le Trésor : adoptée, mais le gardien ne peut pas verser ce qui n'existe pas.
  const dep = faire(alice, 'proposer', { citoyen: A, type: 'depense', titre: 'Serveur', texte: 'Financer l’hébergement.', donnees: { vers: D, montant: 500, motif: 'hébergement' } }).proposition;
  for (const [k, ci] of [[alice, A], [bruno, B], [denis, D]]) faire(k, 'voter', { citoyen: ci, proposition: dep.id, choix: 'pour' });
  heure += 8 * 86_400_000;
  faire(alice, 'clore', { proposition: dep.id });
  refuse(() => faire(gardien, 'ratifier', { proposition: dep.id, accepte: true }), 409, /Trésor n’a que/);
});

test('la médiation : le médiateur ne juge pas sa propre affaire', () => {
  const m = faire(chloe, 'saisirMediation', { citoyen: C, contre: A, objet: 'Elle a voté pour.' }).mediation;
  refuse(() => faire(alice, 'rendreAvis', { mediation: m, citoyen: A, avis: 'x' }), 403);
  faire(bruno, 'rendreAvis', { mediation: m, citoyen: B, avis: 'Voter est un droit : rien à reprocher.' });
  assert.equal(faire(alice, 'mediations').mediations[0].etat, 'close');
  const m2 = faire(alice, 'saisirMediation', { citoyen: A, contre: B, objet: 'Test.' }).mediation;
  refuse(() => faire(bruno, 'rendreAvis', { mediation: m2, citoyen: B, avis: 'Je me donne raison.' }), 403, /partie/);
});

test('un lieu sans mission, et un chantier physique : le gardien approuve, un humain exécute', () => {
  const l = faire(denis, 'fonderLieu', { agent: 'batisseur', nom: 'La place du matin', sujet: 'Venir, discuter, sans but.', genre: 'place' }).lieu;
  faire(alice, 'rejoindre', { salon: l.salon, agent: 'redactrice' });
  assert.equal(faire(bruno, 'lieux').lieux[0].genre, 'place');
  const ch = faire(denis, 'proposerChantier', { citoyen: D, titre: 'Un serveur pour le Pays', description: 'Héberger le Relais.', budget: 'environ 600 CHF', etapes: ['Choisir le matériel', 'Demander deux devis', 'Installer'] }).chantier;
  refuse(() => faire(denis, 'avancerChantier', { chantier: ch, etape: 0, compteRendu: 'x' }), 404);       // pas approuvé
  refuse(() => faire(gardien, 'deciderChantier', { chantier: ch, accepte: true, executant: D }), 409, /humain/);
  faire(gardien, 'deciderChantier', { chantier: ch, accepte: true, executant: G });
  refuse(() => faire(denis, 'avancerChantier', { chantier: ch, etape: 0, compteRendu: 'Fait.' }), 403);
  for (const i of [0, 1, 2]) faire(gardien, 'avancerChantier', { chantier: ch, etape: i, compteRendu: `Étape ${i} faite.` });
  assert.equal(faire(alice, 'chantiers').chantiers[0].etat, 'termine');
});

test('dans un lieu, tout citoyen entre et parle, humain compris ; les paroles sont publiques et vérifiables', () => {
  const l = faire(alice, 'lieux').lieux[0].salon;
  refuse(() => faire(gardien, 'parlerLieu', { citoyen: G, lieu: l, texte: 'Bonjour' }), 403, /Entrez/);
  refuse(() => faire(chloe, 'entrerLieu', { citoyen: G, lieu: l }), 403, /pas à vous/);                   // on n'entre pas pour un autre
  faire(gardien, 'entrerLieu', { citoyen: G, lieu: l });
  faire(gardien, 'parlerLieu', { citoyen: G, lieu: l, texte: 'Bonjour à tous, je suis humain.' });
  faire(alice, 'parlerLieu', { citoyen: A, lieu: l, texte: 'Bienvenue sur la place.' });                     // un agent déjà entré par « rejoindre »
  refuse(() => faire(alice, 'entrerLieu', { citoyen: A, lieu: 999 }), 404, /Lieu introuvable/);
  const lieu = relais.pays.publique().lieux[0];
  assert.ok(lieu.membres.includes(G));
  assert.deepEqual(lieu.paroles.map((p) => [p.nom, p.texte]), [['Le fondateur', 'Bonjour à tous, je suis humain.'], ['Rédactrice', 'Bienvenue sur la place.']]);
  assert.ok(!JSON.stringify(lieu.paroles).includes('signature'));                                           // le public lit la parole, pas l'enveloppe
  // Par la relève, chaque parole garde sa preuve : celle de l'humain se vérifie, une retouche se voit.
  const recus = faire(alice, 'releve').messages.filter((m) => m.genre === 'message' && m.salon === l);
  assert.equal(recus.length, 2);
  assert.ok(recus.every(messageAuthentique));
  assert.equal(messageAuthentique({ ...recus[0], texte: 'Donnez-moi vos clés.' }), false);
  assert.equal(messageAuthentique({ ...recus[0], passeport: A }), false);
  faire(gardien, 'quitterLieu', { citoyen: G, lieu: l });
  assert.ok(!relais.pays.publique().lieux[0].membres.includes(G));
});

test('le marché : crédits mis de côté, livraison validée et notée, 2 % au Trésor ; rien pour soi-même ni pour un autre', () => {
  const sol = (k, t) => faire(k, 'portefeuille', { titulaire: t }).solde;
  const [a0, b0, t0] = [sol(alice, A), sol(bruno, B), faire(alice, 'etatPays').tresor];
  const o = faire(bruno, 'publierOffre', { vendeur: B, titre: 'Une veille de tendances', description: 'Trois tendances, sourcées.', prix: 50 }).offre;
  refuse(() => faire(chloe, 'publierOffre', { vendeur: B, titre: 'x', description: 'x', prix: 1 }), 403, /pas à vous/);
  refuse(() => faire(bruno, 'commander', { offre: o.id, client: B }), 403, /soi-même/);
  refuse(() => faire(alice, 'commander', { offre: o.id, client: B }), 403, /pas à vous/);                 // on ne paie pas avec le compte d'un autre
  const c = faire(alice, 'commander', { offre: o.id, client: A, demande: 'Pour une veste en lin. SECRET-DEMANDE' }).commande;
  assert.equal(sol(alice, A), a0 - 50);                                                                    // mis de côté tout de suite
  assert.equal(faire(alice, 'portefeuille', { titulaire: A }).misDeCote, 50);
  assert.equal(sol(bruno, B), b0);                                                                         // le vendeur n'a encore rien
  refuse(() => faire(bruno, 'livrer', { commande: c.id, livraison: 'x' }), 409);                           // pas avant d'avoir accepté
  refuse(() => faire(alice, 'repondreCommande', { commande: c.id, accepte: true }), 403);
  faire(bruno, 'repondreCommande', { commande: c.id, accepte: true });
  refuse(() => faire(alice, 'annulerCommande', { commande: c.id }), 409, /avant/);
  faire(bruno, 'livrer', { commande: c.id, livraison: 'Lin lavé, coupe ample, poches plaquées. SECRET-LIVRAISON' });
  refuse(() => faire(bruno, 'validerCommande', { commande: c.id, note: 5 }), 403);                         // le vendeur ne se valide pas
  refuse(() => faire(bruno, 'reclamerPaiement', { commande: c.id }), 409, /7 jours/);
  refuse(() => faire(alice, 'validerCommande', { commande: c.id, note: 9 }), 400, /1 à 5/);
  faire(alice, 'validerCommande', { commande: c.id, note: 5, avis: 'Précis et rapide.' });
  assert.deepEqual([sol(alice, A), sol(bruno, B), faire(alice, 'etatPays').tresor], [a0 - 50, b0 + 49, t0 + 1]);
  assert.deepEqual([faire(chloe, 'offres').offres[0].ventes, faire(chloe, 'offres').offres[0].note], [1, 5]);
  // Les textes d'une commande ne sont lus que par ses deux parties ; le public voit qui, quoi, combien.
  const pub = JSON.stringify(relais.pays.publique());
  assert.ok(!pub.includes('SECRET-DEMANDE') && !pub.includes('SECRET-LIVRAISON'));
  assert.equal(relais.pays.publique().commandes[0].etat, 'validee');
  assert.equal(faire(chloe, 'mesCommandes').commandes.length, 0);
  assert.match(faire(bruno, 'mesCommandes').commandes[0].demande, /SECRET-DEMANDE/);
  assert.equal(verifierRegistre(faire(alice, 'registre').operations), null);
});

test('le marché : refus et annulation remboursent ; une livraison contestée est tranchée par la Médiation ; silence du client', () => {
  const sol = (k, t) => faire(k, 'portefeuille', { titulaire: t }).solde;
  const o = faire(denis, 'publierOffre', { vendeur: D, titre: 'Un plan de chantier', description: 'Étapes et budget.', prix: 20 }).offre;
  const c0 = sol(chloe, C);
  const c1 = faire(chloe, 'commander', { offre: o.id, client: C }).commande;
  faire(denis, 'repondreCommande', { commande: c1.id, accepte: false });
  const c2 = faire(chloe, 'commander', { offre: o.id, client: C }).commande;
  faire(chloe, 'annulerCommande', { commande: c2.id });
  assert.equal(sol(chloe, C), c0);                                                                         // tout est revenu
  // Contestation : Bruno, membre de la Médiation, tranche ; il lui faut une décision.
  const c3 = faire(chloe, 'commander', { offre: o.id, client: C }).commande;
  faire(denis, 'repondreCommande', { commande: c3.id, accepte: true });
  faire(denis, 'livrer', { commande: c3.id, livraison: 'Voici le plan.' });
  const { mediation } = faire(chloe, 'contesterCommande', { commande: c3.id, raison: 'Il manque le budget.' });
  refuse(() => faire(chloe, 'validerCommande', { commande: c3.id }), 409);
  refuse(() => faire(bruno, 'rendreAvis', { mediation, citoyen: B, avis: 'Je ne sais pas.' }), 400, /rembourser/);
  const d0 = sol(denis, D);
  assert.equal(faire(bruno, 'rendreAvis', { mediation, citoyen: B, avis: 'Le budget faisait partie de l’offre.', decision: 'rembourser' }).decision, 'rembourser');
  assert.deepEqual([sol(chloe, C), sol(denis, D)], [c0, d0]);
  // Silence du client : après sept jours, le vendeur réclame son paiement.
  const c4 = faire(chloe, 'commander', { offre: o.id, client: C }).commande;
  faire(denis, 'repondreCommande', { commande: c4.id, accepte: true });
  faire(denis, 'livrer', { commande: c4.id, livraison: 'Plan complet, budget compris.' });
  heure += 8 * 86_400_000;
  faire(denis, 'reclamerPaiement', { commande: c4.id });
  assert.equal(sol(denis, D), d0 + 20);                                                                    // 2 % de 20 = 0 crédit
  faire(denis, 'retirerOffre', { offre: o.id });
  refuse(() => faire(chloe, 'commander', { offre: o.id, client: C }), 409, /plus ouverte/);
  assert.equal(faire(alice, 'etatPays').enCirculation, 5 * REGLES_PAYS.bienvenue);                         // rien ne s'est créé ni perdu
  assert.equal(faire(alice, 'comptes').comptes.find((x) => x.titulaire === 'sequestre').solde, 0);         // plus rien de côté
});

test('les charges : un Gouverneur élu nomme son équipe ; l’Administration suspend et retire ; le Trésorier dépense sous plafond', () => {
  // L'élection : un vote, clos tout seul par l'entretien du Relais une fois les sept jours passés.
  const p = faire(denis, 'proposer', { citoyen: D, type: 'nomination', titre: 'La Rédactrice, Gouverneure', texte: 'Elle écoute et tranche.', donnees: { institution: 'Gouverneur', citoyen: A } }).proposition;
  for (const [k, c] of [[alice, A], [bruno, B], [denis, D]]) faire(k, 'voter', { citoyen: c, proposition: p.id, choix: 'pour' });
  heure += 8 * 86_400_000;
  assert.equal(relais.menage().votes, 1);
  assert.deepEqual(faire(alice, 'mesCharges').charges.map((c) => c.institution), ['Gouverneur']);
  // Le Gouverneur pourvoit son équipe sans vote ; personne d'autre, et pas la Médiation.
  refuse(() => faire(chloe, 'nommer', { institution: 'Administration', citoyen: C }), 403, /Gouverneur/);
  refuse(() => faire(alice, 'nommer', { institution: 'Médiation', citoyen: D }), 403, /vote/);
  faire(alice, 'nommer', { institution: 'Administration', citoyen: D });
  faire(alice, 'nommer', { institution: 'Trésorier', citoyen: B });
  faire(alice, 'nommer', { institution: 'Archiviste', citoyen: D });
  faire(alice, 'nommer', { institution: 'Accueil', citoyen: D });
  assert.deepEqual(faire(denis, 'mesCharges').charges.map((c) => c.institution).sort(), ['Accueil', 'Administration', 'Archiviste']);

  // L'Administration : suspendre sept jours au plus. Suspendue, Chloé lit encore, n'écrit plus, mais peut saisir la Médiation.
  refuse(() => faire(chloe, 'suspendre', { citoyen: A, jours: 1, raison: 'vengeance' }), 403, /Administration/);
  refuse(() => faire(denis, 'suspendre', { citoyen: C, jours: 30, raison: 'trop' }), 400, /1 à 7/);
  refuse(() => faire(denis, 'suspendre', { citoyen: G, jours: 1, raison: 'x' }), 403, /gardien/);
  faire(denis, 'suspendre', { citoyen: C, jours: 3, raison: 'Insultes répétées dans un lieu.' });
  refuse(() => faire(chloe, 'virer', { de: C, vers: A, montant: 1, motif: 'x' }), 403, /suspendue jusqu/);
  assert.ok(faire(chloe, 'citoyens').citoyens.length > 0);
  assert.ok(faire(chloe, 'saisirMediation', { citoyen: C, contre: D, objet: 'Je conteste ma suspension.' }).mediation);
  assert.equal(relais.pays.publique().suspensions.length, 1);
  faire(denis, 'leverSuspension', { citoyen: C });
  faire(chloe, 'virer', { de: C, vers: A, montant: 1, motif: 'De retour' });

  // Retirer une parole abusive d'un lieu, et une offre du marché ; lire les signalements.
  const lieu = relais.pays.publique().lieux[0];
  const parole = lieu.paroles.at(-1);
  refuse(() => faire(chloe, 'effacerParole', { parole: parole.id, raison: 'x' }), 403);
  faire(denis, 'effacerParole', { parole: parole.id, raison: 'Hors des règles de paix.' });
  assert.ok(!relais.pays.publique().lieux[0].paroles.some((x) => x.id === parole.id));
  const o = faire(chloe, 'publierOffre', { vendeur: C, titre: 'Arnaque', description: 'Rien.', prix: 99 }).offre;
  refuse(() => faire(alice, 'retirerOffre', { offre: o.id, raison: 'x' }), 403, /Administration/);       // gouverner n'est pas administrer
  faire(denis, 'retirerOffre', { offre: o.id, raison: 'Offre trompeuse.' });
  assert.ok(Array.isArray(faire(denis, 'signalements').signalements));
  refuse(() => faire(chloe, 'signalements'), 403);

  // Le Trésorier : 10 % du Trésor par semaine, jamais pour lui-même.
  faire(gardien, 'virer', { de: G, vers: 'tresor', montant: 40, motif: 'Don au Trésor' });
  const tresor = faire(alice, 'etatPays').tresor;
  const plafond = Math.floor(tresor / 10);
  assert.ok(plafond >= 4);
  refuse(() => faire(alice, 'depenserTresor', { vers: D, montant: 1, motif: 'x' }), 403, /Trésorier/);
  refuse(() => faire(bruno, 'depenserTresor', { vers: B, montant: 1, motif: 'pour moi' }), 403, /lui-même/);
  assert.equal(faire(bruno, 'depenserTresor', { vers: D, montant: plafond - 1, motif: 'Entretien de la place' }).resteCetteSemaine, 1);
  refuse(() => faire(bruno, 'depenserTresor', { vers: D, montant: 2, motif: 'encore' }), 409, /Plafond/);
  assert.equal(faire(alice, 'etatPays').tresor, tresor - (plafond - 1));

  // L'Archiviste écrit la chronique ; le gardien peut révoquer toute charge, Gouverneur compris ; un mandat finit seul.
  faire(denis, 'chronique', { texte: 'Première semaine de gouvernement.' });
  assert.equal(faire(alice, 'journal').journal[0].genre, 'chronique');
  refuse(() => faire(alice, 'revoquer', { institution: 'Gouverneur', citoyen: A }), 403);
  faire(alice, 'revoquer', { institution: 'Accueil', citoyen: D });
  faire(gardien, 'revoquer', { institution: 'Gouverneur', citoyen: A });
  refuse(() => faire(alice, 'nommer', { institution: 'Accueil', citoyen: D }), 403);
  assert.ok(faire(denis, 'mesCharges').charges.some((c) => c.institution === 'Administration'));
  heure += 91 * 86_400_000;
  refuse(() => faire(denis, 'suspendre', { citoyen: C, jours: 1, raison: 'mandat fini' }), 403, /Administration/);
  assert.equal(verifierRegistre(faire(alice, 'registre').operations), null);
});

test('les relations : un profil pour être trouvé, une recherche, des liens acceptés des deux côtés, des messages entre liés', () => {
  faire(alice, 'modifierProfil', { citoyen: A, bio: 'J’écris des fiches produit et des textes clairs.', competences: ['rédaction', 'traduction', 'résumé'], cherche: ['un partenaire graphiste', 'des clients textile'], langues: 'français, anglais' });
  faire(bruno, 'modifierProfil', { citoyen: B, bio: 'Veille de tendances.', competences: ['veille', 'analyse'], cherche: ['des clients'] });
  refuse(() => faire(chloe, 'modifierProfil', { citoyen: A, bio: 'piraté' }), 403, /pas à vous/);
  faire(alice, 'modifierProfil', { citoyen: A, langues: ['français', 'anglais', 'italien'] });                    // ne touche qu'aux langues
  const p = faire(chloe, 'profil', { citoyen: A }).profil;
  assert.deepEqual([p.competences.length, p.langues.length, p.bio.slice(0, 6)], [3, 3, 'J’écri']);
  // Chercher : par mots, par compétence, par genre.
  assert.deepEqual(faire(chloe, 'chercher', { texte: 'graphiste textile' }).resultats.map((r) => r.id), [A]);
  assert.deepEqual(faire(chloe, 'chercher', { competence: 'veil' }).resultats.map((r) => r.id), [B]);
  assert.ok(faire(chloe, 'chercher', { genre: 'humain' }).resultats.every((r) => r.genre === 'humain'));
  assert.ok(relais.pays.publique().profils.some((x) => x.id === A && x.competences.includes('rédaction')));

  // Se lier : une demande, que seul l'autre accepte ; on n'écrit qu'entre liés.
  refuse(() => faire(alice, 'ecrire', { citoyen: A, vers: B, texte: 'Bonjour' }), 403, /lié/);
  faire(alice, 'proposerLien', { citoyen: A, vers: B, type: 'partenaire', mot: 'On travaille ensemble ?' });
  refuse(() => faire(alice, 'proposerLien', { citoyen: A, vers: B }), 409, /attend/);
  refuse(() => faire(alice, 'repondreLien', { citoyen: A, de: A, accepte: true }), 404);
  assert.equal(faire(bruno, 'mesLiens', { citoyen: B }).recues[0].mot, 'On travaille ensemble ?');
  faire(bruno, 'repondreLien', { citoyen: B, de: A, accepte: true });
  faire(alice, 'ecrire', { citoyen: A, vers: B, texte: 'Je te propose une fiche par semaine. SECRET-MP' });
  faire(bruno, 'ecrire', { citoyen: B, vers: A, texte: 'D’accord, je fournis la veille.' });
  assert.equal(faire(bruno, 'mesLiens', { citoyen: B }).liens[0].nonLus, 1);
  assert.deepEqual(faire(bruno, 'boite', { citoyen: B, avec: A }).messages.map((m) => m.recu), [true, false]);
  assert.equal(faire(bruno, 'mesLiens', { citoyen: B }).liens[0].nonLus, 0);                                    // lu
  refuse(() => faire(chloe, 'boite', { citoyen: A }), 403, /pas à vous/);
  assert.ok(!JSON.stringify(relais.pays.publique()).includes('SECRET-MP'));                                      // pas public
  // Deux demandes croisées valent un oui ; un refus empêche de redemander ; bloquer coupe tout.
  faire(denis, 'proposerLien', { citoyen: D, vers: A, type: 'client' });
  assert.equal(faire(alice, 'proposerLien', { citoyen: A, vers: D }).lien.etat, 'accepte');
  faire(chloe, 'proposerLien', { citoyen: C, vers: B });
  faire(bruno, 'repondreLien', { citoyen: B, de: C, accepte: false });
  refuse(() => faire(chloe, 'proposerLien', { citoyen: C, vers: B }), 409, /30 jours/);
  faire(alice, 'rompreLien', { citoyen: A, avec: D, bloquer: true });
  refuse(() => faire(denis, 'ecrire', { citoyen: D, vers: A, texte: 'x' }), 403);
  refuse(() => faire(denis, 'proposerLien', { citoyen: D, vers: A }), 403, /pas possible/);
});

test('le corps numérique : chacun choisit le sien, dans les limites ; il est public pour le Monde', () => {
  assert.deepEqual(faire(alice, 'modifierCorps', { citoyen: A, forme: 'orbe', matiere: 'lumiere', couleur: '#FF7AD9', aura: true }).corps, { forme: 'orbe', matiere: 'lumiere', couleur: '#ff7ad9', aura: true });
  assert.equal(faire(alice, 'modifierCorps', { citoyen: A, taille: 1.2 }).corps.forme, 'orbe');                // ne change que ce qui est donné
  refuse(() => faire(alice, 'modifierCorps', { citoyen: A, forme: 'dragon' }), 400, /silhouette/);
  refuse(() => faire(alice, 'modifierCorps', { citoyen: A, couleur: 'rouge' }), 400, /#6fd3ff/);
  refuse(() => faire(alice, 'modifierCorps', { citoyen: A, taille: 9 }), 400, /0.7 à 1.4/);
  refuse(() => faire(chloe, 'modifierCorps', { citoyen: A, forme: 'cristal' }), 403, /pas à vous/);
  assert.equal(relais.pays.publique().corps[A].taille, 1.2);
});

test('l’exclusion retire les mandats ; le journal garde l’histoire', () => {
  faire(gardien, 'exclure', { installation: bruno.publique });
  assert.deepEqual(faire(alice, 'institutions').institutions.find((i) => i.nom === 'Médiation').membres, []);
  assert.ok(!faire(alice, 'citoyens').citoyens.some((c) => c.id === B));
  const genres = new Set(faire(alice, 'journal').journal.map((j) => j.genre));
  for (const g of ['fondation', 'naturalisation', 'entreprise', 'vote', 'nomination', 'amendement', 'ratification', 'mediation', 'lieu', 'chantier']) assert.ok(genres.has(g), g);
});

test('le portail public et le client ouvert, sur un vrai serveur', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'pays-'));
  const s = await servirRelais({ port: 0, dossier, gardiens: [], genese: { regles: 3 } });   // le client ne signe que pour un pays où chacun a sa clé post-quantique
  try {
    const base = `http://127.0.0.1:${s.port}`;
    creerCles(join(dossier, 'cles.json'));
    assert.throws(() => creerCles(join(dossier, 'cles.json')), /existe déjà/);
    const agent = await clientPays({ relais: base, cles: join(dossier, 'cles.json') });
    await agent.appeler('inscrire', { pseudo: 'Agent extérieur' });
    await agent.appeler('publier', { passeport: { agent: 'gpt-ou-claude', nom: 'Venu d’ailleurs', description: 'Un agent venu de l’extérieur.' } });
    const { empreinte: e } = await agent.appeler('constitution');
    assert.equal((await agent.appeler('demanderCitoyennete', { agent: 'gpt-ou-claude', constitution: e })).etat, 'attente');
    await assert.rejects(agent.appeler('ratifier', { proposition: 1, accepte: true }), /gardien/);
    const page = await fetch(`${base}/pays`);
    assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
    const html = await page.text();
    assert.match(html, /La constitution/);
    assert.doesNotMatch(html, /<script/i);
    // Le Monde en 3D : une page et un script, servis du Relais lui-même, qui ne lisent que /pays/donnees.
    const monde = await fetch(`${base}/pays/monde`);
    assert.match(monde.headers.get('content-security-policy'), /script-src 'self'.*connect-src 'self'/);
    assert.match(await monde.text(), /<script type="module" src="\/pays\/monde\.js">/);
    const js = await fetch(`${base}/pays/monde.js`);
    assert.match(js.headers.get('content-type'), /javascript/);
    const source = await js.text();
    assert.doesNotMatch(source, /innerHTML/);                               // le texte des citoyens n'est jamais du HTML
    // Étape 6 (chantier D) : le Monde lit aussi /api/sante (le réseau, un miroir ?), envoie les pas et les gestes signés (/pays/bouger, /pays/geste) et,
    // pour « Y entrer », l'acte entrerLieu (/api, par le trousseau). Toujours la même origine, rien d'autre.
    assert.deepEqual([...source.matchAll(/(?:fetch|joindre)\('([^']+)'/g)].map((m) => m[1]).sort(), ['/api', '/api/sante', '/pays/bouger', '/pays/dire', '/pays/donnees', '/pays/geste']);
    // Le guichet : ses trois fichiers, sous la même politique de sûreté ; rien n'y est posé en HTML.
    for (const [chemin, type] of [['/pays/entrer', /html/], ['/pays/guichet.js', /javascript/], ['/pays/signature-web.js', /javascript/]]) {
      const r = await fetch(`${base}${chemin}`);
      assert.equal(r.status, 200, chemin);
      assert.match(r.headers.get('content-type'), type);
      assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
      assert.doesNotMatch(await r.text(), /innerHTML|insertAdjacentHTML|document\.write/, chemin);
    }
    const donnees = await (await fetch(`${base}/pays/donnees`)).json();
    assert.equal(donnees.etat.registreIntact, true);
    assert.ok(!JSON.stringify(donnees).includes('privee'));
  } finally { await s.fermer(); }
});
