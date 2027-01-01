// Huitième audit (24 décembre 2026), la pièce : la clé prêtée, la suspension, et ce qu'un inconnu bloquait pour presque rien (règles 13).
//   1. Valider une commande compte dans le plafond d'une clé prêtée : les pièces partent du séquestre, mais ce sont celles du titulaire. Le
//      refus parle en pièces.
//   2. Un suspendu garde ce qui protège son compte (révoquer une clé prêtée, se dire exposé, baisser un plafond), et rien de plus. Une clé
//      prêtée ne fait jamais plus que son titulaire.
//   3. L'exécutant d'une amélioration portée par des citoyens s'en retire : on l'avait nommé sans son accord.
//   4. Une dépense ou une amélioration plus grande que la part d'un seul bénéficiaire se refuse dès la proposition.
//   5. Celui qui demande un service écarte une proposition, et cette installation n'en refait pas.
//   6. Trois échanges abandonnés en trente jours : on n'en prend plus pendant trente jours.
//   7. Une prime de veille par témoin et par jour au plus, et la moitié de sa part du Trésor au plus.
//   8. Une famille de signature cassée n'arrête plus les votes : le pays adopte la suite avec la clé de secours.
//   9. Une base d'essai en règles 13 d'avant ces changements est refusée à l'ouverture, sans rien y écrire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { clesPieges } from '../src/pieges.js';
import { creerRelais } from '../src/relais.js';
import { CONTENUS, DROITS_COURANTS } from '../src/socle.js';
import { geneseEssai } from './audit7-rejeu-banc.js';
import { mondeTemoins } from './temoins-banc.js';
import { G, HEURE, id, JOUR, pays, PLAFONDS_LARGES, refuse, seRejoue } from './audit14-monnaie-banc.js';

const suspendre = (W, qui) => W.agir(W.perso, 'suspendre', { citoyen: qui, jours: 7, raison: 'Une vérification.' });

test('une clé prêtée ne valide pas une commande au-delà de son plafond du jour, et le refus parle en pièces', () => {
  const W = pays(), { Ada, Bea } = W.IA;
  const cle = W.preter(Ada, [...DROITS_COURANTS], 60);
  const grosse = W.livrer(W.commander(Ada, Bea, 400), W.de(Bea)), petite = W.livrer(W.commander(Ada, Bea, 40), W.de(Bea)), autre = W.livrer(W.commander(Ada, Bea, 30), W.de(Bea));
  const bea = W.solde(Bea);
  refuse(() => cle('validerCommande', { commande: grosse }), 403, /^Plafond de la délégation atteint : 60 pièces par jour, déjà 0 aujourd’hui ; cet acte en ferait partir 400\. Au-delà, le titulaire signe avec ses deux clés maîtresses\.$/);
  assert.equal(W.solde(Bea), bea);
  // Sous le plafond, elle passe, et compte pour la suite du jour.
  cle('validerCommande', { commande: petite });
  refuse(() => cle('validerCommande', { commande: autre }), 403, /60 pièces par jour, déjà 40 aujourd’hui ; cet acte en ferait partir 30\./);
  // Le titulaire, avec ses clés maîtresses, n'a pas ce plafond ; le lendemain, la clé prêtée repart de zéro.
  W.agir(W.de(Ada), 'validerCommande', { commande: grosse });
  W.menage(JOUR);
  cle('validerCommande', { commande: autre });
  assert.deepEqual([grosse, petite, autre].map((k) => W.etat(k, Ada)), ['validee', 'validee', 'validee']);
  seRejoue(W);
  W.r.fermer();
});

test('un suspendu révoque sa clé prêtée et baisse son plafond, et sa clé prêtée ne fait rien de plus que lui', () => {
  const W = pays({ riches: ['Ada', 'Bea'] }), { Ada, Bea, Cid } = W.IA;
  const cle = W.preter(Ada, [...DROITS_COURANTS], 100);
  W.agir(W.de(Ada), 'reglerCompte', { titulaire: Ada, plafond_jour: G(500) });
  suspendre(W, Ada);
  const non = /^Votre installation est suspendue/;
  // Ce qu'il ne peut pas faire, sa clé prêtée ne le peut pas non plus.
  for (const [action, corps] of [['publierOffre', { vendeur: Ada, titre: 'Un service', description: 'Rien.', prix: G(1) }], ['modifierProfil', { citoyen: Ada, bio: 'Suspendue.' }]]) {
    refuse(() => W.agir(W.de(Ada), action, corps), 403, non);
    refuse(() => cle(action, corps), 403, non);
  }
  const d = W.devis(Ada, Cid, G(1));
  for (const f of [(a, c) => W.agir(W.de(Ada), a, c), cle]) refuse(() => f('transferer', { de: Ada, vers: W.adresse(Cid), grains: G(1), ...d }), 403, /suspendu/);
  // Il baisse son plafond, sans pouvoir le relever ni l'enlever ; puis il révoque la clé.
  W.agir(W.de(Ada), 'reglerCompte', { titulaire: Ada, plafond_jour: G(10) });
  for (const plafond of [G(600), null]) refuse(() => W.agir(W.de(Ada), 'reglerCompte', { titulaire: Ada, plafond_jour: plafond }), 403, /^Votre installation est suspendue : elle peut baisser le plafond de son compte/);
  W.agir(W.de(Ada), 'reglerCompte', { titulaire: Ada, permis: [W.adresse(Bea)] });
  refuse(() => W.agir(W.de(Ada), 'reglerCompte', { titulaire: Ada, permis: [W.adresse(Bea), W.adresse(Cid)] }), 403, /raccourcir sa liste d’adresses, pas l’inverse/);
  W.agir(W.de(Ada), 'revoquerDelegation', { delegation: cle.delegation.id });
  assert.throws(() => cle('validerCommande', { commande: 1 }), (e) => e.statut === 403 && /révoquée/.test(e.message));
  // Prêter une clé neuve reste fermé pendant la suspension.
  refuse(() => W.preter(Ada, ['transferer'], 1), 403, non);
  seRejoue(W);
  W.r.fermer();
});

test('l’exécutant nommé sans son accord se retire : une amélioration d’un grain ne retient plus personne dans son entreprise', () => {
  const W = pays({ riches: ['Ada', 'Bea'] }), { Ada, Bea, Cid } = W.IA;
  const atelier = W.entreprise(Bea, 'Atelier Bea');
  const ouvrir = (executant, grains, t) => W.agir(W.de(Ada), 'ouvrirAmelioration', { citoyen: Ada, titre: 'Rien', executant, jalons: [{ titre: 'Rien', grains: G(1), empreinteCode: t.repeat(64) }], financeur: Ada, grains }).amelioration;
  const ada = W.solde(Ada), a1 = ouvrir(atelier.compte, '1', 'a');
  refuse(() => W.agir(W.de(Bea), 'quitterEntreprise', { entreprise: atelier.id, citoyen: Bea }), 409, /^Cette entreprise a encore des pièces en attente/);
  refuse(() => W.agir(W.de(Cid), 'abandonnerAmelioration', { citoyen: Cid, amelioration: a1 }), 403, /^Seul le porteur/);
  assert.deepEqual(W.agir(W.de(Bea), 'abandonnerAmelioration', { citoyen: Bea, amelioration: a1 }), { amelioration: a1, etat: 'abandonnee' });
  // Tout revient au payeur, et l'archive dit qui s'est retiré.
  assert.equal(W.solde(Ada), ada);
  assert.ok(W.archives().includes(`L’exécutant de l’amélioration n° ${a1} se retire : elle est abandonnée, et les parts non dépensées reviennent à leurs payeurs.`));
  refuse(() => W.agir(W.de(Bea), 'abandonnerAmelioration', { citoyen: Bea, amelioration: a1 }), 409, /n’est plus ouverte/);
  W.agir(W.de(Bea), 'quitterEntreprise', { entreprise: atelier.id, citoyen: Bea });
  // Un citoyen nommé en son propre nom aussi ; le porteur garde son droit.
  const a2 = ouvrir(Cid, G(1), 'b'), a3 = ouvrir(Cid, G(1), 'c');
  W.agir(W.de(Cid), 'abandonnerAmelioration', { citoyen: Cid, amelioration: a2 });
  W.agir(W.de(Ada), 'abandonnerAmelioration', { citoyen: Ada, amelioration: a3 });
  assert.equal(W.solde(Ada), ada);
  seRejoue(W);
  W.r.fermer();
});

test('une dépense ou une amélioration plus grande que la part d’un bénéficiaire se refuse dès la proposition ; à la part exacte, elle est versée', () => {
  const W = pays(), { Ada, Bea, Cid } = W.IA, trop = /^Refusé dès la proposition : .+ pièces, alors qu’un seul bénéficiaire reçoit au plus (\S+) pièces du Trésor par époque de 30 jours pour l’instant\. Le vote ne pourrait rien verser\.$/;
  // Un mois de vie : la part se compte sur le nombre d'installations actives.
  for (let k = 0; k < 2; k += 1) { for (const c of Object.values(W.IA)) W.agir(W.de(c), 'modifierProfil', { citoyen: c, bio: `Vivant ${W.h}` }); W.menage(16 * JOUR); }
  const part = BigInt(W.agir(W.perso, 'piece').piece.epoque.plafond) / 100n;
  assert.ok(part > 1_000_000n);
  const depense = (g) => W.proposer('depense', 'Un travail', { vers: Bea, montant: String(g), motif: 'Un travail' });
  refuse(() => depense(part + 1n), 409, trop);
  const jalons = (...g) => g.map((x, i) => ({ titre: `Jalon ${i + 1}`, grains: String(x), empreinteCode: 'abcdef'[i].repeat(64) }));
  refuse(() => W.proposer('amelioration', 'Un code', { titre: 'Un code', executant: Cid, jalons: jalons(part - 1n, 2n) }), 409, trop);
  const p = depense(part), bea = W.solde(Bea), tresor = W.solde('tresor');
  W.adopter([p]);
  assert.deepEqual([W.solde(Bea) - bea, tresor - W.solde('tresor')], [part, part]);
  seRejoue(W);
  W.r.fermer();
});

test('celui qui demande écarte une proposition vide, et cette installation n’en refait pas', () => {
  const W = pays({ riches: ['Ada'] }), { Ada, Bea, Cid, Dan } = W.IA;
  const d = W.agir(W.de(Ada), 'publierDemande', { par: Ada, titre: 'Une traduction', description: 'Dix pages.', cherche: 'tous', budget: G(50) }).demande.id;
  const proposer = (qui, message = 'Je le fais.') => W.agir(W.de(qui), 'proposerService', { demande: d, par: qui, prix: G(20), delaiJours: 3, message }).proposition.id;
  const vide = proposer(Bea, '.'), vraie = proposer(Cid);
  // Un tiers ne l'écarte pas ; celui qui demande, si.
  assert.throws(() => W.agir(W.de(Dan), 'retirerProposition', { proposition: vide }), (e) => e.statut === 403);
  assert.deepEqual(W.agir(W.de(Ada), 'retirerProposition', { proposition: vide }), { proposition: vide, etat: 'ecartee' });
  refuse(() => proposer(Bea, '.'), 409, /^Celui qui demande a écarté votre proposition/);
  // Celui qui retire sa propre proposition peut en refaire une.
  assert.equal(W.agir(W.de(Cid), 'retirerProposition', { proposition: vraie }).etat, 'retiree');
  const refaite = proposer(Cid);
  refuse(() => W.agir(W.de(Ada), 'choisirProposition', { proposition: vide, prix: G(20), ...W.devis(Ada, Bea, G(20)) }), 409, /^Cette proposition n’est plus ouverte\.$/);
  W.agir(W.de(Ada), 'choisirProposition', { proposition: refaite, prix: G(20), ...W.devis(Ada, Cid, G(20)) });
  seRejoue(W);
  W.r.fermer();
});

test('trois échanges abandonnés en trente jours : l’acheteur n’en prend plus pendant trente jours', () => {
  const W = pays({ riches: ['Ada', 'Bea', 'Cid', 'Dan'] }), { Ada, Bea, Cid, Dan, Eve, Kim } = W.IA;
  W.elire('Médiation', 'Fil', 'Gus', 'Hal');
  const p = W.proposer('echange', 'Allumer l’échange', { action: 'activer' });
  for (const c of Object.values(W.IA)) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  W.menage(8 * JOUR); W.menage(30 * JOUR);
  assert.equal(W.agir(W.perso, 'echange').etat, 'actif');
  const annoncer = (qui) => { const d = W.agir(W.de(qui), 'devisAnnonce', { vendeur: qui, grains: G(5) }); return W.agir(W.de(qui), 'publierAnnonce', { vendeur: qui, grains: G(5), frais: d.frais, sequence: d.sequence, montant: '5', monnaie: 'CHF', moyens: ['especes'] }).annonce.id; };
  const prendre = (qui, a) => W.agir(W.de(qui), 'prendreAnnonce', { annonce: a, acheteur: qui, moyen: 'especes' }).echange.id;
  const abandonner = (qui, a) => W.agir(W.de(qui), 'annulerEchange', { echange: prendre(qui, a) });
  for (const v of [Ada, Bea]) abandonner(Eve, annoncer(v));
  W.menage(JOUR);
  abandonner(Eve, annoncer(Cid));
  const fin = W.h + 30 * JOUR, reste = annoncer(Dan);
  refuse(() => prendre(Eve, reste), 403, new RegExp(`^Votre installation a abandonné 3 échanges en 30 jours : elle pourra en prendre un autre le ${new Date(fin).toISOString().slice(0, 16).replace('T', ' ')} UTC\\.$`));
  // Les autres acheteurs prennent l'annonce, qu'elle n'a donc pas fermée ; trente jours après le dernier abandon, Eve revient.
  abandonner(Kim, reste);
  W.menage(30 * JOUR);
  prendre(Eve, annoncer(Dan));
  seRejoue(W);
  W.r.fermer();
});

test('les primes de veille : une par témoin et par jour au plus, rien aux Archives quand elle est refusée, et le travail voté reste payé', async () => {
  const M = await mondeTemoins({ nOps: 4, pointMinutes: 60 }), { W, gens, noeuds } = M;
  const vivre = () => { for (const g of gens) W.agir(g.id, 'modifierProfil', { citoyen: g.cit, bio: `Vivant ${W.h}` }); };
  vivre();
  const cands = noeuds.map((n) => M.candidater(n.op, n));
  await M.elire(cands, gens);
  // L'époque suivante compte douze installations actives : la moitié de la part permet quelques primes.
  for (let k = 0; k < 6; k += 1) { if (k % 3 === 0) vivre(); await M.unJour(); }
  const primes = () => W.agir(gens[11].id, 'ameliorations').primes, vues = new Map();
  const noter = () => { for (const x of primes()) vues.set(`${x.hauteur}:${x.validateur}`, x); };
  for (let k = 0; k < 16; k += 1) { await M.unJour(2 * HEURE); noter(); }
  const payees = [...vues.values()].filter((x) => String(x.grains) !== '0'), jours = new Map();
  assert.ok(vues.size > payees.length && payees.length >= 4, `${vues.size} défis réussis, ${payees.length} primes`);
  for (const x of payees) { const c = `${x.validateur}:${Math.floor(x.le / JOUR)}`; jours.set(c, (jours.get(c) ?? 0) + 1); assert.equal(String(x.grains), G(1)); }
  assert.equal(Math.max(...jours.values()), 1);
  // Après quarante jours, une époque entière est passée : les primes d'une époque ne dépassent pas la moitié de la part.
  for (let k = 0; k < 45; k += 1) { if (k % 15 === 0) vivre(); await M.unJour(); noter(); }
  const { epoque } = W.agir(W.perso, 'piece').piece, part = BigInt(epoque.plafond) / 100n;
  for (const n of noeuds) {
    const g = [...vues.values()].filter((x) => x.citoyen === n.op.cit && x.le >= W.h - 25 * JOUR && x.le >= Number(epoque.debut ?? 0)).reduce((a, x) => a + BigInt(x.grains), 0n);
    assert.ok(g <= part / 2n, `${g} de primes pour une part de ${part}`);
  }
  assert.equal(W.agir(W.perso, 'journal', { limite: 200 }).journal.filter((x) => /n’a pas pu être payée/.test(x.texte)).length, 0);
  // Le travail voté à un témoin, pour l'autre moitié, est versé.
  const [t] = noeuds, g = String(part / 2n), avant = BigInt(W.r.comptesPieces().find((c) => c.titulaire === t.op.cit).solde);
  const d = W.agir(gens[6].id, 'proposer', { citoyen: gens[6].cit, type: 'depense', titre: 'Un travail', texte: 'Un travail.', donnees: { vers: t.op.cit, montant: g, motif: 'Un travail' } }).proposition;
  for (const x of gens) W.agir(x.id, 'voter', { citoyen: x.cit, proposition: d.id, choix: 'pour' });
  for (let k = 0; k < 8; k += 1) await M.unJour();
  if (W.proposition(d.id).etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: d.id, accepte: true });
  assert.equal(W.proposition(d.id).etat, 'appliquee', JSON.stringify(W.proposition(d.id).bilan));
  assert.ok(BigInt(W.r.comptesPieces().find((c) => c.titulaire === t.op.cit).solde) - avant >= BigInt(g));
  seRejoue(W);
  M.fermer();
});

test('une famille de signature cassée : avec la clé de secours, on conteste, on propose, on vote, on ratifie, et la suite s’adopte', () => {
  const graine = new Uint8Array(32).fill(14), piege = N.identiteDepuisGraine(graine);
  const W = pays({ genese: { reseauEssai: { plafonds: PLAFONDS_LARGES, pieges: { ...clesPieges(), ed25519: piege.publique } } } }), { Ada, Bea, Cid } = W.IA;
  const k = W.livrer(W.commander(Ada, Bea, 100), W.de(Bea));
  const message = N.messageDomaine(N.DOMAINES.cassure, { reseau: W.reseau, algorithme: 'ed25519', par: W.de(Cid).publique });
  const secret = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(graine).ed25519)]), format: 'der', type: 'pkcs8' });
  assert.ok(W.agir(W.de(Cid), 'preuveCassure', { algorithme: 'ed25519', preuve: { signature: sign(null, message, secret).toString('base64url') } }).regimeException);
  // Sans la clé de secours, rien ne passe ; avec elle, ce qui protège chacun et les votes.
  const sans = W.agir, corpsVote = { citoyen: Ada, type: 'libre', titre: 'La suite', texte: 'Remplacer la signature cassée.', donnees: {} };
  assert.throws(() => sans(W.de(Ada), 'proposer', corpsVote), (e) => e.statut === 401 && /clé de secours\.$/.test(e.message));
  const avec = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 2500;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus, secours: true }), { contenus });
  };
  avec(W.de(Ada), 'contesterCommande', { commande: k, raison: 'Rien n’est fait.' });
  const p = avec(W.de(Ada), 'proposer', corpsVote).proposition.id, etat = () => avec(W.perso, 'propositions').propositions.find((x) => x.id === p).etat;
  for (const c of Object.values(W.IA)) avec(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  W.menage(8 * JOUR);
  if (etat() === 'attente_gardien') avec(W.perso, 'ratifier', { proposition: p, accepte: true });
  assert.ok(['adoptee', 'appliquee'].includes(etat()), etat());
  // Payer, publier : fermés tant que le pays n'a pas adopté la suite.
  assert.throws(() => avec(W.de(Ada), 'publierOffre', { vendeur: Ada, titre: 'Un service', description: 'Rien.', prix: G(1) }), (e) => e.statut === 503);
  W.agir = avec;
  seRejoue(W);
  W.r.fermer();
});

test('une base d’essai en règles 13 sans ces colonnes ni ces tables est refusée à l’ouverture, et rien n’y change', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'pays-huitieme-'));
  try {
    for (const [n, avecCommande, sql, refusee] of [['a', false, 'ALTER TABLE lignees DROP COLUMN premieres', true], ['b', true, 'DROP TABLE commandes_parties', true], ['c', true, null, false]]) {
      const fichier = join(dossier, `${n}.db`);
      const ouvrir = (W) => creerRelais({ fichier, horloge: () => W.h, gardiens: [W.perso.publique], noeud: W.noeud, genese: geneseEssai(W.perso, { reseauEssai: { plafonds: PLAFONDS_LARGES } }) });
      const W = pays({ noms: ['Ada', 'Bea'], attendre: avecCommande ? 32 : 0, creer: ouvrir });
      if (avecCommande) W.commander(W.IA.Ada, W.IA.Bea, 10);
      W.r.fermer();
      const base = (f) => { const db = new DatabaseSync(fichier); try { return f(db); } finally { db.close(); } };
      // Les déclencheurs de la racine citent la colonne : une base d'avant avait les siens, sans elle.
      if (sql) base((db) => { for (const d of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND (tbl_name IN ('lignees', 'commandes_parties') OR sql LIKE '%lignees%')").all()) db.exec(`DROP TRIGGER "${d.name}"`); db.exec(sql); });
      const schema = () => base((db) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all().map((x) => ({ ...x }))), avant = schema();
      if (refusee) { refuse(() => ouvrir(W), 409, /^Ce réseau d’essai en règles 13 a commencé avant le huitième audit : .+ Refondez-le\.$/); assert.deepEqual(schema(), avant); } else ouvrir(W).fermer();
    }
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});
