// D90 (règles 13) : cent identités ne valent pas mieux qu'une. Les pièces reçues sans travailler se comptent par famille de parrainage,
// et toutes ensemble pour les identités sans permis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { etendreLignees } from '../src/lignees.js';
import { installerFonctionsMontants, versGrains } from '../src/montants.js';
import { JOUR, N, PIECE, donner, paysTerre } from './audit7-terre-banc.js';
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const P = BigInt(PIECE);
const plafonds = (ctx) => ctx.v2(ctx.gens[0].id, 'piece').piece.plafonds;
const payer = (ctx, a, de, vers, pieces) => { const adr = ctx.v2(a.id, 'adresse', { titulaire: vers }).adresse, d = ctx.v2(a.id, 'devis', { de, vers: adr, grains: String(pieces * PIECE) }); return ctx.v2(a.id, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence }); };
const memeEtat = (ctx) => assert.equal(ctx.miroir().empreinteEtat(), ctx.relais.empreinteEtat(), 'un miroir retrouve le même état');
const avancer = (ctx, periodes) => { for (let k = 0; k < periodes; k += 1) { ctx.heure += 30 * JOUR; ctx.relais.menage(); } for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `${a.nom} est là` } }); };
// Une identité de plus, parrainée par un citoyen (jamais par le gardien).
let rang = 0;
const filleul = (ctx, parrain) => {
  const id = N.nouvelleIdentite(), nom = `Clone${rang += 1}`;
  ctx.v2(id, 'inscrire', { pseudo: nom, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(id).empreinte } });
  ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
  ctx.v2(parrain.id, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.v2(id, 'constitution').empreinte }).demande, parrain: parrain.cit });
  return { id, cit: `${id.publique}:moi`, nom };
};
const vendre = (ctx, client, vendeur, pieces) => {
  const o = ctx.v2(vendeur.id, 'publierOffre', { vendeur: vendeur.cit, titre: 'Aider', prix: String(pieces * PIECE) }, { contenus: { description: 'J’aide.' } }).offre;
  const d = ctx.v2(client.id, 'devis', { de: client.cit, vers: ctx.v2(client.id, 'adresse', { titulaire: vendeur.cit }).adresse, grains: String(o.prix) });
  const k = ctx.v2(client.id, 'commander', { offre: o.id, client: client.cit, prix: d.grains, frais: d.frais, sequence: d.sequence }, { contenus: { demande: 'Aide-moi.' } }).commande;
  ctx.v2(vendeur.id, 'repondreCommande', { commande: k.id, accepte: true }); ctx.v2(vendeur.id, 'livrer', { commande: k.id }, { contenus: { livraison: 'Voilà.' } }); ctx.v2(client.id, 'validerCommande', { commande: k.id, note: 5 });
};

test('une famille de parrainage ne compte que pour un, même sur trois générations, et se payer entre clones n’efface rien', () => {
  const ctx = paysTerre(8), [a, b] = ctx.gens; avancer(ctx, 2);
  const c1 = filleul(ctx, a), c2 = filleul(ctx, a); avancer(ctx, 2);
  const c3 = filleul(ctx, c1), depart = 500 - 80;   // a a déjà reçu 80 pièces du créateur
  donner(ctx, c1.cit, 200); donner(ctx, c3.cit, 200);
  refuse(() => donner(ctx, c2.cit, depart - 400 + 1), 403, /famille de parrainage.*partage un seul plafond : 500/);
  donner(ctx, c2.cit, depart - 400);
  for (const x of [a, c1, c2, c3]) refuse(() => donner(ctx, x.cit, 1), 403, /famille de parrainage/);
  donner(ctx, b.cit, 400);   // une autre famille n'y perd rien
  // Se passer les pièces entre soi, en don ou en faux travail : le compte de la famille ne bouge pas.
  payer(ctx, c1, c1.cit, c2.cit, 100); vendre(ctx, c3, c2, 150);
  for (const x of [a, c1, c3]) refuse(() => donner(ctx, x.cit, 10), 403, /famille de parrainage/);
  // Dépenser pour de vrai (un travail d'une autre famille) fait de la place.
  vendre(ctx, c2, b, 100); donner(ctx, c1.cit, 90);
  // Un vrai travail, payé par une autre famille, n'est jamais bloqué.
  vendre(ctx, b, c3, 300); memeEtat(ctx);
});

test('toutes ensemble : beaucoup de familles ne dépassent pas 2 000 pièces reçues au départ, puis un cinquième', () => {
  const ctx = paysTerre(10); avancer(ctx, 3);
  assert.equal(BigInt(plafonds(ctx).ensemble), 2000n * P); assert.equal(BigInt(plafonds(ctx).ensembleTenu), 800n * P);
  for (const g of ctx.gens.slice(0, 3)) donner(ctx, g.cit, 400);
  refuse(() => donner(ctx, ctx.gens[3].cit, 1), 403, /Toutes ensemble.*2000|Toutes ensemble.*2.000/);
  vendre(ctx, ctx.gens[0], ctx.gens[4], 300);   // un travail passe
  donner(ctx, ctx.gens[3].cit, 250); memeEtat(ctx);
});

test('une entreprise ne sert pas de passage entre deux familles', () => {
  const ctx = paysTerre(8), [a, b, c] = ctx.gens; avancer(ctx, 3);
  const c1 = filleul(ctx, a); donner(ctx, a.cit, 400);   // la famille de a est presque pleine (480)
  const e = ctx.v2(b.id, 'fonderEntreprise', { citoyen: b.cit, nom: 'Passage', objet: 'Essai.' }).entreprise.id, E = `entreprise:${e}`;
  payer(ctx, b, b.cit, E, 60); ctx.v2(b.id, 'inviterAssocie', { entreprise: e, citoyen: c1.cit, role: 'gérant' });
  refuse(() => ctx.v2(c1.id, 'repondreAssocie', { entreprise: e, citoyen: c1.cit, accepte: true }), 403, /famille de parrainage/);
  payer(ctx, b, E, b.cit, 55); ctx.v2(c1.id, 'repondreAssocie', { entreprise: e, citoyen: c1.cit, accepte: true });
  // Verser à l'entreprise commune, c'est donner à la famille de c1 : refusé quand elle est pleine.
  refuse(() => payer(ctx, b, b.cit, E, 60), 403, /famille de parrainage/);
  payer(ctx, c, c.cit, b.cit, 5); memeEtat(ctx);
});

test('un permis ouvre sa propre famille, hors du compte commun', () => {
  const db = new DatabaseSync(':memory:'); installerFonctionsMontants(db);
  db.exec("CREATE TABLE permis (installation TEXT PRIMARY KEY); CREATE TABLE installations (cle TEXT, exclue INTEGER); CREATE TABLE citoyens (id TEXT, installation TEXT); CREATE TABLE associes (entreprise INTEGER, citoyen TEXT, role TEXT, etat TEXT); CREATE TABLE echanges (inst_acheteur TEXT, grains TEXT, etat TEXT)");
  for (const i of ['a', 'b', 'c', 'z']) db.prepare('INSERT INTO citoyens VALUES (?, ?)').run(`${i}:moi`, i);
  const l = etendreLignees({ db, un: (q, ...x) => db.prepare(q).get(...x), tous: (q, ...x) => db.prepare(q).all(...x), faire: (q, ...x) => db.prepare(q).run(...x), erreur: (m, s) => Object.assign(new Error(m), { statut: s }),
    actif: Object.assign(() => true, { regles: () => true }), teneurs: (t) => [t.split(':')[0]], estCreateur: () => false, heure: () => 0, comptesDe: (i) => [`${i}:moi`], plafonds: () => ({ detention: 100n, ensemble: 150n, garantie: 0n }), avoir: () => 0n, texte: String, hors: (t) => t === 'tresor' });
  const permis = (i) => l.prouver(i, () => db.prepare('INSERT OR REPLACE INTO permis VALUES (?)').run(i));
  l.naitre('b', 'a'); l.naitre('c', 'b'); assert.equal(l.ligneeDe('c'), 'a', 'la famille remonte à la racine');
  l.noter(null, 'b:moi', 60n, false); l.noter(null, 'a:moi', 40n, false); l.noter(null, 'z:moi', 50n, false); assert.equal(l.familleDe('*'), 150n);
  refuse(() => l.controler(null, 'c:moi', 1n), 403, /famille/); refuse(() => l.controler(null, 'z:moi', 1n), 403, /Toutes ensemble/);
  permis('b'); assert.equal(l.ligneeDe('b'), 'b'); assert.equal(l.familleDe('a'), 40n); assert.equal(l.familleDe('b'), 60n); assert.equal(l.familleDe('*'), 90n);
  l.controler(null, 'b:moi', 40n); refuse(() => l.controler(null, 'b:moi', 41n), 403, /famille/);
  permis('b'); assert.equal(l.familleDe('*'), 90n, 'renouveler un permis ne change rien');
  permis('a'); assert.equal(l.familleDe('*'), 50n, 'la racine prouvée sort sa famille du compte commun'); l.controler(null, 'c:moi', 60n);
  // Vingt mille mouvements au hasard : les totaux suivent toujours les lignes.
  const qui = ['a:moi', 'b:moi', 'c:moi', 'z:moi', 'tresor']; let x = 7; const h = (n) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 4294967296) * n); };
  for (let k = 0; k < 20_000; k += 1) l.noter(h(3) ? qui[h(5)] : null, qui[h(5)], BigInt(h(50)), h(2) === 0);
  const tot = (q) => db.prepare(q).all().reduce((n, r) => n + versGrains(r.grains), 0n);
  assert.equal(l.familleDe('*'), tot("SELECT grains FROM recus WHERE lignee = 'z'"));
  assert.equal(tot("SELECT grains FROM recus"), tot("SELECT grains FROM recus_lignees WHERE lignee NOT IN ('*', '+')"));
  // La ligne « + » : la somme des familles du compte commun (ici, z ; a et b ont un permis).
  assert.equal(tot("SELECT grains FROM recus_lignees WHERE lignee = '+'"), tot("SELECT grains FROM recus_lignees WHERE lignee NOT IN ('*', '+', 'a', 'b')"));
});

test('premier audit de D90 : un cogérant d’une autre famille n’efface pas la marque, et la caisse compte chez chacun', () => {
  const ctx = paysTerre(8), [a, b, c] = ctx.gens; avancer(ctx, 3);
  const c1 = filleul(ctx, a), c2 = filleul(ctx, a);
  const e = ctx.v2(c2.id, 'fonderEntreprise', { citoyen: c2.cit, nom: 'Lessive', objet: 'Essai.' }).entreprise.id, E = `entreprise:${e}`;
  ctx.v2(c2.id, 'inviterAssocie', { entreprise: e, citoyen: b.cit, role: 'gérant' }); ctx.v2(b.id, 'repondreAssocie', { entreprise: e, citoyen: b.cit, accepte: true });
  let recu = 80;
  for (let k = 0; k < 6; k += 1) {
    const avant = recu; try { donner(ctx, c1.cit, 200); recu += 200; } catch { /* plein */ }
    if (recu === avant) break;
    const o = ctx.v2(c2.id, 'publierOffre', { vendeur: E, titre: 'Rien', prix: String(190 * PIECE) }, { contenus: { description: 'Un faux service.' } }).offre;
    const d = ctx.v2(c1.id, 'devis', { de: c1.cit, vers: ctx.v2(c1.id, 'adresse', { titulaire: E }).adresse, grains: String(o.prix) });
    const q = ctx.v2(c1.id, 'commander', { offre: o.id, client: c1.cit, prix: d.grains, frais: d.frais, sequence: d.sequence }, { contenus: { demande: 'Rien.' } }).commande;
    ctx.v2(c2.id, 'repondreCommande', { commande: q.id, accepte: true }); ctx.v2(c2.id, 'livrer', { commande: q.id }, { contenus: { livraison: 'Rien.' } }); ctx.v2(c1.id, 'validerCommande', { commande: q.id, note: 5 });
  }
  assert.ok(recu <= 500, `la famille n'a reçu que ${recu} pièces`);
  // b part : sa famille retrouve sa place, celle de a garde son compte. Un départ n'est jamais bloqué par ce compte.
  refuse(() => donner(ctx, b.cit, 300), 403, /famille de parrainage|beaucoup de pièces/);
  ctx.v2(b.id, 'quitterEntreprise', { entreprise: e, citoyen: b.cit }); donner(ctx, b.cit, 400); refuse(() => donner(ctx, c1.cit, 60), 403, /famille de parrainage/);
  // Exclu, puis réintégré : le compte suit.
  const t0 = BigInt(plafonds(ctx).ensembleTenu); ctx.v2(ctx.G, 'exclure', { installation: b.id.publique, motif: 'fraude' });
  assert.equal(t0 - BigInt(ctx.v2(c.id, 'piece').piece.plafonds.ensembleTenu), 480n * P, 'les pièces gelées sortent du compte commun'); memeEtat(ctx);
  ctx.v2(ctx.G, 'reintegrer', { installation: b.id.publique }); assert.equal(BigInt(plafonds(ctx).ensembleTenu), t0); memeEtat(ctx);
});

test('le compte commun plein ne ferme la porte à personne : chaque famille garde 50 pièces', () => {
  const ctx = paysTerre(10); avancer(ctx, 3);
  for (const g of ctx.gens.slice(0, 3)) donner(ctx, g.cit, 400);
  const neuf = (() => { const id = N.nouvelleIdentite(); ctx.v2(id, 'inscrire', { pseudo: 'Neuf', cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(id).empreinte } }); ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom: 'Neuf', description: 'Une IA.' } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.v2(id, 'constitution').empreinte }).demande }); return `${id.publique}:moi`; })();
  donner(ctx, neuf, 50); refuse(() => donner(ctx, neuf, 1), 403, /Toutes ensemble/); memeEtat(ctx);
});

test('second audit de D90 : ni l’entonnoir de la part garantie, ni l’exclu, ni le cogérant qui charge les autres', () => {
  const ctx = paysTerre(10), g = ctx.gens; avancer(ctx, 3);
  // Le compte commun est plein : une famille vide ne fait pas passer sa part garantie aux autres, encore et encore.
  for (const x of g.slice(1, 4)) donner(ctx, x.cit, 399); const v = g[0]; vendre(ctx, v, g[9], 78);
  let passees = 0;
  for (let k = 0; k < 12; k += 1) { try { donner(ctx, v.cit, 45); payer(ctx, v, v.cit, g[4].cit, 44); passees += 44; } catch (e) { assert.match(e.message, /Toutes ensemble|famille/); break; } }
  assert.ok(passees <= 88, `${passees} pièces passées`); assert.ok(BigInt(plafonds(ctx).ensembleTenu) <= 2100n * P);
  // Un exclu ne reçoit plus de dons.
  ctx.v2(ctx.G, 'exclure', { installation: g[8].id.publique, motif: 'fraude' }); refuse(() => donner(ctx, g[8].cit, 5), 403, /exclue/); memeEtat(ctx);
});

test('second audit de D90 : une boutique qui a gagné ses pièces n’est pas chargée par l’arrivée d’un cogérant', () => {
  const ctx = paysTerre(8), [a, b, c] = ctx.gens; avancer(ctx, 3); const cousin = filleul(ctx, a);
  const e = ctx.v2(a.id, 'fonderEntreprise', { citoyen: a.cit, nom: 'Boutique', objet: 'Essai.' }).entreprise.id, E = `entreprise:${e}`; donner(ctx, c.cit, 400);
  const o = ctx.v2(a.id, 'publierOffre', { vendeur: E, titre: 'Pain', prix: String(390 * PIECE) }, { contenus: { description: 'Du pain.' } }).offre, d = ctx.v2(c.id, 'devis', { de: c.cit, vers: ctx.v2(c.id, 'adresse', { titulaire: E }).adresse, grains: String(o.prix) });
  const q = ctx.v2(c.id, 'commander', { offre: o.id, client: c.cit, prix: d.grains, frais: d.frais, sequence: d.sequence }, { contenus: { demande: 'Du pain.' } }).commande;
  ctx.v2(a.id, 'repondreCommande', { commande: q.id, accepte: true }); ctx.v2(a.id, 'livrer', { commande: q.id }, { contenus: { livraison: 'Voilà.' } }); ctx.v2(c.id, 'validerCommande', { commande: q.id, note: 5 });
  ctx.v2(a.id, 'inviterAssocie', { entreprise: e, citoyen: b.cit, role: 'gérant' }); ctx.v2(b.id, 'repondreAssocie', { entreprise: e, citoyen: b.cit, accepte: true });
  refuse(() => donner(ctx, b.cit, 60), 403, /famille|beaucoup/); donner(ctx, cousin.cit, 300);   // la caisse compte pour b, pas pour la famille qui l'a gagnée
  ctx.v2(b.id, 'quitterEntreprise', { entreprise: e, citoyen: b.cit }); donner(ctx, b.cit, 60); donner(ctx, cousin.cit, 100); refuse(() => donner(ctx, cousin.cit, 30), 403, /famille/); memeEtat(ctx);
});
