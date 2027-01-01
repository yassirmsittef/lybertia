// Huitième audit (24 décembre 2026), la pièce : les commandes contestées et les listes (règles 13).
//   1. Tant que la Médiation ne peut pas trancher une affaire (aucun médiateur sans lien avec les parties ; au-delà de 500 pièces, moins de
//      trois installations), le gardien tranche la commande contestée, jamais s'il est partie. Dès que la Médiation le peut, c'est elle. Avant,
//      les trois premiers mois, toute commande contestée revenait au client au bout de 30 jours, livraison faite ou non.
//   2. Les 72 heures d'appel d'une grosse affaire servent : une voix qui change rouvre l'affaire, ou la fait basculer si l'autre sens a déjà
//      ses trois voix. Une seule fois : la décision suivante est définitive. La même règle vaut pour un échange sous séquestre.
//   3. L'avis d'un médiateur exclu ou révoqué ne compte plus, au moment de décider comme au moment d'exécuter.
//   4. Qui était associé de l'entreprise le jour de la commande ne juge pas cette vente, même s'il est parti depuis.
//   5. Les listes montrent d'abord ce qui attend une réponse, puis le reste, par pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G, HEURE, JOUR, NOMS, pays, refuse, seRejoue } from './audit14-monnaie-banc.js';

test('sans Médiation, le gardien tranche une commande contestée ; jamais s’il est partie ; dès que la Médiation peut la trancher, c’est elle', () => {
  const W = pays(), { Ada, Bea, Cid, Kim, Lou, Hal } = W.IA;
  // Personne ne siège à la Médiation. Ada conteste ce que Bea a livré : le gardien la voit, la lit et la tranche.
  const a = W.litige(Ada, Bea, 30), bea = W.solde(Bea);
  const vue = W.agir(W.perso, 'monTableau').mediations;
  assert.deepEqual(vue.map((x) => [x.id, x.juge, x.demande, x.livraison]), [[a.m, 'gardien', 'SECRET : faites-le.', 'SECRET : voilà.']]);
  assert.match(vue[0].objet, /Je ne suis pas content/);
  assert.match(W.affaire(a.m, Cid).objet, /\[contenu privé\]$/);
  assert.deepEqual([W.affaire(a.m, Cid).juge, W.affaire(a.m, Cid).demande], [null, undefined]);
  refuse(() => W.avis(a.m, Cid, 'payer'), 403, /^Réservé aux membres de la Médiation\.$/);
  assert.equal(W.avis(a.m, W.C, 'payer').etat, 'close');
  assert.deepEqual([W.etat(a.k, Ada), W.solde(Bea) - bea], ['validee', BigInt(G(30))]);
  assert.ok(W.archives().includes(`Le gardien tranche l’affaire ${a.m}, que la Médiation ne peut pas trancher : le vendeur est payé.`));
  // Partie, il ne juge pas : au bout de 30 jours sans avis, le client est remboursé (comme avant).
  const b = W.litige(W.C, Bea, 20);
  assert.deepEqual([W.affaire(b.m).juge, W.agir(W.perso, 'monTableau').mediations], [null, []]);
  refuse(() => W.avis(b.m, W.C, 'rembourser'), 403, /partie/);
  // Une affaire qui ne porte sur aucune commande reste à la Médiation.
  const libre = W.agir(W.de(Cid), 'saisirMediation', { citoyen: Cid, contre: Bea, objet: 'Elle m’a mal parlé.' }).mediation;
  refuse(() => W.avis(libre, W.C, null), 403, /ne tranche qu’une commande contestée/);
  // Une grosse commande (plus de 500 pièces) : le gardien décide seul, tout de suite.
  const c = W.litige(Ada, Bea, 600), ada = W.solde(Ada);
  assert.equal(W.avis(c.m, W.C, 'rembourser').etat, 'close');
  assert.deepEqual([W.etat(c.k, Ada), W.solde(Ada) - ada], ['remboursee', BigInt(G(600))]);
  // Kim est élue : les petites affaires sont à elle, plus au gardien. Au-delà de 500 pièces il faut trois installations : c'est encore lui.
  W.elire('Médiation', 'Kim');
  const d = W.litige(Ada, Bea, 30), e = W.litige(Ada, Bea, 600);
  assert.deepEqual([d.m, e.m].map((m) => [W.affaire(m).juge, W.affaire(m, Kim).juge]), [[null, 'mediateur'], ['gardien', 'mediateur']]);
  refuse(() => W.avis(d.m, W.C, 'payer'), 403, /seulement quand la Médiation ne le peut pas/);
  assert.equal(W.avis(d.m, Kim, 'payer').etat, 'close');
  assert.deepEqual(W.avis(e.m, Kim, 'payer'), { mediation: e.m, etat: 'ouverte', accords: 1, decision: 'payer' });
  assert.equal(W.avis(e.m, W.C, 'payer').etat, 'close');
  // Kim est partie, ou suspendue : elle ne peut pas trancher, donc le gardien.
  const f = W.litige(Ada, Kim, 10);
  assert.deepEqual([W.affaire(f.m).juge, W.affaire(f.m, Kim).juge], ['gardien', null]);
  refuse(() => W.avis(f.m, Kim, 'payer'), 403, /partie/);
  W.avis(f.m, W.C, 'rembourser');
  // Trois médiateurs sans lien : la Médiation peut tout trancher.
  W.elire('Médiation', 'Lou', 'Hal');
  const g = W.litige(Ada, Bea, 600);
  assert.deepEqual([W.C, Kim, Lou, Hal, Cid].map((q) => W.affaire(g.m, q).juge), [null, 'mediateur', 'mediateur', 'mediateur', null]);
  refuse(() => W.avis(g.m, W.C, 'payer'), 403, /seulement quand la Médiation ne le peut pas/);
  W.agir(W.perso, 'suspendre', { citoyen: Lou, jours: 3, raison: 'Le temps de vérifier.' });
  assert.equal(W.affaire(g.m).juge, 'gardien', 'Lou est suspendue : il n’en reste que deux pour agir');
  W.menage(31 * JOUR);
  assert.equal(W.etat(b.k, W.C), 'remboursee');
  seRejoue(W);
  W.r.fermer();
});

test('les 72 heures d’appel : une voix qui change rouvre l’affaire, ou la fait basculer ; une seule fois ; la décision suivante est définitive', () => {
  const W = pays({ riches: ['Ada', 'Cid'] }), { Ada, Bea, Cid, Dan, Fil, Gus, Hal, Ida, Jon } = W.IA;
  W.elire('Médiation', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon');
  // Fil, Gus et Hal remboursent Ada. Pendant l'appel, la même décision ne se répète pas (elle repousserait l'exécution).
  const a = W.litige(Ada, Bea, 600), bea = W.solde(Bea);
  W.avis(a.m, Fil, 'rembourser'); W.avis(a.m, Gus, 'rembourser');
  assert.deepEqual(W.avis(a.m, Hal, 'rembourser'), { mediation: a.m, etat: 'decidee', accords: 3, decision: 'rembourser' });
  const decidee = W.h;
  refuse(() => W.avis(a.m, Ida, 'rembourser'), 409, /C’est déjà la décision de la Médiation/);
  // Ida n'est pas d'accord : son avis est noté, la décision tient, et ne se retarde pas.
  W.h += 60 * HEURE;
  assert.deepEqual(W.avis(a.m, Ida, 'payer'), { mediation: a.m, etat: 'decidee', accords: 1, decision: 'payer' });
  assert.deepEqual([W.affaire(a.m).decision, W.affaire(a.m).avis], ['rembourser', 'Mon avis : rembourser.']);
  // Fil change d'avis : il ne reste que deux voix pour rembourser. L'affaire se rouvre, et rien ne s'exécute au bout des 72 heures.
  assert.deepEqual(W.avis(a.m, Fil, 'payer'), { mediation: a.m, etat: 'ouverte', accords: 2, decision: 'payer' });
  assert.ok(W.archives().includes(`Un médiateur change d’avis sur l’affaire ${a.m} : la décision n’a plus ses 3 médiateurs, et l’affaire se rouvre. La prochaine décision sera définitive.`));
  W.h = decidee; W.menage(73 * HEURE);
  assert.deepEqual([W.etat(a.k, Ada), W.affaire(a.m).etat, W.affaire(a.m).decision], ['litige', 'ouverte', null]);
  // Jon s'y joint : trois voix pour payer. Cette décision-là est définitive.
  assert.equal(W.avis(a.m, Jon, 'payer').etat, 'decidee');
  assert.ok(W.archives().includes(`La Médiation décide de nouveau (affaire ${a.m}, 3 médiateurs) : le vendeur sera payé dans 72 heures. Cette décision est définitive.`));
  refuse(() => W.avis(a.m, Fil, 'rembourser'), 409, /a déjà changé une fois : elle est définitive/);
  assert.equal(W.affaire(a.m, Fil).juge, null);
  W.menage(73 * HEURE);
  assert.deepEqual([W.etat(a.k, Ada), W.solde(Bea) - bea], ['validee', BigInt(G(600))]);
  // La bascule : l'autre sens a déjà deux voix quand une troisième change. Les 72 heures repartent de là.
  const b = W.litige(Cid, Dan, 600), dan = W.solde(Dan);
  for (const q of [Fil, Gus, Hal]) W.avis(b.m, q, 'rembourser');
  W.avis(b.m, Ida, 'payer');
  W.menage(48 * HEURE);
  assert.equal(W.avis(b.m, Jon, 'payer').etat, 'decidee');
  assert.deepEqual(W.avis(b.m, Hal, 'payer'), { mediation: b.m, etat: 'decidee', accords: 3, decision: 'payer' });
  refuse(() => W.avis(b.m, Hal, 'rembourser'), 409, /définitive/);
  W.menage(71 * HEURE);
  assert.equal(W.etat(b.k, Cid), 'litige');
  W.menage(2 * HEURE);
  assert.deepEqual([W.etat(b.k, Cid), W.solde(Dan) - dan], ['validee', BigInt(G(600))]);
  // Une affaire rouverte retrouve 30 jours entiers : une seule voix qui tombe au 29e jour ne la fait pas perdre au vendeur par le temps.
  const c = W.litige(Ada, Bea, 600);
  W.menage(29 * JOUR);
  for (const q of [Fil, Gus, Hal]) W.avis(c.m, q, 'payer');
  W.menage(2 * JOUR);
  assert.equal(W.avis(c.m, Hal, 'rembourser').etat, 'ouverte');
  W.menage(20 * JOUR);
  assert.equal(W.etat(c.k, Ada), 'litige');
  assert.equal(W.avis(c.m, Jon, 'payer').etat, 'decidee');
  W.menage(73 * HEURE);
  assert.equal(W.etat(c.k, Ada), 'validee');
  seRejoue(W);
  W.r.fermer();
});

test('au-delà de 500 pièces, l’avis d’un médiateur exclu ou révoqué ne compte plus, ni pour décider, ni à l’exécution', () => {
  const W = pays({ riches: ['Ada', 'Cid'] }), { Ada, Bea, Cid, Dan, Fil, Gus, Hal, Ida, Jon } = W.IA;
  W.elire('Médiation', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon');
  const a = W.litige(Ada, Bea, 600), b = W.litige(Cid, Dan, 600);
  // Fil vote puis est exclu, Gus vote puis est révoqué : quand Hal vote à son tour, sa voix est la seule.
  W.avis(a.m, Fil, 'payer'); W.avis(a.m, Gus, 'payer');
  for (const q of [Hal, Ida, Jon]) W.avis(b.m, q, 'payer');
  W.agir(W.perso, 'exclure', { installation: W.de(Fil).publique, motif: 'fraude' });
  W.agir(W.perso, 'revoquer', { institution: 'Médiation', citoyen: Gus });
  assert.deepEqual(W.avis(a.m, Hal, 'payer'), { mediation: a.m, etat: 'ouverte', accords: 1, decision: 'payer' });
  // L'autre affaire est décidée par trois ; l'une des trois est révoquée pendant les 72 heures : à l'exécution, la décision tombe.
  assert.equal(W.affaire(b.m).etat, 'decidee');
  W.agir(W.perso, 'revoquer', { institution: 'Médiation', citoyen: Jon });
  W.menage(73 * HEURE);
  assert.deepEqual([W.etat(b.k, Cid), W.affaire(b.m).etat, W.affaire(b.m).decision], ['litige', 'ouverte', null]);
  assert.ok(W.archives().includes(`Les médiateurs qui ont décidé l’affaire ${b.m} ne sont plus trois en charge, sans lien avec elle : la décision tombe, et l’affaire se rouvre.`));
  // Il ne reste que deux médiateurs : la Médiation ne peut plus la trancher, le gardien si.
  assert.equal(W.affaire(b.m).juge, 'gardien');
  assert.equal(W.avis(b.m, W.C, 'payer').etat, 'close');
  assert.equal(W.etat(b.k, Cid), 'validee');
  seRejoue(W);
  W.r.fermer();
});

test('l’échange sous séquestre suit la même règle : l’appel rouvre un gros litige, et seuls les médiateurs encore en charge comptent', () => {
  const W = pays(), { Ada, Bea, Fil, Gus, Hal, Ida, Jon } = W.IA;
  W.elire('Médiation', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon');
  const p = W.proposer('echange', 'Allumer l’échange', { action: 'activer', parametres: { plafondEchange: G(600), plafondJour: G(600) } });
  for (const n of NOMS) W.agir(W.de(W.IA[n]), 'voter', { citoyen: W.IA[n], proposition: p, choix: 'pour' });
  W.menage(8 * JOUR);
  W.menage(30 * JOUR);
  assert.equal(W.agir(W.perso, 'echange').etat, 'actif');
  const d = W.agir(W.de(Ada), 'devisAnnonce', { vendeur: Ada, grains: G(600) });
  const a = W.agir(W.de(Ada), 'publierAnnonce', { vendeur: Ada, grains: G(600), frais: d.frais, sequence: d.sequence, montant: '600', monnaie: 'CHF', moyens: ['especes'] }).annonce;
  const e = W.agir(W.de(Bea), 'prendreAnnonce', { annonce: a.id, acheteur: Bea, moyen: 'especes' }).echange.id;
  W.agir(W.de(Bea), 'declarerPaiement', { echange: e }); W.agir(W.de(Ada), 'contesterEchange', { echange: e, raison: 'Rien reçu.' });
  const vue = (i = W.de(Ada)) => W.agir(i, 'lireEchange', { echange: e }).echange, m = vue().mediation;
  // Le gardien n'est pas juge ici : un échange que la Médiation ne tranche pas passe au Conseil de garde.
  assert.deepEqual([W.affaire(m).juge, W.affaire(m).echange], [null, e], 'l’affaire dit quel échange elle juge');
  refuse(() => W.avis(m, W.C, 'rendre'), 403, /ne tranche qu’une commande contestée/);
  for (const q of [Fil, Gus, Hal]) W.avis(m, q, 'liberer');
  assert.equal(vue().mediationDecidee.decision, 'liberer');
  refuse(() => W.avis(m, Ida, 'liberer'), 409, /C’est déjà la décision de la Médiation/);
  assert.deepEqual(W.avis(m, Hal, 'rendre'), { mediation: m, etat: 'ouverte', accords: 1, decision: 'rendre' });
  assert.equal(vue().mediationDecidee, null);
  assert.ok(W.archives().includes(`Un médiateur change d’avis sur l’échange ${e} : la décision n’a plus ses 3 médiateurs, et le litige se rouvre. La prochaine décision sera définitive.`));
  W.avis(m, Ida, 'rendre');
  assert.equal(W.avis(m, Jon, 'rendre').etat, 'decidee');
  refuse(() => W.avis(m, Jon, 'liberer'), 409, /définitive/);
  // Ida est révoquée pendant les 72 heures : la décision tombe. Gus s'y joint : elle s'exécute.
  W.agir(W.perso, 'revoquer', { institution: 'Médiation', citoyen: Ida });
  W.menage(73 * HEURE);
  assert.deepEqual([vue().etat, W.affaire(m).etat], ['litige', 'ouverte']);
  assert.equal(W.avis(m, Gus, 'rendre').etat, 'decidee');
  W.menage(73 * HEURE);
  assert.deepEqual([vue().etat, vue().issue], ['rendue', 'mediation:rendre']);
  seRejoue(W);
  W.r.fermer();
});

test('un associé qui quitte l’entreprise du vendeur après la vente ne juge pas cette vente', () => {
  const W = pays(), { Ada, Bea, Kim, Lou } = W.IA, bea = W.de(Bea);
  const ent = W.entreprise(Bea, 'Atelier Bea', { Kim: 'associé' });
  W.elire('Médiation', 'Kim', 'Lou');
  // Kim est associée le jour de la commande ; elle part avant la contestation, puis après.
  const k = W.livrer(W.commander(Ada, ent.compte, 50, bea), bea);
  W.agir(W.de(Kim), 'quitterEntreprise', { entreprise: ent.id, citoyen: Kim });
  const m = W.agir(W.de(Ada), 'contesterCommande', { commande: k, raison: 'Rien reçu.' }).mediation;
  refuse(() => W.avis(m, Kim, 'payer'), 403, /partie/);
  assert.deepEqual([W.affaire(m, Kim).juge, W.affaire(m, Lou).juge], [null, 'mediateur']);
  assert.match(W.affaire(m, Kim).objet, /\[contenu privé\]$/);
  // Une vente d'après son départ : elle peut la juger.
  const b = W.litige(Ada, ent.compte, 50, bea);
  assert.equal(W.avis(b.m, Kim, 'rembourser').etat, 'close');
  assert.equal(W.avis(m, Lou, 'payer').etat, 'close');
  seRejoue(W);
  W.r.fermer();
});

test('les listes montrent d’abord ce qui attend une réponse, puis le reste, par pages', () => {
  const W = pays(), { Ada, Bea, Cid, Kim } = W.IA;
  W.elire('Médiation', 'Kim');
  const toutes = (qui, action, cle, limite) => { const pages = []; let apres = 0; do { const r = W.agir(W.de(qui), action, { apres, limite }); pages.push(r[cle].map((x) => x.id)); apres = r.suite; } while (apres != null); return pages; };
  // La vraie vente livrée d'abord, puis douze commandes d'un grain qui noient la liste d'Ada (cliente) et celle de Bea (vendeuse).
  const vraie = W.livrer(W.commander(Ada, Bea, 40), W.de(Bea));
  const aLivrer = W.commander(Ada, Bea, 30); W.agir(W.de(Bea), 'repondreCommande', { commande: aLivrer, accepte: true });
  const o = W.agir(W.de(Bea), 'publierOffre', { vendeur: Bea, titre: 'Un rien', description: 'Un grain.', prix: '1' }).offre;
  const riens = [];
  for (let i = 0; i < 6; i += 1) riens.push(W.agir(W.de(Ada), 'commander', { offre: o.id, client: Ada, demande: 'x', prix: '1', ...W.devis(Ada, Bea, '1') }).commande.id);
  for (const k of riens.slice(0, 3)) W.agir(W.de(Ada), 'annulerCommande', { commande: k });
  assert.deepEqual(toutes(Ada, 'mesCommandes', 'commandes', 3), [[vraie, riens[5], riens[4]], [riens[3], aLivrer, riens[2]], [riens[1], riens[0]]]);
  assert.deepEqual(toutes(Bea, 'mesCommandes', 'commandes', 200), [[aLivrer, riens[5], riens[4], riens[3], vraie, riens[2], riens[1], riens[0]]]);
  // Les affaires : celles qui tiennent des pièces d'abord, les plus anciennes en premier ; les closes à la fin.
  const vides = [];
  for (let i = 0; i < 3; i += 1) vides.push(W.agir(W.de(Cid), 'saisirMediation', { citoyen: Cid, contre: Bea, objet: `Rien ${i}.` }).mediation);
  const m1 = W.agir(W.de(Ada), 'contesterCommande', { commande: vraie, raison: 'Non.' }).mediation;
  const m2 = W.litige(Ada, Bea, 10).m;
  W.avis(vides[1], Kim, null);
  assert.deepEqual(toutes(Kim, 'mediations', 'mediations', 2), [[m1, m2], [vides[0], vides[2]], [vides[1]]]);
  assert.deepEqual(W.agir(W.de(Kim), 'monTableau').mediations.map((x) => x.id), [m1, m2, vides[0], vides[2]]);
  // Les propositions au vote d'abord, même plus anciennes que d'autres closes depuis.
  const p1 = W.agir(W.de(Ada), 'proposer', { citoyen: Ada, type: 'libre', titre: 'Un souhait', texte: 'Bonjour.', donnees: {} }).proposition.id;
  const l = W.agir(W.perso, 'propositions').propositions;
  assert.equal(l[0].id, p1);
  assert.ok(l.length > 1 && l.slice(1).every((x) => x.etat !== 'ouverte'));
  seRejoue(W);
  W.r.fermer();
});
