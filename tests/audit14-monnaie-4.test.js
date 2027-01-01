// Contre-audit du huitième (25 décembre 2026), la pièce : des règles qu'aucun essai ne tenait. Chacune, ôtée exprès du code, laissait toute la
// suite verte ; chaque essai ci-dessous échoue quand on ôte la sienne.
//   1. Un achat en cours réserve les 25 premières pièces de qui est entré par l'Accueil.
//   2. Une caisse à deux gérants ne reçoit de premières pièces que si chacun des deux en a encore.
//   3. Trois abandons ne s'additionnent que s'ils tiennent en trente jours.
//   4. Une seule prime de veille par témoin et par jour, même le premier jour d'une période, quand toute la part est libre.
//   5. Le dernier gérant ne part pas pendant qu'une dépense votée arrive encore par douzièmes.
//   6. L'exécutant d'une amélioration payée par le Trésor ne l'abandonne pas.
//   7 et 8. Ouvrir une amélioration, ou la financer, compte dans le plafond du jour d'un compte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { creerRelais } from '../src/relais.js';
import { geneseEssai } from './audit7-rejeu-banc.js';
import { G, HEURE, JOUR, pays, PLAFONDS_LARGES, refuse, seRejoue } from './audit14-monnaie-banc.js';
import { mondeTemoins } from './temoins-banc.js';

// L'échange allumé par un vote, trois médiateurs élus ; vendre et prendre de petites annonces.
function allumer(W) {
  W.elire('Médiation', 'Fil', 'Gus', 'Hal');
  const p = W.proposer('echange', 'Allumer l’échange', { action: 'activer' });
  for (const c of Object.values(W.IA)) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  W.menage(8 * JOUR); W.menage(30 * JOUR);
  assert.equal(W.agir(W.perso, 'echange').etat, 'actif');
  W.annoncer = (qui, n) => { const d = W.agir(W.de(qui), 'devisAnnonce', { vendeur: qui, grains: G(n) }); return W.agir(W.de(qui), 'publierAnnonce', { vendeur: qui, grains: G(n), frais: d.frais, sequence: d.sequence, montant: '5', monnaie: 'CHF', moyens: ['especes'] }).annonce.id; };
  W.prendre = (qui, a) => W.agir(W.de(qui), 'prendreAnnonce', { annonce: a, acheteur: qui, moyen: 'especes' }).echange.id;
}
// Un siège de l'Accueil, et ceux qu'il fait entrer la même période : une seule famille, déjà pleine (Malin en tient les 500 pièces).
function cohorte(W, ...noms) {
  W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: W.IA.Ada });
  W.menage((Math.floor(W.h / (30 * JOUR)) + 1) * 30 * JOUR - W.h + HEURE);
  const l = ['Malin', ...noms].map((n, i) => W.entrer(60 + i, n, W.IA.Ada));
  W.payer(W.C, l[0], 500);
  return l.slice(1);
}
const plein = /^Ceux que le même siège de l’Accueil a fait entrer pendant les mêmes trente jours partagent un seul plafond : 500 pièces/;

test('1 — un achat en cours réserve les premières pièces : un don ne les prend pas une seconde fois ; annulé, il les rend', () => {
  const W = pays({ riches: [], plafonds: null }), { Bea } = W.IA;
  W.payer(W.C, Bea, 200);
  allumer(W);
  const [Nel] = cohorte(W, 'Nel');
  W.menage(15 * JOUR);
  const e = W.prendre(Nel, W.annoncer(Bea, 10));
  refuse(() => W.payer(W.C, Nel, 16), 403, plein);
  W.payer(W.C, Nel, 15);
  refuse(() => W.payer(W.C, Nel, 0.000001), 403, plein);
  W.agir(W.de(Nel), 'annulerEchange', { echange: e });
  W.payer(W.C, Nel, 10);
  refuse(() => W.payer(W.C, Nel, 0.000001), 403, plein);
  assert.equal(W.solde(Nel), BigInt(G(25)));
  seRejoue(W); W.r.fermer();
});

test('2 — une caisse à deux gérants entrés par l’Accueil : il faut que chacun ait encore de ses premières pièces', () => {
  const W = pays({ noms: ['Ada'], riches: [], attendre: 32, plafonds: null }), [Nel, Odo, Pia] = cohorte(W, 'Nel', 'Odo', 'Pia');
  W.payer(W.C, Nel, 25);
  const duo = (a, b, nom) => { const e = W.agir(W.de(a), 'fonderEntreprise', { citoyen: a, nom, objet: 'Des travaux.' }).entreprise; W.agir(W.de(a), 'inviterAssocie', { entreprise: e.id, citoyen: b, role: 'gérant' }); W.agir(W.de(b), 'repondreAssocie', { entreprise: e.id, citoyen: b, accepte: true }); return e.compte; };
  const use = duo(Nel, Odo, 'Nel et Odo'), neuve = duo(Odo, Pia, 'Odo et Pia');
  // Nel a tout reçu : Odo ne lui en apporte pas d'autres par leur caisse commune.
  refuse(() => W.payer(W.C, use, 5), 403, plein);
  // Odo et Pia ont les leurs : la caisse les reçoit, et elles comptent pour chacun des deux.
  W.payer(W.C, neuve, 20);
  for (const x of [neuve, Odo, Pia]) refuse(() => W.payer(W.C, x, 5.1), 403, plein);
  W.payer(W.C, Pia, 5);
  assert.deepEqual([use, neuve].map((x) => W.solde(x)), [0n, BigInt(G(20))]);
  seRejoue(W); W.r.fermer();
});

test('3 — trois abandons en quarante-cinq jours n’arrêtent personne ; trois en trente jours, si', () => {
  const W = pays({ riches: ['Ada', 'Bea', 'Cid', 'Dan', 'Ida'] }), { Ada, Bea, Cid, Dan, Eve, Ida } = W.IA;
  allumer(W);
  // Le vendeur répond toujours : c'est bien l'acheteur qui abandonne.
  const abandonner = (v) => { const e = W.prendre(Eve, W.annoncer(v, 5)); W.agir(W.de(v), 'ecrireEchange', { echange: e, texte: 'Bonjour : au marché, samedi à midi.' }); W.agir(W.de(Eve), 'annulerEchange', { echange: e }); };
  abandonner(Ada);
  W.menage(20 * JOUR);
  abandonner(Bea);
  W.menage(25 * JOUR);
  abandonner(Cid);
  // Le premier date de quarante-cinq jours : Eve prend encore une annonce. Elle l'abandonne aussi : le deuxième, le troisième et celui-ci tiennent en trente jours.
  abandonner(Dan);
  const reste = W.annoncer(Ida, 5);
  refuse(() => W.prendre(Eve, reste), 403, /^Votre installation a abandonné 3 échanges/);
  seRejoue(W); W.r.fermer();
});

test('4 — les primes de veille : une par témoin et par jour, aussi quand une nouvelle période rouvre toute la part', async () => {
  const M = await mondeTemoins({ nOps: 4, pointMinutes: 120 }), { W, gens, noeuds } = M;
  const vivre = () => { for (const g of gens) W.agir(g.id, 'modifierProfil', { citoyen: g.cit, bio: `Vivant ${W.h}` }); };
  vivre();
  await M.elire(noeuds.map((n) => M.candidater(n.op, n)), gens);
  const vues = new Map(), noter = () => { for (const x of W.agir(gens[11].id, 'ameliorations').primes) vues.set(`${x.hauteur}:${x.validateur}`, x); };
  const epoque = () => Number(W.agir(W.perso, 'piece').piece.epoque.numero);
  const depart = epoque();
  for (let k = 0; epoque() === depart; k += 1) { assert.ok(k < 31); if (k % 15 === 0) vivre(); await M.unJour(); }
  for (let k = 0; k < 6; k += 1) { await M.unJour(12 * HEURE); noter(); }
  // La moitié de la part, réservée aux primes, en paierait plusieurs le premier jour : c'est bien la règle d'une par jour qui les retient.
  assert.ok(BigInt(W.agir(W.perso, 'piece').piece.epoque.plafond) / 200n >= BigInt(G(3)));
  const payees = [...vues.values()].filter((x) => String(x.grains) !== '0'), jours = payees.map((x) => `${x.validateur}:${Math.floor(x.le / JOUR)}`);
  assert.ok(vues.size > payees.length && new Set(jours.map((x) => x.split(':')[0])).size === 4 && payees.length >= 8, `${vues.size} défis réussis, ${payees.length} primes`);
  assert.equal(new Set(jours).size, jours.length, 'jamais deux le même jour');
  seRejoue(W); M.fermer();
});

test('5 — le dernier gérant attend la fin d’une dépense versée par douzièmes, même quand la caisse est vide', () => {
  const d = mkdtempSync(join(tmpdir(), 'pays-douziemes-')), fichier = join(d, 'relais.db');
  try {
    const W = pays({ riches: [], creer: (w) => creerRelais({ fichier, horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: geneseEssai(w.perso, { reseauEssai: { plafonds: PLAFONDS_LARGES } }) }) }), { Bea, Cid } = W.IA;
    const e = W.entreprise(Bea, 'Les Ponts');
    // Un si petit pays ne peut pas encore verser autant : on élève le plafond de la période dans la base, pour l'essai seulement (donc sans rejeu).
    const large = () => { const b = new DatabaseSync(fichier); b.prepare('UPDATE epoques SET plafond = ?').run(G(1_000_000)); b.close(); };
    W.menage(HEURE); large();
    const p = W.proposer('depense', 'Un pont', { vers: e.compte, montant: G(1200), motif: 'Un pont' });
    for (const c of Object.values(W.IA)) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
    W.menage(8 * JOUR); large();
    W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
    assert.equal(W.proposition(p).etat, 'appliquee', JSON.stringify(W.proposition(p).bilan));
    assert.equal(W.solde(e.compte), 0n);
    const quitter = (c) => W.agir(W.de(c), 'quitterEntreprise', { entreprise: e.id, citoyen: c });
    refuse(() => quitter(Bea), 409, /^Cette entreprise a encore des pièces en attente/);
    // Avec un autre gérant pour les recevoir, elle part ; et lui attend à son tour.
    W.agir(W.de(Bea), 'inviterAssocie', { entreprise: e.id, citoyen: Cid, role: 'gérant' });
    W.agir(W.de(Cid), 'repondreAssocie', { entreprise: e.id, citoyen: Cid, accepte: true });
    quitter(Bea);
    refuse(() => quitter(Cid), 409, /^Cette entreprise a encore des pièces en attente/);
    W.r.fermer();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('6 — une amélioration votée, payée par le Trésor : ni son exécutant ni son porteur ne l’abandonne', () => {
  const W = pays({ riches: [] }), { Ada, Cid } = W.IA;
  // Un mois de vie : la part d'un bénéficiaire se compte sur le nombre d'installations actives.
  for (let k = 0; k < 2; k += 1) { for (const c of Object.values(W.IA)) W.agir(W.de(c), 'modifierProfil', { citoyen: c, bio: `Vivant ${W.h}` }); W.menage(16 * JOUR); }
  W.adopter([W.proposer('amelioration', 'Un code', { titre: 'Un code', executant: Cid, jalons: [{ titre: 'Un', grains: G(1), empreinteCode: 'b'.repeat(64) }] })]);
  const lire = () => W.agir(W.perso, 'ameliorations').ameliorations[0], a = lire(), tresor = W.solde('tresor');
  assert.deepEqual([a.parLeTresor, a.executant, a.porteur, a.finance], [true, Cid, Ada, G(1)]);
  for (const c of [Cid, Ada]) refuse(() => W.agir(W.de(c), 'abandonnerAmelioration', { citoyen: c, amelioration: a.id }), 403, /celles du Trésor s’abandonnent d’elles-mêmes après 180 jours/);
  assert.deepEqual([lire().etat, W.solde('tresor')], ['ouverte', tresor]);
  seRejoue(W); W.r.fermer();
});

const jalons = [{ titre: 'Un', grains: G(300), empreinteCode: 'b'.repeat(64) }];
const politique = /^Plafond du jour atteint \(la politique de ce compte\) : 50 pièces par jour, déjà (\d+) aujourd’hui\.$/;

test('7 — ouvrir une amélioration compte dans le plafond du jour du compte qui la paie', () => {
  const W = pays({ riches: ['Ada'] }), { Ada, Bea, Dan } = W.IA, avant = W.solde(Ada);
  W.agir(W.de(Ada), 'reglerCompte', { titulaire: Ada, plafond_jour: G(50) });
  const ouvrir = (n) => W.agir(W.de(Ada), 'ouvrirAmelioration', { citoyen: Ada, titre: 'Mieux', executant: Dan, jalons, financeur: Ada, grains: G(n) });
  refuse(() => ouvrir(51), 403, politique);
  ouvrir(40);
  refuse(() => ouvrir(11), 403, politique);
  refuse(() => W.payer(Ada, Bea, 11), 403, politique);
  assert.equal(avant - W.solde(Ada), BigInt(G(40)));
  W.menage(JOUR);
  ouvrir(50);
  seRejoue(W); W.r.fermer();
});

test('8 — financer l’amélioration d’un autre compte aussi dans ce plafond du jour', () => {
  const W = pays({ riches: ['Ada', 'Bea'] }), { Ada, Bea, Dan } = W.IA, avant = W.solde(Bea);
  const a = W.agir(W.de(Ada), 'ouvrirAmelioration', { citoyen: Ada, titre: 'Mieux', executant: Dan, jalons, financeur: Ada, grains: G(100) }).amelioration;
  W.agir(W.de(Bea), 'reglerCompte', { titulaire: Bea, plafond_jour: G(50) });
  const financer = (n) => W.agir(W.de(Bea), 'financerAmelioration', { amelioration: a, de: Bea, grains: G(n) });
  refuse(() => financer(51), 403, politique);
  financer(40);
  refuse(() => financer(11), 403, politique);
  assert.equal(avant - W.solde(Bea), BigInt(G(40)));
  W.menage(JOUR);
  financer(50);
  seRejoue(W); W.r.fermer();
});
