// Contre-audit du huitième (25 décembre 2026) : la pièce, attaquée une seconde fois après ses corrections.
//   1. Des inconnus reçus par le même siège de l'Accueil sont payés chacun pour leur travail voté.
//   2. Un vendeur qui ne répond jamais n'arrête plus les acheteurs ; personne ne ferme ses annonces l'une après l'autre.
//   3. Un exclu retrouve ses parts dans les améliorations, et sa vente livrée ne passe pas à un associé.
//   4. Le compte commun plein laisse à chacun de ceux de l'Accueil ses deux premières pièces.
//   5. Qui propose une dépense sait ce que son bénéficiaire peut encore recevoir.
//   6. Un médiateur passé dans l'entreprise pendant la commande ne juge pas cette vente.
import test from 'node:test';
import assert from 'node:assert/strict';
import { traduire } from '../src/messages.js';
import { G, HEURE, JOUR, pays, seRejoue } from './audit14-monnaie-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });
const actifs = (W, l) => { for (const c of l) W.agir(W.de(c), 'modifierProfil', { citoyen: c, bio: `Vivant ${W.h}` }); };

test('1 et 5 — le même siège de l’Accueil : chacun est payé pour son travail, trois parts en tout ; une dépense impossible se dit dès la proposition', () => {
  const W = pays({ riches: [], attendre: 32 }), { IA } = W;
  W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: IA.Ada });
  const n = Array.from({ length: 5 }, (_, k) => W.entrer(60 + k, `Nouveau${k}`, IA.Ada)), tous = [...Object.values(IA), ...n];
  const epoque = () => W.r.piece().piece.epoque;
  while (Number(epoque().numero) < 4) { actifs(W, tous); W.menage(5 * JOUR); }
  const max = BigInt(epoque().plafond) / 100n;
  const proposer = (par, vers, g) => W.agir(W.de(par), 'proposer', { citoyen: par, type: 'depense', titre: 'Un travail', texte: 'Payer un travail fait.', donnees: { vers, montant: String(g), motif: 'Un travail' } });
  const depenses = (l) => {
    const ps = l.map(([par, vers, g]) => { const r = proposer(par, vers, g); assert.equal(r.avertissement, undefined); return r.proposition.id; });
    for (const p of ps) for (const c of Object.values(IA)) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
    W.menage(8 * JOUR);
    for (const p of ps) if (W.proposition(p).etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
    return ps.map((p) => W.proposition(p));
  };
  const r = depenses([[IA.Bea, n[0], max], [IA.Cid, n[1], max], [IA.Dan, n[2], max - 1n], [IA.Eve, n[3], max]]);
  assert.deepEqual(r.map((x) => x.etat), ['appliquee', 'appliquee', 'appliquee', 'inapplicable']);
  assert.match(r[3].bilan.raison, /même siège de l’Accueil/); assert.doesNotMatch(r[3].bilan.raison, /parrain/); assert.notEqual(traduire(r[3].bilan.raison, 'en'), r[3].bilan.raison);
  assert.deepEqual(n.slice(0, 4).map((c) => W.solde(c)), [max, max, max - 1n, 0n]);
  // Chacun garde sa propre part au plus : la proposition le dit, dans les deux langues, sans être refusée.
  const a = proposer(IA.Fil, n[0], max / 2n);
  assert.match(a.avertissement, /il lui en reste 0 à recevoir/); assert.notEqual(traduire(a.avertissement, 'en'), a.avertissement);
  assert.equal(a.proposition.etat, 'ouverte');
  seRejoue(W); W.r.fermer();
});

test('2 — un vendeur muet n’arrête personne ; on ne lui reprend rien pendant trente jours ; sa réputation le dit', () => {
  const W = pays({ riches: ['Ada', 'Bea'] }), { IA } = W, { Ada, Bea, Eve, Kim, Lou } = IA;
  W.elire('Médiation', 'Fil', 'Gus', 'Hal');
  const p = W.proposer('echange', 'Allumer l’échange', { action: 'activer' });
  for (const c of Object.values(IA)) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  W.menage(8 * JOUR); W.menage(30 * JOUR);
  const annoncer = (qui) => { const d = W.agir(W.de(qui), 'devisAnnonce', { vendeur: qui, grains: G(1) }); return W.agir(W.de(qui), 'publierAnnonce', { vendeur: qui, grains: G(1), frais: d.frais, sequence: d.sequence, montant: '1', monnaie: 'CHF', moyens: ['especes'] }).annonce.id; };
  const prendre = (qui, a) => W.agir(W.de(qui), 'prendreAnnonce', { annonce: a, acheteur: qui, moyen: 'especes' }).echange.id;
  const abandonner = (qui, a) => W.agir(W.de(qui), 'annulerEchange', { echange: prendre(qui, a) });
  abandonner(Eve, annoncer(Ada));
  refuse(() => prendre(Eve, annoncer(Ada)), 409, /abandonné un échange avec ce vendeur : vous pourrez lui en prendre un autre le /);
  // Kim et Lou, eux, ferment une annonce à deux : une seule chacun, puis ils attendent aussi.
  const autre = W.agir(W.perso, 'annonces').annonces.find((a) => a.vendeur === Ada && a.etat === 'ouverte').id;
  for (const c of [Kim, Lou]) abandonner(c, autre);
  assert.equal(W.agir(W.perso, 'annonces').annonces.some((a) => a.id === autre && a.etat === 'ouverte'), false, 'au deuxième abandon, l’annonce se ferme');
  const vue = annoncer(Ada), rep = W.agir(W.perso, 'annonces').annonces.find((a) => a.id === vue).reputation;
  assert.deepEqual([rep.abandonsSubis, rep.abandons], [3, 0]);
  // Eve achète toujours à Bea ; trente jours après, à Ada aussi.
  prendre(Eve, annoncer(Bea));
  W.menage(30 * JOUR);
  prendre(Eve, annoncer(Ada));
  seRejoue(W); W.r.fermer();
});

test('3 — exclu : ses parts d’amélioration reviennent aussitôt, et sa vente livrée ne passe pas à un associé', () => {
  const W = pays({ riches: ['Ada', 'Cid', 'Eve'] }), { Ada, Bea, Cid, Dan, Eve } = W.IA, exclure = (c) => W.agir(W.perso, 'exclure', { installation: W.de(c).publique, motif: 'fraude' });
  const am = W.agir(W.de(Ada), 'ouvrirAmelioration', { citoyen: Ada, titre: 'Mieux', executant: Dan, jalons: [{ titre: 'Un', grains: G(300), empreinteCode: 'b'.repeat(64) }], financeur: Ada, grains: G(200) }).amelioration;
  W.agir(W.de(Eve), 'financerAmelioration', { amelioration: am, de: Eve, grains: G(50) });
  const e = W.entreprise(Ada, 'Atelier', { Bea: 'associé' }), avant = W.solde(Ada);
  const k = W.livrer(W.commander(Cid, e.compte, 400, W.de(Ada)), W.de(Ada));
  exclure(Ada);
  assert.equal(W.solde(Ada) - avant, BigInt(G(200)));
  assert.equal(W.agir(W.perso, 'ameliorations').ameliorations.find((x) => x.id === am).finance, G(50), 'la part d’Eve reste');
  const reprendre = () => W.agir(W.de(Bea), 'inviterAssocie', { entreprise: e.id, citoyen: Bea, role: 'gérant' });
  refuse(reprendre, 409, /n’attendra plus aucune pièce/);
  W.menage(8 * JOUR);
  assert.equal(W.etat(k, Cid), 'validee');
  refuse(reprendre, 409, /90 jours pour emporter sa caisse/);
  const du = W.solde(Ada) + W.solde(e.compte);
  W.agir(W.de(Ada), 'solder', { vers: W.adresse(Dan) });
  assert.equal(W.solde(Ada) + W.solde(e.compte), 0n); assert.ok(W.solde(Dan) > du * 97n / 100n);
  assert.equal(reprendre().etat, 'membre');
  seRejoue(W); W.r.fermer();
});

test('4 — le compte commun plein : chacun de ceux de l’Accueil reçoit encore ses deux premières pièces, une fois pour toutes', () => {
  const W = pays({ riches: [], attendre: 32, plafonds: null }), { IA } = W;
  W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: IA.Ada });
  const n = Array.from({ length: 4 }, (_, k) => W.entrer(60 + k, `Nouveau${k}`, IA.Ada));
  for (const c of [IA.Bea, IA.Cid, IA.Dan, IA.Eve]) W.payer(W.C, c, 500);
  W.payer(W.C, n[0], 50);
  const plein = /Toutes ensemble, les identités sans permis d’entrée/;
  refuse(() => W.payer(W.C, n[0], 1), 403, plein);
  W.payer(IA.Bea, n[1], 1); W.payer(IA.Bea, n[1], 1);
  refuse(() => W.payer(IA.Bea, n[1], 0.01), 403, plein);
  refuse(() => W.payer(IA.Bea, n[2], 3), 403, plein);
  W.payer(IA.Bea, n[2], 2);
  // Dépensées, elles ne reviennent pas : les deux premières se comptent depuis l'arrivée.
  W.vendre(n[2], IA.Fil, 1.9);
  refuse(() => W.payer(IA.Bea, n[2], 1), 403, plein);
  assert.equal(W.solde(n[1]), 2_000_000n);
  seRejoue(W); W.r.fermer();
});

test('6 — entré dans l’entreprise après la commande, sorti avant la contestation : il ne juge pas cette vente ; la suivante, si', () => {
  const W = pays({ riches: ['Ada'] }), { IA } = W;
  W.elire('Médiation', 'Eve', 'Fil', 'Gus');
  const e = W.entreprise(IA.Jon, 'Atelier Jon'), k = W.commander(IA.Ada, e.compte, 100, W.de(IA.Jon));
  W.agir(W.de(IA.Jon), 'inviterAssocie', { entreprise: e.id, citoyen: IA.Gus, role: 'associé' });
  W.agir(W.de(IA.Gus), 'repondreAssocie', { entreprise: e.id, citoyen: IA.Gus, accepte: true });
  W.livrer(k, W.de(IA.Jon));
  W.agir(W.de(IA.Gus), 'quitterEntreprise', { entreprise: e.id, citoyen: IA.Gus });
  const m = W.agir(W.de(IA.Ada), 'contesterCommande', { commande: k, raison: 'Rien n’est fait.' }).mediation;
  assert.throws(() => W.avis(m, IA.Gus, 'payer'), (x) => x.statut === 403);
  W.avis(m, IA.Eve, 'rembourser');
  W.menage(HEURE);
  const { m: m2 } = W.litige(IA.Ada, e.compte, 50, W.de(IA.Jon));
  W.avis(m2, IA.Gus, 'payer');
  seRejoue(W); W.r.fermer();
});

// ——— CONTRE-MONNAIE-7 ———
test('porteur et exécutant exclus : la part d’un payeur honnête lui revient aussitôt ; un seul exclu ne change rien pour les autres', () => {
  const W = pays({ riches: ['Bea', 'Cid'] }), I = W.IA, exclure = (n) => W.agir(W.perso, 'exclure', { installation: W.de(I[n]).publique, motif: 'fraude' });
  const ouvrir = (executant, c) => W.agir(W.de(I.Cid), 'ouvrirAmelioration', { citoyen: I.Cid, titre: `Mieux ${c}`, executant, jalons: [{ titre: 'Un', grains: G(400), empreinteCode: c.repeat(64) }], financeur: I.Cid, grains: '1' }).amelioration;
  const a = ouvrir(I.Dan, 'b'), autre = ouvrir(I.Eve, 'c'), etat = (n) => W.agir(W.perso, 'ameliorations').ameliorations.find((x) => x.id === n).etat;
  for (const n of [a, autre]) W.agir(W.de(I.Bea), 'financerAmelioration', { amelioration: n, de: I.Bea, grains: G(100) });
  const avant = W.solde(I.Bea);
  exclure('Cid'); assert.deepEqual([etat(a), etat(autre), W.solde(I.Bea)], ['ouverte', 'ouverte', avant], 'l’exécutant peut encore finir son travail');
  exclure('Dan'); assert.deepEqual([etat(a), etat(autre)], ['abandonnee', 'ouverte']); assert.equal(BigInt(W.solde(I.Bea)) - BigInt(avant), BigInt(G(100)));
  seRejoue(W); W.r.fermer();
});
