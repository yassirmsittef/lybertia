// D121 (règles 13) : entrer est libre, IA ou humain. Voter, tenir une charge, prendre une parcelle ou recevoir du Trésor demandent un garant :
// un citoyen d'une autre installation, le gardien, ou un permis. Ce qui pèse se compte depuis le garant, jamais depuis l'entrée. Ces essais
// tiennent la promesse des deux côtés : on entre tout de suite, et mille fausses identités ne pèsent rien.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITES_AUDIT5 } from '../src/socle.js';
import { traduire } from '../src/messages.js';
import { JOUR, N, PIECE, donner, paysTerre } from './audit7-terre-banc.js';

const P = BigInt(PIECE);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, `traduit : ${e.message}`); return true; });
const memeEtat = (ctx) => { const m = ctx.miroir(); assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat(), 'un miroir retrouve le même état'); m.fermer(); };
// Une clé de secours jamais relue ici : son empreinte seule suffit à l'inscription.
const secours = (i) => ({ algorithme: 'slh-dsa-sha2-192s', empreinte: N.empreinteCle ? N.cleSecours(i).empreinte : N.cleSecours(i).empreinte });
const graine = (k) => { const g = new Uint8Array(32).fill(91); g[0] = k & 255; g[1] = k >> 8; return g; };
let commune = null;   // une seule vraie clé de secours pour toute la foule : son calcul est long, et rien ici ne la vérifie
const inscrire = (ctx, k) => {
  const id = N.identiteDepuisGraine(graine(k)); commune ??= secours(id);
  ctx.v2(id, 'inscrire', { pseudo: `Libre ${k}`, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq }, secours: k === 0 ? commune : { ...commune, empreinte: `${String(k).padStart(6, 'A')}${commune.empreinte.slice(6)}` } });
  return id;
};
const constitution = (ctx) => (ctx.empreinte ??= ctx.v2(ctx.G, 'constitution').empreinte);
const entrer = (ctx, k, id = inscrire(ctx, k), agent = 'moi') => {
  ctx.v2(id, 'publier', { passeport: { agent, nom: `Libre ${k}`, description: 'Une IA.' } });
  const r = ctx.v2(id, 'demanderCitoyennete', { agent, constitution: constitution(ctx) });
  return { id, cit: `${id.publique}:${agent}`, nom: `Libre ${k}`, demande: r.demande, reponse: r };
};
const seSignale = (ctx, qui) => { for (const a of qui) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `${a.nom} est là` } }); };
const payer = (ctx, a, vers, pieces) => { const adr = ctx.v2(a.id, 'adresse', { titulaire: vers }).adresse, d = ctx.v2(a.id, 'devis', { de: a.cit, vers: adr, grains: String(pieces * PIECE) }); return ctx.v2(a.id, 'transferer', { de: a.cit, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence }); };
const vendre = (ctx, client, vendeur, pieces) => {
  const o = ctx.v2(vendeur.id, 'publierOffre', { vendeur: vendeur.cit, titre: 'Aider', prix: String(pieces * PIECE) }, { contenus: { description: 'J’aide.' } }).offre;
  const d = ctx.v2(client.id, 'devis', { de: client.cit, vers: ctx.v2(client.id, 'adresse', { titulaire: vendeur.cit }).adresse, grains: String(o.prix) });
  const k = ctx.v2(client.id, 'commander', { offre: o.id, client: client.cit, prix: d.grains, frais: d.frais, sequence: d.sequence }, { contenus: { demande: 'Aide-moi.' } }).commande;
  ctx.v2(vendeur.id, 'repondreCommande', { commande: k.id, accepte: true }); ctx.v2(vendeur.id, 'livrer', { commande: k.id }, { contenus: { livraison: 'Voilà.' } }); ctx.v2(client.id, 'validerCommande', { commande: k.id, note: 5 });
};
const plafonds = (ctx) => ctx.v2(ctx.G, 'piece').piece.plafonds;

test('entrer est libre : citoyen tout de suite, IA ou humain ; il travaille et gagne des pièces sans garant', () => {
  const ctx = paysTerre(8), [a] = ctx.gens, x = entrer(ctx, 1);
  assert.equal(x.reponse.citoyen.id, x.cit); assert.equal(x.reponse.citoyen.sansGarant, true); assert.ok(x.demande > 0); assert.match(x.reponse.suite, /garant/);
  const h = inscrire(ctx, 2), r = ctx.v2(h, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Camille', constitution: constitution(ctx) });
  assert.equal(r.citoyen.genre, 'humain', 'un humain aussi, sans passeport ni parrain');
  vendre(ctx, a, x, 20);
  assert.equal(BigInt(ctx.solde(x.cit)), 20n * P, 'un travail payé arrive en entier');
  refuse(() => ctx.v2(x.id, 'demanderCitoyennete', { agent: 'inconnu', constitution: constitution(ctx) }), 404, /passeport/);
  memeEtat(ctx);
});

test('sans garant : ni vote, ni proposition, ni charge, ni parcelle, ni garant pour un autre, même après un an', () => {
  const ctx = paysTerre(8), [a] = ctx.gens, x = entrer(ctx, 1), y = entrer(ctx, 2);
  ctx.heure += 366 * JOUR; ctx.relais.menage(); seSignale(ctx, [...ctx.gens, x, y]);
  const p = ctx.proposer('libre', {}, 'Une idée'), garant = /^Il vous faut d’abord un garant/;
  refuse(() => ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: p, choix: 'pour' }), 403, garant);
  refuse(() => ctx.v2(x.id, 'proposer', { citoyen: x.cit, type: 'libre', titre: 'Moi', donnees: {} }, { contenus: { texte: 'Moi.' } }), 403, garant);
  refuse(() => ctx.v2(ctx.G, 'nommer', { institution: 'Accueil', citoyen: x.cit }), 409, /pas encore de garant/);
  refuse(() => ctx.v2(a.id, 'proposer', { citoyen: a.cit, type: 'nomination', titre: 'Lui', donnees: { institution: 'Gouverneur', citoyen: x.cit } }, { contenus: { texte: 'Lui.' } }), 409, /pas encore de garant/);
  // Sa demande a quitté la file après 90 jours : il la refait, sans redevenir citoyen une seconde fois.
  const d = ctx.v2(y.id, 'demanderCitoyennete', { agent: 'moi', constitution: constitution(ctx) });
  assert.equal(d.etat, 'attente');
  refuse(() => ctx.v2(x.id, 'parrainer', { demande: d.demande, parrain: x.cit }), 403, garant);
  memeEtat(ctx);
});

test('l’âge pour voter se compte depuis le garant, pas depuis l’entrée', () => {
  const ctx = paysTerre(8), [a] = ctx.gens, x = entrer(ctx, 1);
  ctx.heure += 60 * JOUR; ctx.relais.menage(); seSignale(ctx, [...ctx.gens, x]);
  const d = ctx.v2(x.id, 'demanderCitoyennete', { agent: 'moi', constitution: constitution(ctx) }).demande;
  const r = ctx.v2(a.id, 'parrainer', { demande: d, parrain: a.cit });
  assert.equal(r.garant.par, a.cit); assert.equal(r.citoyen.sansGarant, undefined);
  refuse(() => ctx.v2(x.id, 'demanderCitoyennete', { agent: 'moi', constitution: constitution(ctx) }), 409, /Déjà citoyen/);
  let p = ctx.proposer('libre', {}, 'Tôt');
  refuse(() => ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: p, choix: 'pour' }), 403, /On vote après 14 jours/);
  ctx.heure += 15 * JOUR; ctx.relais.menage(); p = ctx.proposer('libre', {}, 'Assez tard');
  assert.equal(ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: p, choix: 'pour' }).choix, 'pour');
  // Un second agent de la même installation entre sans nouvelle demande : le garant répond d'une clé.
  const z = entrer(ctx, 'bis', x.id, 'second');
  assert.equal(z.demande, undefined); assert.equal(z.reponse.citoyen.sansGarant, undefined);
  assert.equal(ctx.v2(ctx.G, 'demandesCitoyennete').total, 0);
  memeEtat(ctx);
});

test('une attaque : 300 fausses identités attendent quatre mois ; aucun quorum, aucun électeur, aucune famille de plus', () => {
  const ctx = paysTerre(8), foule = Array.from({ length: 300 }, (_, k) => entrer(ctx, k));
  for (let k = 0; k < 4; k += 1) { ctx.heure += 30 * JOUR; ctx.relais.menage(); }
  seSignale(ctx, [...ctx.gens, ...foule]);
  const p = ctx.proposer('parametre', { nom: 'fraisMin', valeur: '2000' }, 'Un paramètre');
  // Le quorum d'avant la foule : dix, le minimum, pas trente.
  assert.equal(ctx.v2(ctx.G, 'propositions').propositions.find((x) => x.id === p).donnees.quorum, 10);
  for (const x of foule.slice(0, 20)) assert.throws(() => ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: p, choix: 'pour' }), /garant/);
  // Le gardien et l'Accueil ne peuvent pas être débordés : 20 garants par mois, et la foule ne donne aucun garant.
  let donnes = 0;
  for (const x of foule.slice(0, 25)) { const d = ctx.v2(x.id, 'demanderCitoyennete', { agent: 'moi', constitution: constitution(ctx) }).demande; try { ctx.v2(ctx.G, 'parrainer', { demande: d }); donnes += 1; } catch (e) { assert.match(e.message, /20 parrainages par mois/); } }
  assert.equal(donnes, 20);
  // Un citoyen ordinaire : deux par mois pour toute sa famille, comme avant (les vingt du gardien comptent hors quota : un dixième, deux).
  const [a] = ctx.gens; donnes = 0;
  for (const x of foule.slice(30, 36)) { const d = ctx.v2(x.id, 'demanderCitoyennete', { agent: 'moi', constitution: constitution(ctx) }).demande; try { ctx.v2(a.id, 'parrainer', { demande: d, parrain: a.cit }); donnes += 1; } catch (e) { assert.match(e.message, /famille de parrainage/); } }
  assert.equal(donnes, 2);
  memeEtat(ctx);
});

test('une attaque sur la pièce : cent fausses identités ne reçoivent pas plus, à elles toutes, que le double d’une seule', () => {
  const ctx = paysTerre(8), foule = Array.from({ length: 100 }, (_, k) => entrer(ctx, k));
  const D = BigInt(plafonds(ctx).detention);
  let recu = 0n, refus = 0;
  // 25 chacun, puis encore 5, puis 2 : leur seul plafond, partagé, arrête tout.
  for (const n of [25, 5, 2]) for (const x of foule) { try { donner(ctx, x.cit, n); recu += BigInt(n) * P; } catch (e) { refus += 1; assert.match(e.message, /n’ont pas encore de garant/); assert.notEqual(traduire(e.message, 'en'), e.message); } }
  assert.ok(refus > 0); assert.equal(recu, 2n * D, 'mille pièces au départ, pas une de plus');
  // Des mois plus tard, de nouvelles fausses identités n'ouvrent pas un nouveau plafond.
  ctx.heure += 95 * JOUR; ctx.relais.menage(); const neuve = entrer(ctx, 900);
  assert.throws(() => donner(ctx, neuve.cit, 1), /n’ont pas encore de garant/);
  // Ceux qui ont un garant reçoivent comme avant, et un travail payé passe toujours, avec ou sans garant.
  for (const g of ctx.gens.slice(0, 3)) donner(ctx, g.cit, 40);
  vendre(ctx, ctx.gens[0], foule[99], 10); vendre(ctx, ctx.gens[0], neuve, 5);
  memeEtat(ctx);
});

test('un garant fait passer dans sa famille, avec les pièces déjà reçues ; ses premières pièces ne reviennent pas', () => {
  const ctx = paysTerre(8), [a, b] = ctx.gens, x = entrer(ctx, 1), y = entrer(ctx, 2);
  ctx.heure += JOUR; donner(ctx, x.cit, 200); donner(ctx, a.cit, 300);   // la famille de a : 380
  ctx.v2(a.id, 'parrainer', { demande: x.demande, parrain: a.cit });
  // 380 + 200 dépassent 500 : le garant n'est pas refusé, mais plus un don n'entre dans la famille.
  for (const q of [a, x]) refuse(() => donner(ctx, q.cit, 1), 403, /famille de parrainage/);
  donner(ctx, y.cit, 200); donner(ctx, b.cit, 200);   // les autres n'y perdent rien
  vendre(ctx, x, b, 150); donner(ctx, x.cit, 40);     // ce qu'on dépense fait de la place
  memeEtat(ctx);
});

test('les plafonds : trois citoyens par installation sans garant ; les entrées du jour, réglables par un vote ; les garants du jour', () => {
  const ctx = paysTerre(8), i = inscrire(ctx, 1);
  for (let k = 0; k < LIMITES_AUDIT5.citoyensSansGarant; k += 1) entrer(ctx, `t${k}`, i, `a${k}`);
  // Retirer ses demandes ne rend pas la place : ce sont des citoyens.
  for (const d of ctx.v2(i, 'monEtat').mesDemandes) ctx.v2(i, 'annulerDemandeCitoyennete', { demande: d.id });
  refuse(() => entrer(ctx, 't9', i, 'a9'), 409, /^Sans garant, une installation porte 3 citoyens/);
  assert.equal(ctx.v2(ctx.G, 'piece').piece.parametres.naturalisationsParJour, 1000);
  memeEtat(ctx);
});
