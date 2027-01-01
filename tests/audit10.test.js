// D89 (règles 13) : personne ne devient trop gros. L'achat suit la taille du pays, recevoir sans travail a un plafond, la terre ne coûte
// jamais plus que son prix de départ. Les pièces du créateur n'entrent pas dans le calcul.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITES_PIECE } from '../src/monnaie.js';
import { LOI_FONCIERE, TARIFS_TERRE } from '../src/terre.js';
import { creerRelais } from '../src/relais.js';
import { JOUR, N, PIECE, donner, paysTerre } from './audit7-terre-banc.js';
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const P = BigInt(PIECE);
const plafonds = (ctx) => ctx.v2(ctx.gens[0].id, 'piece').piece.plafonds;
const payer = (ctx, a, de, vers, pieces) => { const adr = ctx.v2(a.id, 'adresse', { titulaire: vers }).adresse, d = ctx.v2(a.id, 'devis', { de, vers: adr, grains: String(pieces * PIECE) }); return ctx.v2(a.id, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence }); };
const memeEtat = (ctx) => assert.equal(ctx.miroir().empreinteEtat(), ctx.relais.empreinteEtat(), 'un miroir retrouve le même état');
// 34 périodes : la part du créateur se libère (plus de 7 millions de pièces), les citoyens n'en tiennent presque pas.
const avancer = (ctx, periodes) => { for (let k = 0; k < periodes; k += 1) { ctx.heure += 30 * JOUR; ctx.relais.menage(); } for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `${a.nom} est là` } }); };

test('les plafonds se comptent sur les pièces des citoyens, jamais sur celles du créateur', () => {
  const ctx = paysTerre(8); avancer(ctx, 12);
  assert.ok(BigInt(ctx.solde(ctx.HG)) > 2_000_000n * P, 'le créateur a reçu plus de deux millions de pièces');
  const p = plafonds(ctx);
  assert.equal(BigInt(p.circuleCitoyens), 640n * P); assert.equal(BigInt(p.achatMois), 10n * P); assert.equal(BigInt(p.detention), 500n * P);
  assert.equal(LIMITES_PIECE.achatMoisPart, 1000n); assert.equal(LIMITES_PIECE.detentionPart, 100n);
});

test('recevoir sans travail s’arrête au plafond ; mettre de côté ne fait pas de place ; un travail payé passe ; rien n’est repris', () => {
  const ctx = paysTerre(8), [a, b, c] = ctx.gens; avancer(ctx, 2);
  donner(ctx, a.cit, 419); refuse(() => donner(ctx, a.cit, 2), 403, /500.*passez une commande/s);
  assert.equal(BigInt(ctx.solde(a.cit)), 499n * P, 'le refus ne prend rien');
  // Le séquestre compte toujours.
  const offreB = ctx.v2(b.id, 'publierOffre', { vendeur: b.cit, titre: 'Rien', prix: String(300 * PIECE) }, { contenus: { description: 'Un faux service.' } }).offre;
  // Comme le kit : le devis vers l'adresse du vendeur, même au-dessus du plafond.
  const commander = (qui, o) => { const vers = ctx.v2(qui.id, 'adresse', { titulaire: o.vendeur }).adresse, d = ctx.v2(qui.id, 'devis', { de: qui.cit, vers, grains: String(o.prix) }); return ctx.v2(qui.id, 'commander', { offre: o.id, client: qui.cit, prix: d.grains, frais: d.frais, sequence: d.sequence }, { contenus: { demande: 'Fais-le.' } }).commande; };
  const cmd = commander(a, offreB); refuse(() => donner(ctx, a.cit, 20), 403, /beaucoup de pièces/);
  ctx.v2(b.id, 'repondreCommande', { commande: cmd.id, accepte: false });
  // Un vrai travail, payé par une commande, passe au-dessus du plafond.
  donner(ctx, c.cit, 400); const offreA = ctx.v2(a.id, 'publierOffre', { vendeur: a.cit, titre: 'Traduire', prix: String(300 * PIECE) }, { contenus: { description: 'Je traduis.' } }).offre, k = commander(c, offreA);
  ctx.v2(a.id, 'repondreCommande', { commande: k.id, accepte: true }); ctx.v2(a.id, 'livrer', { commande: k.id }, { contenus: { livraison: 'Voilà.' } }); ctx.v2(c.id, 'validerCommande', { commande: k.id, note: 5 });
  assert.ok(BigInt(ctx.solde(a.cit)) > 700n * P, 'ce qu’on gagne en travaillant n’est jamais bloqué');
  // Une entreprise partagée ne sert pas de détour : la rejoindre ne donne pas le droit d'en vider la caisse au-dessus du plafond.
  const e = ctx.v2(c.id, 'fonderEntreprise', { citoyen: c.cit, nom: 'Caisse', objet: 'Essai.' }).entreprise, E = `entreprise:${e.id}`;
  donner(ctx, E, 300); ctx.v2(c.id, 'inviterAssocie', { entreprise: e.id, citoyen: a.cit }); ctx.v2(a.id, 'repondreAssocie', { entreprise: e.id, citoyen: a.cit, accepte: true });
  donner(ctx, E, 1);   // un simple associé au plafond ne bloque pas l'entreprise
  refuse(() => payer(ctx, c, E, a.cit, 100), 403, /beaucoup de pièces/); refuse(() => donner(ctx, E, 250), 403, /beaucoup de pièces/);
  payer(ctx, a, a.cit, b.cit, 10); payer(ctx, a, a.cit, 'tresor', 1);   // et il se dépense librement
  memeEtat(ctx);
});

test('un tarif de la terre ne dépasse jamais son prix de départ ; il peut baisser, puis y revenir', () => {
  const ctx = paysTerre(8);
  assert.deepEqual([...TARIFS_TERRE], ['droitEntree', 'loyerBase', 'caution']);
  for (const cle of TARIFS_TERRE) refuse(() => ctx.proposer('foncier', { cle, valeur: LOI_FONCIERE[cle].defaut + 1 }), 400, new RegExp(`un entier de 0 à ${LOI_FONCIERE[cle].defaut}`));
  const p = ctx.proposer('foncier', { cle: 'loyerBase', valeur: 2 * PIECE }); assert.equal(ctx.voter(p).etat, 'appliquee');
  ctx.heure += 121 * JOUR; for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'actif' } });
  refuse(() => ctx.proposer('foncier', { cle: 'loyerBase', valeur: 4 * PIECE }), 400, /un entier de 0 à 3000000/);
  assert.equal(ctx.voter(ctx.proposer('foncier', { cle: 'loyerBase', valeur: 3 * PIECE })).etat, 'appliquee');
  // Avant les règles 13, les bornes d'alors.
  assert.ok(paysTerre(8, undefined, 12).proposer('foncier', { cle: 'loyerBase', valeur: 6 * PIECE }));
  memeEtat(ctx);
});

test('l’achat : 0,1 % de ce que tiennent les citoyens par mois, 10 pièces au moins, et jamais au-delà de ce qu’on peut tenir', () => {
  const ctx = paysTerre(12); avancer(ctx, 3);
  // Règles 13 : l'échange ne s'allume qu'avec 3 médiateurs de 3 installations différentes.
  const meds = ctx.gens.slice(9, 12).map((g) => ctx.proposer('nomination', { institution: 'Médiation', citoyen: g.cit }));
  for (const m of meds) for (const g of ctx.gens) ctx.v2(g.id, 'voter', { citoyen: g.cit, proposition: m, choix: 'pour' });
  ctx.heure += 8 * JOUR;
  for (const m of meds) if (ctx.v2(ctx.gens[0].id, 'clore', { proposition: m }).etat === 'attente_gardien') ctx.v2(ctx.G, 'ratifier', { proposition: m, accepte: true });
  const p = ctx.proposer('echange', { action: 'activer' }); ctx.voter(p); ctx.heure += 31 * JOUR; ctx.relais.menage();
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'actif' } });
  const [a, b, c] = ctx.gens; assert.equal(ctx.v2(a.id, 'echange').etat, 'actif');
  const annonce = (qui, pieces) => { const d = ctx.v2(qui.id, 'devisAnnonce', { vendeur: qui.cit, grains: String(pieces * PIECE) }); return ctx.v2(qui.id, 'publierAnnonce', { vendeur: qui.cit, grains: d.grains, frais: d.frais, sequence: d.sequence, montant: '5', monnaie: 'CHF', moyens: ['especes'] }).annonce; };
  const prendre = (qui, x) => ctx.v2(qui.id, 'prendreAnnonce', { annonce: x.id, acheteur: qui.cit, moyen: 'especes' }).echange;
  const dix = annonce(a, 10), une = annonce(a, 1);
  refuse(() => annonce(c, 11), 409, /10 pièces au plus par annonce/);
  const e = prendre(b, dix); ctx.v2(b.id, 'declarerPaiement', { echange: e.id }); ctx.v2(a.id, 'confirmerReception', { echange: e.id });
  refuse(() => prendre(b, une), 403, /10 pièces achetées par 30 jours au plus pour l’instant.*déjà 10/);
  ctx.heure += 31 * JOUR; ctx.relais.menage(); donner(ctx, b.cit, 405);
  for (const q of ctx.gens) ctx.v2(q.id, 'modifierProfil', { citoyen: q.cit }, { contenus: { bio: 'là' } });
  refuse(() => prendre(b, annonce(c, 6)), 403, /au-delà de 500 pièces, une installation n’en achète plus/);
  memeEtat(ctx);
});

test('dixième audit : une entreprise vide ne reçoit rien et ne gonfle aucun plafond ; on ne la quitte pas avec des pièces en attente', () => {
  const ctx = paysTerre(8), [a, b] = ctx.gens; avancer(ctx, 3);
  const e = ctx.v2(a.id, 'fonderEntreprise', { citoyen: a.cit, nom: 'Vide', objet: 'Essai.' }).entreprise, E = `entreprise:${e.id}`, avant = plafonds(ctx);
  donner(ctx, E, 50); const offre = ctx.v2(b.id, 'publierOffre', { vendeur: b.cit, titre: 'Aider', prix: String(40 * PIECE) }, { contenus: { description: 'J’aide.' } }).offre;
  const d = ctx.v2(a.id, 'devis', { de: E, vers: 'tresor', grains: String(PIECE) }), k = ctx.v2(a.id, 'commander', { offre: offre.id, client: E, prix: String(40 * PIECE), frais: String(40 * PIECE / 50), sequence: d.sequence }, { contenus: { demande: 'Aide-moi.' } }).commande;
  payer(ctx, a, E, a.cit, 9); const reste = ctx.solde(E); { const x = ctx.v2(a.id, 'devis', { de: E, vers: 'tresor', grains: String(reste) }); ctx.v2(a.id, 'transferer', { de: E, vers: 'tresor', grains: x.grains, frais: x.frais, sequence: x.sequence }); }
  assert.equal(BigInt(ctx.solde(E)), 0n); refuse(() => ctx.v2(a.id, 'quitterEntreprise', { entreprise: e.id, citoyen: a.cit }), 409, /pièces en attente/);
  ctx.v2(b.id, 'repondreCommande', { commande: k.id, accepte: false }); payer(ctx, a, E, a.cit, 39); { const r = ctx.solde(E), x = ctx.v2(a.id, 'devis', { de: E, vers: 'tresor', grains: String(r) }); ctx.v2(a.id, 'transferer', { de: E, vers: 'tresor', grains: x.grains, frais: x.frais, sequence: x.sequence }); }
  ctx.v2(a.id, 'quitterEntreprise', { entreprise: e.id, citoyen: a.cit });
  refuse(() => donner(ctx, E, 1), 409, /plus de gérant/); assert.ok(BigInt(plafonds(ctx).detention) === BigInt(avant.detention));
  memeEtat(ctx);
});

test('contre-audit : devenir gérant, c’est recevoir la caisse ; les pièces du créateur ne deviennent pas celles des citoyens par une entreprise', () => {
  const ctx = paysTerre(8), [a, b, c, z] = ctx.gens; avancer(ctx, 3);
  const fonder = (i, cit, nom) => ctx.v2(i, 'fonderEntreprise', { citoyen: cit, nom, objet: 'Essai.' }).entreprise.id, inviter = (i, e, cit, role = 'gérant') => ctx.v2(i, 'inviterAssocie', { entreprise: e, citoyen: cit, role });
  const accepter = (x, e) => ctx.v2(x.id, 'repondreAssocie', { entreprise: e, citoyen: x.cit, accepte: true });
  donner(ctx, b.cit, 419); const e = fonder(a.id, a.cit, 'Pleine'); donner(ctx, `entreprise:${e}`, 300); inviter(a.id, e, b.cit);
  refuse(() => accepter(b, e), 403, /plus de 500 pièces : elle doit d’abord être allégée/);
  // Le créateur : sa caisse ne passe à personne, et les plafonds du pays ne bougent pas.
  const avant = plafonds(ctx), f = fonder(ctx.G, ctx.HG, 'Au créateur'); donner(ctx, `entreprise:${f}`, 500_000); inviter(ctx.G, f, c.cit); refuse(() => accepter(c, f), 403, /allégée/);
  assert.equal(BigInt(plafonds(ctx).circuleCitoyens), BigInt(avant.circuleCitoyens));
  // Une caisse vide ou légère se reprend, même par qui a beaucoup gagné ; et un gérant exclu ne compte plus comme « autre gérant ».
  const g = fonder(z.id, z.cit, 'Vide'); inviter(z.id, g, b.cit); accepter(b, g); donner(ctx, `entreprise:${g}`, 1);
  ctx.v2(ctx.G, 'exclure', { installation: b.id.publique, motif: 'fraude' }); refuse(() => ctx.v2(z.id, 'quitterEntreprise', { entreprise: g, citoyen: z.cit }), 409, /autre gérant/);
  // Mettre de côté ne fait pas baisser les plafonds.
  const o = ctx.v2(a.id, 'publierOffre', { vendeur: a.cit, titre: 'Aider', prix: String(40 * PIECE) }, { contenus: { description: 'J’aide.' } }).offre, p1 = BigInt(plafonds(ctx).circuleCitoyens);
  const d = ctx.v2(z.id, 'devis', { de: z.cit, vers: ctx.v2(a.id, 'adresse', { titulaire: a.cit }).adresse, grains: String(40 * PIECE) });
  ctx.v2(z.id, 'commander', { offre: o.id, client: z.cit, prix: d.grains, frais: d.frais, sequence: d.sequence }, { contenus: { demande: 'Aide-moi.' } });
  assert.equal(BigInt(plafonds(ctx).circuleCitoyens), p1 - BigInt(d.frais), 'seule la part commune est partie');
  memeEtat(ctx);
});

test('un réseau d’essai peut relever ces minimums à sa naissance ; le vrai Pays, jamais', () => {
  const cle = N.nouvelleIdentite(), essai = (nomReseau, plafonds) => creerRelais({ horloge: () => Date.parse('2031-01-01T00:00:00Z'), gardiens: [cle.publique], noeud: N.nouvelleIdentite(2), genese: { regles: 13, ...(nomReseau ? { nomReseau } : {}), piece: { createur: { personnelle: { publique: cle.publique, cle: cle.cle } } }, reseauEssai: { plafonds } } });
  essai(null, { achatMoisMin: 50, detentionMin: 900 }).fermer();
  for (const p of [{ achatMoisMin: 0 }, { autre: 1 }, { detentionMin: 1.5 }, []]) assert.throws(() => essai(null, p), /plafonds/);
  assert.throws(() => essai('pays', { detentionMin: 900 }), /réglages d’essai|reseauEssai/);
});
