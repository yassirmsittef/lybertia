// Huitième audit, le temps qui passe : la clé d'un nœud, une commande jamais acceptée, un arrêt de la source.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { messageChangerCle } from '../src/reseau.js';
import { HEURE, JOUR, id, pays, refuse, seRejoue } from './audit14-monnaie-banc.js';
import { mondeTemoins } from './temoins-banc.js';

const ARRET = /Le Pays s’est arrêté (\d+) heures/;

test('la clé d’un nœud qui prouve ne meurt pas : un an après l’ouverture, les témoins certifient encore', async () => {
  const M = await mondeTemoins({ nOps: 6 }), { W, gens, noeuds, reseau } = M;
  const absent = noeuds.pop();   // il ne prouvera plus rien
  await M.elire([0, 1, 2, 3].map((i) => M.candidater(gens[i], noeuds[i])), gens);
  const ne = reseau().noeuds.find((n) => n.id === noeuds[0].id).le;
  const fin = (n) => Math.round((W.r.delegationDe(N.empreinteCle('ml-dsa-65', n.identite.publiquePq)).fin - ne) / JOUR);
  W.h = ne + 300 * JOUR; W.r.menage();
  assert.ok(fin(absent) <= 366, String(fin(absent)));
  // Changer la clé redonne un an, même à un nœud muet.
  const cinq = noeuds[4], neuve = id(150, 2), cle = { noeud: cinq.id, cle_ed: neuve.publique, cle_pq: neuve.publiquePq };
  W.agir(gens[4].id, 'changerCleNoeud', { ...cle, preuve: N.signerHybride(neuve, N.DOMAINES.noeud, messageChangerCle({ reseau: W.reseau, ...cle })) });
  cinq.identite = neuve;
  assert.ok(fin(cinq) >= 660, String(fin(cinq)));
  for (let j = 0; j < 2; j += 1) await M.unJour();
  for (const n of noeuds) assert.ok(fin(n) >= 660, `nœud ${n.id} : ${fin(n)} jours`);
  // Au-delà du 365e jour : les points se certifient toujours.
  W.h = ne + 370 * JOUR; W.r.menage();
  for (let j = 0; j < 3; j += 1) await M.unJour();
  const p = reseau().points.find((x) => x.etat === 'certifie');
  assert.ok(p && p.le > ne + 366 * JOUR, JSON.stringify(reseau().points.slice(0, 3)));
  M.fermer();
});

test('une commande que le vendeur n’accepte pas en quatorze jours est rendue au client', () => {
  const W = pays({ noms: ['Ada', 'Bea', 'Cid'] }), { Ada, Bea } = W.IA;
  const avant = W.solde(Ada), k = W.commander(Ada, Bea, 40), paye = W.solde(Ada);
  assert.ok(avant - paye >= 40_000_000n);
  W.menage(13 * JOUR);
  assert.equal(W.etat(k, Ada), 'commandee');
  W.menage(2 * JOUR);
  assert.equal(W.etat(k, Ada), 'remboursee');
  assert.equal(W.solde(Ada) - paye, 40_000_000n);
  refuse(() => W.agir(W.de(Bea), 'repondreCommande', { commande: k, accepte: true }), 409, /remboursee/);
  assert.ok(W.archives().some((x) => x.includes(`La commande ${k} n’a pas été acceptée dans les 14 jours`)));
  seRejoue(W); W.r.fermer();
});

test('un arrêt de la source ne court contre personne : livraison, vote, échéance ; et chaque miroir retrouve le même arrêt', () => {
  const W = pays({ noms: ['Ada', 'Bea', 'Cid', 'Dan', 'Eve'], riches: ['Ada', 'Bea'] }), { Ada, Bea, Cid, Dan, Eve } = W.IA;
  const livree = W.livrer(W.commander(Ada, Dan, 50), W.de(Dan));
  const acceptee = W.commander(Bea, Eve, 60); W.agir(W.de(Eve), 'repondreCommande', { commande: acceptee, accepte: true });
  const vote = W.proposer('libre', 'Un vote utile', {}, Ada), avant = W.proposition(vote).cloture;
  assert.equal(W.r.arretADire(), false);
  W.h += 31 * JOUR;
  assert.equal(W.r.arretADire(), true);
  W.r.menage({ direct: true });
  assert.equal(W.r.arretADire(), false);
  const dit = W.archives().map((x) => ARRET.exec(x)?.[1]).filter(Boolean);
  assert.deepEqual(dit, [String(31 * 24)]);
  // Rien n'est tombé pendant l'arrêt : on conteste, on livre, on vote.
  assert.equal(W.etat(livree, Ada), 'livree');
  W.agir(W.de(Ada), 'contesterCommande', { commande: livree, raison: 'Rien reçu de bon.' });
  W.agir(W.de(Eve), 'livrer', { commande: acceptee, livraison: 'Voilà.' });
  assert.ok(Math.abs(W.proposition(vote).cloture - avant - 31 * JOUR) < HEURE);
  for (const c of [Bea, Cid]) W.agir(W.de(c), 'voter', { citoyen: c, proposition: vote, choix: 'pour' });
  // Le temps compte de nouveau : la livraison sans réponse est payée après ses sept jours.
  W.menage(6 * JOUR);
  assert.equal(W.etat(acceptee, Bea), 'livree');
  W.menage(2 * JOUR);
  assert.equal(W.etat(acceptee, Bea), 'validee');
  seRejoue(W);
  // Un miroir n'accepte pas un arrêt que son journal ne montre pas, ni un ménage qui dit autre chose.
  const actes = W.r.lireJournal({ apres: 0, limite: 100_000 }).actes ?? W.r.lireJournal({ apres: 0, limite: 100_000 });
  assert.equal(actes.filter((a) => a.genre === 'menage' && a.contenu?.arret === true).length, 1);
  W.r.fermer();
});

test('un pays en marche ne dit aucun arrêt : un ménage par heure, puis une nuit d’arrêt', () => {
  const W = pays({ noms: ['Ada', 'Bea'], attendre: 0 });
  for (let i = 0; i < 5; i += 1) { W.h += HEURE; W.r.menage({ direct: true }); }
  assert.equal(W.archives().filter((x) => ARRET.test(x)).length, 0);
  W.h += 9 * HEURE; W.r.menage({ direct: true });
  assert.deepEqual(W.archives().map((x) => ARRET.exec(x)?.[1]).filter(Boolean), ['9']);
  seRejoue(W); W.r.fermer();
});

// ——— TEMPS-4, TEMPS-6, TEMPS-8 ———
test('un citoyen a au plus trois chantiers devant la garde ; la page publique les montre raccourcis, et n’en porte que deux cents', () => {
  const W = pays({ noms: ['Ada', 'Bea'] }), { Ada, Bea } = W.IA;
  const poser = (qui, n) => W.agir(W.de(qui), 'proposerChantier', { citoyen: qui, titre: `Pont ${n}`, description: 'Un pont. '.repeat(200), etapes: ['Bâtir'] });
  const l = [1, 2, 3].map((n) => poser(Ada, n).chantier);
  refuse(() => poser(Ada, 4), 409, /attendent déjà la garde/);
  poser(Bea, 5);
  W.agir(W.perso, 'deciderChantier', { chantier: l[0], accepte: false });
  poser(Ada, 6);
  refuse(() => poser(Ada, 7), 409, /attendent déjà la garde/);
  const page = W.r.pays.publique().chantiers;
  assert.deepEqual(page.map((c) => c.titre), ['Pont 6', 'Pont 5', 'Pont 3', 'Pont 2', 'Pont 1']);
  assert.ok(page.every((c) => c.description.length === 601 && c.description.endsWith('…')));
  assert.equal(W.agir(W.de(Ada), 'chantiers', {}).chantiers[0].description.length, 'Un pont. '.repeat(200).length);
  W.menage(91 * JOUR);
  poser(Ada, 8);   // sans réponse de la garde en trois mois, on peut reproposer
  seRejoue(W); W.r.fermer();
});
test('au-delà de l’an 9999, les mois se lisent et se rangent ; la fin d’une suspension se dit à l’heure de Zurich', async () => {
  const { jourUtc } = await import('../src/socle.js'), { resumer } = await import('../src/valeur.js'), { readFileSync } = await import('node:fs');
  assert.equal(jourUtc(Date.UTC(10_000, 0, 2)), '10000-01-02');
  const x = (mois) => ({ mois, vendeur: 'a', acheteur: 'b', prix: 1n, volume: 1n });
  assert.deepEqual(resumer([x('10000-01'), x('9999-12')]).map((m) => m.mois), ['9999-12', '10000-01']);
  const r = readFileSync(new URL('../src/relais.js', import.meta.url), 'utf8');
  assert.equal([...r.matchAll(/suspendue jusqu’au \$\{new Date\(susp\.jusqua\)\.toLocaleString\('fr-CH', \{[^}]*timeZone: 'Europe\/Zurich' \}\)/g)].length, 2);
});
