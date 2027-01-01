// La pièce durable (règles 9, première partie ; MONNAIE-IMMORTELLE.md § 3.3, § 3.7, § 4.3) : les montants sans limite,
// la genèse décidée par le créateur (D31 : 99 % au Trésor, 1 % au créateur libéré sur 4 ans ; plus de Fonds de la cohésion
// sur un réseau neuf), la clé de secours SLH-DSA engagée dès l'inscription, les clés-pièges et le régime d'exception.
// Le Fonds des anciens réseaux d'essai n'est plus vérifié que par le rejeu du journal de référence v9.
// Toutes les clés sont tirées de graines fixes (aucun test ne dépend du hasard des clés) ; l'heure est une horloge d'essai.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { DOMAINES, messageDomaine } from '../src/signature-pq.js';
import { FONDS, GENESE_DURABLE, GENESE_DURABLE_AVEC_FONDS, OFFRE_PIECE_GRANDE, partCommuneDe } from '../src/monnaie.js';
import { installerFonctionsMontants, lireMontant, retyperMontants, texteGrains, texteMontant, versGrains } from '../src/montants.js';
import { clesPieges } from '../src/pieges.js';
import { canonique } from '../src/canonique.js';
import { envelopper } from '../src/signature.js';
import { REGLES_DERNIERES, REGLES_DURABLE, TEXTE_ESSAI } from '../src/socle.js';

const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => (statut == null || e.statut === statut) && (!motif || motif.test(e.message)), motif ? String(motif) : undefined);
const DEUX_53 = 9_007_199_254_740_992n;

// Un Pays neuf né en règles 9. options.pieges : des clés-pièges d'essai (réseau d'essai seulement).
function fonder({ pieges = null, parametres = {} } = {}) {
  // D31 : une seule clé du créateur, sa clé personnelle (la graine 4, autrefois la clé du Fonds, n'a plus rien de spécial).
  const perso = id(3), noeud = id(2, 2);
  const createur = { personnelle: { publique: perso.publique, cle: perso.cle } };
  const ctx = { h: Date.parse('2030-01-01T08:00:00Z'), perso, quatre: id(4), createur };
  ctx.r = creerRelais({ horloge: () => ctx.h, gardiens: [perso.publique], noeud,
    genese: { regles: REGLES_DURABLE, piece: { createur, parametres }, ...(pieges ? { reseauEssai: { pieges } } : {}) } });
  ctx.reseau = ctx.r.reseau();
  ctx.v2 = (i, action, corps = {}, o = {}) => { ctx.h += 1000; return ctx.r.traiter(N.envelopperV2(i, ctx.reseau, action, corps, { maintenant: ctx.h, ...o }), { contenus: o.contenus }); };
  ctx.ins = (i, pseudo) => ctx.v2(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  ctx.ins(perso, 'Créateur');
  ctx.empreinte = ctx.v2(perso, 'constitution').empreinte;
  ctx.v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: ctx.empreinte });
  ctx.P = `humain:${perso.publique}`;
  ctx.citoyen = (i, pseudo, nom) => {
    ctx.ins(i, pseudo);
    ctx.v2(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    ctx.v2(perso, 'parrainer', { demande: ctx.v2(i, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.empreinte }).demande });
    return `${i.publique}:moi`;
  };
  ctx.piece = () => ctx.v2(perso, 'piece').piece;
  ctx.partLue = () => ctx.v2(perso, 'partCreateur');
  return ctx;
}

test('les montants sans limite : BigInt au-delà de 2⁵³, chaînes canoniques, sommes de SQLite en BigInt', () => {
  // La forme canonique, dans le corps d'un acte comme dans le JSON du Pays.
  assert.equal(lireMontant('90071992547409930', 'g'), 90_071_992_547_409_930n);
  assert.equal(lireMontant(1500000, 'g'), 1_500_000n);
  for (const faux of ['01', '-1', '1.5', '1e9', ' 12', '+3', '', 1.5, -2, 2 ** 53]) assert.throws(() => lireMontant(faux, 'g'), /grains/);
  assert.equal(texteMontant(DEUX_53 * 1000n + 7n), '9007199254740992007');
  assert.equal(canonique({ g: DEUX_53 + 1n }), '{"g":"9007199254740993"}');
  // L'affichage : le même texte qu'avant pour un entier sûr, exact au-delà.
  assert.equal(texteGrains(1_500_000), '1,5');
  assert.equal(texteGrains('123456789012345678901234'), '123 456 789 012 345 678,901234');
  // La part commune en BigInt : la même que l'ancienne sur les petits montants, exacte sur les grands.
  const p = { pb: 200, fraisMin: 1000, memoParOctet: 100, de: 'a', vers: 'b' };
  assert.equal(partCommuneDe({ ...p, grains: 300_000, grand: true }), BigInt(partCommuneDe({ ...p, grains: 300_000 })));
  assert.equal(partCommuneDe({ ...p, grains: 10n ** 30n + 1n, grand: true }), 2n * 10n ** 28n + 1n);
  // SQLite ne calcule jamais un montant lui-même : g_add, g_sub, g_cmp, g_sum, bien au-delà de 2⁶³.
  const db = new DatabaseSync(':memory:');
  installerFonctionsMontants(db);
  db.exec('CREATE TABLE t (x TEXT)');
  for (const v of ['9223372036854775807', '9223372036854775807', '5']) db.prepare('INSERT INTO t VALUES (?)').run(v);
  assert.equal(db.prepare('SELECT g_sum(x) AS s FROM t').get().s, '18446744073709551619');
  assert.equal(db.prepare("SELECT g_add('99999999999999999999', 1) AS s").get().s, '100000000000000000000');
  assert.equal(db.prepare("SELECT g_cmp('10', '9') AS c").get().c, 1);   // comme des nombres, pas comme des textes
  assert.throws(() => versGrains('5.0'), /illisible/);
  // Le passage en TEXT : 5 devient « 5 », le compteur AUTOINCREMENT est gardé, une seconde fois ne change rien.
  db.exec("CREATE TABLE offres (id INTEGER PRIMARY KEY AUTOINCREMENT, prix INTEGER NOT NULL); INSERT INTO offres (prix) VALUES (5), (7); DELETE FROM offres WHERE id = 2");
  assert.deepEqual(retyperMontants(db, { offres: ['prix'] }), ['offres']);
  assert.deepEqual({ ...db.prepare('SELECT prix, typeof(prix) AS t FROM offres').get() }, { prix: '5', t: 'text' });
  assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'offres'").get().seq, 2);
  assert.deepEqual(retyperMontants(db, { offres: ['prix'] }), []);
  db.close();
});

test('la genèse décidée par le créateur (D31) : 99 % au Trésor, 1 % au séquestre « fondateur », pas de Fonds ; l’offre ne bouge pas', () => {
  const c = fonder();
  try {
    assert.equal(c.r.regles(), REGLES_DURABLE);
    const p = c.piece();
    assert.equal(p.offre, '1000000000000000');
    assert.equal(p.tresor, String((OFFRE_PIECE_GRANDE * 99n) / 100n));
    assert.equal(p.tresor, '990000000000000');
    assert.equal(p.sequestre, '10000000000000');
    assert.equal(p.fonds, undefined, 'plus de Fonds dans les chiffres de la pièce');
    // L'invariant : Trésor + séquestres + circulation = l'offre, au grain près.
    assert.equal(BigInt(p.tresor) + BigInt(p.sequestre) + BigInt(p.circulation), OFFRE_PIECE_GRANDE);
    assert.equal(p.circulation, '0');
    assert.deepEqual([GENESE_DURABLE.tresorPourcent, GENESE_DURABLE.createurPourcent, GENESE_DURABLE.fondsPourcent], [99, 1, undefined]);
    // La genèse d'avant D31 reste écrite, pour le seul rejeu des anciens réseaux d'essai (journal de référence v9).
    assert.deepEqual([GENESE_DURABLE_AVEC_FONDS.tresorPourcent, GENESE_DURABLE_AVEC_FONDS.fondsPourcent, GENESE_DURABLE_AVEC_FONDS.createurPourcent], [94, 5, 1]);
    // Dans la base : du TEXT, partout où un montant est rangé ; aucun compte « fonds:cohesion ».
    const comptes = c.r.comptesPieces();
    assert.ok(comptes.length >= 2 && comptes.every((x) => typeof x.solde === 'string'));
    assert.ok(!comptes.some((x) => x.titulaire === FONDS), 'aucun titulaire fonds:cohesion');
    const f = c.partLue();
    assert.equal(f.fondateur.titulaire, c.P);
    assert.deepEqual([f.fondateur.tranches, f.fondateur.faites, f.fondateur.reste], [48, 0, '10000000000000']);
    assert.deepEqual(f.genese, { tresor: '99 %', createur: '1 %' });
    assert.deepEqual(f.createur, { personnelle: c.perso.publique });
    // Les Archives de la genèse disent 99 % et 1 %, et ne parlent d'aucun Fonds.
    const archive = c.r.pays.publique().journal.find((x) => /Genèse de la/.test(x.texte));
    assert.match(archive.texte, /99 % au Trésor commun \(990 000 000\), 1 % au créateur \(10 000 000\)/);
    assert.doesNotMatch(archive.texte, /Fonds/);
    // La clé du créateur est un paramètre : sans elle, pas de genèse en règles 9.
    assert.throws(() => creerRelais({ horloge: () => c.h, noeud: id(2, 2), genese: { regles: REGLES_DURABLE, piece: {} } }), /clé publique du créateur/);
    assert.throws(() => creerRelais({ horloge: () => c.h, noeud: id(2, 2), genese: { regles: REGLES_DURABLE } }), /naît avec sa pièce/);
    // La clé du créateur ne s'inscrit qu'avec la clé ML-DSA déclarée à la genèse (même si son Ed25519 tombait un jour).
    const r2 = creerRelais({ horloge: () => c.h, gardiens: [c.perso.publique], noeud: id(2, 2), genese: { regles: REGLES_DURABLE, piece: { createur: c.createur } } });
    try {
      const usurpe = N.avecClePq(c.perso, new Uint8Array(32).fill(9));
      refuse(() => r2.traiter(N.envelopperV2(usurpe, r2.reseau(), 'inscrire', { pseudo: 'Faux créateur', cle_pq: { algorithme: 'ml-dsa-65', publique: usurpe.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(c.perso).empreinte } }, { maintenant: (c.h += 1000) })), 403, /déclarée dans la genèse/);
    } finally { r2.fermer(); }
  } finally { c.r.fermer(); }
});

test('le séquestre « fondateur » : 1/48 toutes les 30 jours par le ménage, rien avant son tour, le reste en grains au dernier', () => {
  const c = fonder();
  try {
    const part = 10_000_000_000_000n, tranche = part / 48n;
    const recu = () => BigInt(c.v2(c.perso, 'portefeuille', { titulaire: c.P }).solde);
    c.h += 30 * JOUR - 2 * 3_600_000; c.r.menage();
    assert.equal(recu(), 0n, 'rien avant le 30e jour');
    assert.equal(c.partLue().fondateur.faites, 0);
    c.h += 3 * 3_600_000; c.r.menage();
    assert.equal(recu(), tranche, 'la première tranche au 30e jour');
    for (let k = 2; k <= 47; k += 1) { c.h += 30 * JOUR; c.r.menage(); assert.equal(c.partLue().fondateur.faites, k); }
    assert.equal(recu(), 47n * tranche);
    assert.equal(c.partLue().fondateur.reste, String(part - 47n * tranche));
    // Une panne : deux mois sans ménage ; la dernière tranche arrive au ménage suivant, avec le reste en grains.
    c.h += 61 * JOUR; c.r.menage();
    const f = c.partLue().fondateur;
    assert.deepEqual([f.faites, f.reste, f.prochaine], [48, '0', null]);
    assert.equal(recu(), part);
    assert.equal(part - 47n * tranche, 208_333_333_349n);
    c.h += 30 * JOUR; c.r.menage();
    assert.equal(recu(), part, 'rien de plus après 48 versements');
    const p = c.piece();
    assert.equal(BigInt(p.tresor) + BigInt(p.sequestre) + BigInt(p.circulation), OFFRE_PIECE_GRANDE);
    assert.equal(p.tresor, '990000000000000', 'le Trésor n’a pas bougé : seule la part du créateur a été libérée');
  } finally { c.r.fermer(); }
});

test('D31 : un réseau neuf n’a pas de Fonds de la cohésion ; aucune action de Fonds n’existe ; une genèse avec une clé du Fonds est refusée à la source', () => {
  const c = fonder({ parametres: { parParticipant: '1000000000' } });
  try {
    const A = c.citoyen(id(5), 'Atelier Ada', 'Ada'), B = c.citoyen(id(6), 'Atelier Bob', 'Bob');
    c.h += 31 * JOUR;
    for (const [i, t] of [[c.perso, c.P], [id(5), A], [id(6), B]]) c.v2(i, 'modifierProfil', { citoyen: t }, { contenus: { bio: 'actif' } });
    c.r.menage();
    c.v2(c.perso, 'nommer', { institution: 'Trésorier', citoyen: c.P });
    c.v2(c.perso, 'depenserTresor', { vers: A, montant: '10000000', motif: 'Pour Ada' });
    const adrB = c.v2(id(6), 'adresse', { titulaire: B }).adresse;
    // depenserFonds et la lecture « fonds » n'existent pas : « Action inconnue. », pour tous, la clé du créateur comprise,
    // et même quand le Trésor a déjà sorti des pièces cette époque.
    for (const i of [c.perso, id(5), id(6)]) {
      refuse(() => c.v2(i, 'depenserFonds', { vers: adrB, grains: '1000000', motif: 'Accueil' }), 404, /^Action inconnue\.$/);
      refuse(() => c.v2(i, 'fonds'), 404, /^Action inconnue\.$/);
    }
    // Ni compte, ni ligne du Fonds dans l'état ; le Gini et les chiffres de la pièce ne le connaissent pas.
    const p = c.piece();
    assert.equal(p.fonds, undefined);
    assert.equal(BigInt(p.tresor) + BigInt(p.sequestre) + BigInt(p.circulation), OFFRE_PIECE_GRANDE);
    assert.ok(!c.r.comptesPieces().some((x) => x.titulaire === FONDS));
    assert.ok(!c.r.lireJournal(0).some((a) => a.genre === 'acte' && ['depenserFonds', 'fonds'].includes(a.contenu.action)));
    assert.equal(c.r.lireJournal(0)[0].contenu.piece.createur.fonds, undefined, 'l’acte n° 1 ne porte que la clé personnelle');
    // La graine 4 (l'ancienne clé du Fonds) est une identité comme une autre : elle devient citoyenne si on la parraine.
    assert.match(c.citoyen(c.quatre, 'Quatre', 'Quatre'), /:moi$/);
    // À la source, une genèse avec une clé du Fonds est refusée (D31), sur un réseau d'essai comme sur le réseau réel.
    const fonds = { publique: c.quatre.publique, cle: c.quatre.cle };
    for (const nomReseau of [undefined, 'pays']) {
      assert.throws(() => creerRelais({ horloge: () => c.h, noeud: id(2, 2), genese: { regles: REGLES_DURABLE, ...(nomReseau ? { nomReseau } : {}), piece: { createur: { ...c.createur, fonds } } } }), /D31/);
    }
    // Un transfert au-delà de 2⁵³ se lit exactement : il est refusé pour solde, pas pour sa forme.
    refuse(() => c.v2(id(5), 'transferer', { de: A, vers: adrB, grains: '90071992547409930', frais: '1801439850948199', sequence: 1 }), 409, /Solde insuffisant : .* pour 91 873 432 398,358129/);
  } finally { c.r.fermer(); }
});

test('D31 : un miroir rejoue encore un ancien réseau d’essai né avec un Fonds (lu dans l’acte de genèse), mais jamais un réseau réel avec un Fonds', () => {
  // L'acte n° 1 du journal de référence v9 (né avant D31, 94/5/1) se rejoue : le Fonds existe chez ce miroir, et lui seul.
  const { actes } = JSON.parse(readFileSync(new URL('./journaux/reference-v9.json', import.meta.url), 'utf8'));
  assert.ok(actes[0].contenu.piece.createur.fonds, 'la référence v9 porte la clé du Fonds');
  const m = creerRelais({ miroir: true });
  try {
    m.rejouer(actes[0]);
    const p = m.piece().piece;
    assert.deepEqual([p.tresor, p.fonds, p.sequestre], ['940000000000000', '50000000000000', '10000000000000']);
  } finally { m.fermer(); }
  // Le même acte, rebaptisé réseau réel (« pays »), bien enchaîné et signé par sa clé de source (la graine 2 du journal de
  // référence) : il est refusé pour son Fonds. Le vrai Pays ne peut pas naître avec un Fonds, même au rejeu.
  const reel = structuredClone(actes[0]);
  reel.contenu.nomReseau = 'pays';
  delete reel.contenu.reseauEssai;
  reel.empreinte = createHash('sha256').update(canonique({ id: reel.id, le: reel.le, genre: reel.genre, contenu: reel.contenu, precedent: reel.precedent })).digest('hex');
  reel.signature_source = N.signerHybride(id(2, 2), DOMAINES.acteSource, { reseau: null, genre: reel.genre, contenu: reel.contenu, precedent: reel.precedent });
  const m2 = creerRelais({ miroir: true });
  try { assert.throws(() => m2.rejouer(reel), /D31/); } finally { m2.fermer(); }
});

test('la clé de secours SLH-DSA : engagée à l’inscription, retrouvée par la phrase, révélée seulement en cas de besoin', () => {
  const c = fonder();
  try {
    const ada = id(5);
    // Sans engagement, une nouvelle identité ne s'inscrit pas en règles 9.
    refuse(() => c.v2(ada, 'inscrire', { pseudo: 'Ada', cle_pq: { algorithme: 'ml-dsa-65', publique: ada.publiquePq } }), 400, /clé de secours/);
    const A = c.citoyen(ada, 'Atelier Ada', 'Ada');
    assert.equal(c.v2(ada, 'moi').secours, N.cleSecours(ada).empreinte);
    // La phrase de secours retrouve la même clé de secours.
    const relue = N.lirePhrase(N.phraseV2(new Uint8Array(32).fill(5)));
    assert.equal(N.cleSecours(relue).empreinte, N.cleSecours(ada).empreinte);
    assert.equal(N.cleSecours(relue).publique.length, 64);
    // Révélée avec sa signature, elle compte comme une troisième famille ; une autre clé de secours est refusée.
    assert.equal(c.v2(ada, 'modifierProfil', { citoyen: A }, { contenus: { bio: 'Avec ma clé de secours.' }, secours: true }).citoyen ?? true, true);
    const e = N.envelopperV2(id(7), c.reseau, 'moi', {}, { maintenant: (c.h += 1000), secours: true });
    const usurpee = { ...N.envelopperV2(ada, c.reseau, 'moi', {}, { maintenant: (c.h += 1000) }), secours: e.secours, signature_slh: e.signature_slh };
    refuse(() => c.r.traiter(usurpee), 401, /ne correspond pas à son engagement/);
    // Le registre des algorithmes et les trois clés-pièges canoniques, inscrits à la genèse.
    const a = c.v2(ada, 'algorithmes');
    assert.deepEqual(a.algorithmes.map((x) => [x.id, x.famille, x.etat]), [['ed25519', 'courbe', 'actif'], ['ml-dsa-65', 'reseau', 'actif'], ['slh-dsa-sha2-192s', 'hachage', 'engage']]);
    assert.deepEqual(Object.fromEntries(a.pieges.map((p) => [p.algorithme, p.publique])), { ...clesPieges() });
    assert.equal(a.regimeException, false);
  } finally { c.r.fermer(); }
});

test('une clé-piège cassée gèle son algorithme et ouvre le régime d’exception ; la clé de secours garde le Pays en vie', () => {
  // Réseau d'essai : la clé-piège Ed25519 est une clé dont ce test connaît le secret (graine 0x0e).
  const piege = id(14);
  const pieges = { ...clesPieges(), ed25519: piege.publique };
  const c = fonder({ pieges });
  try {
    const ada = id(5), bob = id(6);
    const A = c.citoyen(ada, 'Atelier Ada', 'Ada'), B = c.citoyen(bob, 'Atelier Bob', 'Bob');
    c.h += 15 * JOUR;   // on vote après 14 jours de citoyenneté
    const prop = c.v2(c.perso, 'proposer', { citoyen: c.P, type: 'libre', titre: 'Un nouvel algorithme' }, { contenus: { texte: 'Choisir la suite.' } }).proposition.id;
    // Une fausse preuve ne gèle rien.
    refuse(() => c.v2(ada, 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature: 'A'.repeat(86) } } }), 409, /rien n’est prouvé/);
    // La vraie : une signature valable, sous la clé-piège, du message de cassure lié à celui qui la dépose.
    const message = messageDomaine(DOMAINES.cassure, { reseau: c.reseau, algorithme: 'ed25519', par: ada.publique });
    const secret = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(new Uint8Array(32).fill(14)).ed25519)]), format: 'der', type: 'pkcs8' });
    const signature = sign(null, message, secret).toString('base64url');
    // Copiée par un autre, la preuve ne vaut rien pour lui.
    refuse(() => c.v2(bob, 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature } } }), 409, /rien n’est prouvé/);
    const p = c.v2(ada, 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature } } });
    assert.deepEqual([p.gele, p.famillesEnService, p.regimeException], ['ed25519', 1, true]);
    const avant = c.piece();
    // Le régime d'exception : un acte hors de la liste fermée est refusé, même signé des deux clés ; avec la clé de secours aussi.
    refuse(() => c.v2(ada, 'modifierProfil', { citoyen: A }, { contenus: { bio: 'x' } }), 503, /régime d’exception/);
    refuse(() => c.v2(ada, 'modifierProfil', { citoyen: A }, { contenus: { bio: 'x' }, secours: true }), 503, /régime d’exception/);
    // La liste fermée passe avec la clé de secours : voter…
    refuse(() => c.v2(c.perso, 'proposer', { citoyen: c.P, type: 'libre', titre: 'Autre' }, { contenus: { texte: 'x' }, secours: true }), 503, /régime d’exception/);
    refuse(() => c.v2(ada, 'voter', { citoyen: A, proposition: prop, choix: 'pour' }), 401, /clé de secours/);
    c.v2(ada, 'voter', { citoyen: A, proposition: prop, choix: 'pour' }, { secours: true });
    // … et lier une nouvelle clé, qui attend 30 jours (contestable), puis le ménage la lie.
    const neuve = N.avecClePq(bob, new Uint8Array(32).fill(21));
    const k = c.v2(bob, 'moi').cle;
    const l = c.r.traiter(N.envelopperV2(neuve, c.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: neuve.publiquePq, rang: k.rang + 1, precedente: k.empreinte }, { maintenant: (c.h += 1000), precedente: bob, secours: true }));
    assert.equal(l.differee, true);
    // Ada demande aussi une nouvelle clé, puis la conteste avec sa clé de secours : rien n'est lié.
    const ka = c.v2(ada, 'moi', {}, { secours: true }).cle, autreA = N.avecClePq(ada, new Uint8Array(32).fill(22));
    c.r.traiter(N.envelopperV2(autreA, c.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: autreA.publiquePq, rang: ka.rang + 1, precedente: ka.empreinte }, { maintenant: (c.h += 1000), precedente: ada, secours: true }));
    assert.equal(c.v2(ada, 'contesterLiaison', { motif: 'Ce n’est pas moi.' }, { secours: true }).annulee, true);
    c.h += 29 * JOUR; c.r.menage();
    assert.equal(c.v2(bob, 'moi', {}, { secours: true }).cle.empreinte, k.empreinte);
    c.h += 2 * JOUR; c.r.menage();
    assert.equal(c.v2(neuve, 'moi', {}, { secours: true }).cle.empreinte, neuve.cle);
    assert.equal(c.v2(ada, 'moi', {}, { secours: true }).cle.empreinte, ka.empreinte);
    // Une enveloppe v1 (Ed25519 seul) n'écrit plus rien.
    refuse(() => c.r.traiter(envelopper(N.clesEd25519(ada), 'parlerLieu', { citoyen: A, lieu: 1, texte: 'v1' }, (c.h += 1000))), 401, /gelée/);
    // Un gel ne déplace aucune pièce : seule la tranche du créateur, due au 30e jour, a quitté son séquestre.
    const apres = c.piece();
    assert.equal(apres.tresor, avant.tresor);
    assert.equal(BigInt(apres.sequestre) + BigInt(apres.circulation), BigInt(avant.sequestre) + BigInt(avant.circulation));
    assert.equal(c.v2(ada, 'algorithmes', {}, { secours: true }).algorithmes.find((x) => x.id === 'ed25519').etat, 'gele');
    assert.ok(B);
  } finally { c.r.fermer(); }
});

test('rejoué par un miroir, un Pays né en règles 9 redonne la même racine après chaque acte (ordre inverse des lectures)', () => {
  const c = fonder({ parametres: { parParticipant: '1000000000' } });
  try {
    const A = c.citoyen(id(5), 'Atelier Ada', 'Ada'), B = c.citoyen(id(6), 'Atelier Bob', 'Bob');
    c.v2(c.perso, 'nommer', { institution: 'Trésorier', citoyen: c.P });
    c.h += 31 * JOUR;
    for (const [i, t] of [[c.perso, c.P], [id(5), A], [id(6), B]]) c.v2(i, 'modifierProfil', { citoyen: t }, { contenus: { bio: 'actif' } });
    c.r.menage();
    c.v2(c.perso, 'depenserTresor', { vers: A, montant: '10000000', motif: 'Pour Ada' });
    c.v2(c.perso, 'depenserTresor', { vers: B, montant: '5000000', motif: 'Accueil de Bob' });
    const adr = c.v2(id(5), 'adresse', { titulaire: B }).adresse, d = c.v2(id(5), 'devis', { de: A, vers: adr, grains: '3000000' });
    c.v2(id(5), 'transferer', { de: A, vers: adr, grains: '3000000', frais: d.frais, sequence: d.sequence });
    assert.equal(d.total, '3060000');
    c.r.sceller({ transactions: true });
    c.h += 30 * JOUR; c.r.menage();
    const actes = []; for (;;) { const p = c.r.lireJournal(actes.length); if (!p.length) break; actes.push(...p); }
    const m = creerRelais({ miroir: true, ordreInverse: true });
    try {
      for (const a of actes) m.rejouer(a);
      assert.equal(m.empreinteEtat(), c.r.empreinteEtat());
      assert.equal(m.regles(), REGLES_DURABLE);
      assert.equal(m.blocs().length, actes.filter((a) => a.genre === 'bloc').length);
    } finally { m.fermer(); }
    const pf = c.v2(id(5), 'portefeuille', { titulaire: A });
    assert.equal(typeof pf.solde, 'string');
    assert.equal(pf.avertissement, TEXTE_ESSAI);
  } finally { c.r.fermer(); }
});

test('la refondation, prête mais non lancée : un réseau réel neuf (pays1…), le permis fermé, « la pièce n’a aucune valeur »', async () => {
  const { mkdtempSync, readFileSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { refonder } = await import('../outils/refonder.mjs');
  const { TEXTE_REEL } = await import('../src/socle.js');
  const dossier = join(mkdtempSync(join(tmpdir(), 'refondation-')), 'pays-reel');
  const perso = id(3), quatre = id(4);   // des clés d'essai jetables : jamais celle du créateur
  let h = Date.parse('2031-01-01T08:00:00Z');
  // D31 : la refondation ne prend plus qu'une clé, la clé personnelle du créateur.
  const r = await refonder({ dossier, nom: 'Le Pays d’essai', createur: { personnelle: `${perso.publique}:${perso.cle}` }, horloge: () => h });
  assert.match(r.reseau, /^pays-/);
  assert.equal(r.regles, REGLES_DERNIERES);                // le vrai pays naît dans la dernière version (règles 13, le numéro de citoyen, D42)
  assert.equal(REGLES_DERNIERES, 13);
  assert.equal(r.permisOuvert, false);
  assert.deepEqual([r.piece.piece.tresor, r.piece.piece.fonds, r.piece.piece.sequestre], ['990000000000000', undefined, '10000000000000']);
  assert.deepEqual(Object.keys(r.createur), ['personnelle']);
  assert.equal(r.piece.avertissement, TEXTE_REEL);
  // Jamais deux fois au même endroit ; jamais dans un dossier qui n'est pas vide ; jamais sans la clé personnelle ;
  // jamais avec une clé du Fonds (D31).
  await assert.rejects(refonder({ dossier, nom: 'x', createur: r.createur }), /écrase jamais/);
  const plein = mkdtempSync(join(tmpdir(), 'plein-')); writeFileSync(join(plein, 'autre.txt'), 'x');
  await assert.rejects(refonder({ dossier: plein, nom: 'x', createur: r.createur }), /dossier neuf/);
  await assert.rejects(refonder({ dossier: join(plein, 'b'), nom: 'x', createur: {} }), /clé personnelle/);
  await assert.rejects(refonder({ dossier: join(plein, 'c'), nom: 'x', createur: { personnelle: r.createur.personnelle, fonds: { publique: quatre.publique, cle: quatre.cle } } }), /D31/);
  // Le Relais rouvre ce dossier comme le ferait le serveur : même réseau, permis fermé, humains par parrainage.
  const noeud = N.identiteDepuisGraine(JSON.parse(readFileSync(join(dossier, 'noeud.json'), 'utf8')).graine, 2);
  const s = creerRelais({ fichier: join(dossier, 'relais.db'), horloge: () => h, gardiens: [perso.publique], noeud });
  try {
    assert.equal(s.reseau(), r.reseau);
    const v2 = (i, action, corps = {}, o = {}) => { h += 1000; return s.traiter(N.envelopperV2(i, s.reseau(), action, corps, { maintenant: h, ...o }), { contenus: o.contenus }); };
    const ins = (i, p) => v2(i, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
    ins(perso, 'Le créateur');
    const { empreinte } = v2(perso, 'constitution');
    v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: empreinte });
    const lea = id(8);
    ins(lea, 'Léa');
    refuse(() => v2(lea, 'demanderPermis', { methode: 'passeport', sod: 'AA', dg1: 'AA' }), 403, /permis par passeport est fermé/);
    assert.equal(v2(lea, 'monPermis').ouvert, false);
    const d = v2(lea, 'demanderCitoyennete', { humain: true, nom: 'Léa', constitution: empreinte });
    assert.match(d.suite, /Vous êtes citoyen.*garant/);
    v2(perso, 'parrainer', { demande: d.demande });
    const pf = v2(lea, 'portefeuille', { titulaire: `humain:${lea.publique}` });
    assert.match(pf.adresse, /^pays1/);
    assert.equal(pf.avertissement, TEXTE_REEL);
    assert.ok(!JSON.stringify(v2(lea, 'piece')).includes('essai'));
    assert.ok(!JSON.stringify(s.pays.publique()).includes('Réseau d'), 'ni le portail ni les Archives ne disent « réseau d’essai »');
    // La part du créateur attend dans son séquestre ; rien n'est en ligne.
    assert.equal(v2(perso, 'partCreateur').fondateur.titulaire, `humain:${perso.publique}`);
    refuse(() => v2(perso, 'fonds'), 404, /Action inconnue/);
  } finally { s.fermer(); }
});

test('le guichet calcule la même clé de secours que le kit, sans SLH-DSA dans WebCrypto (SHA-256 et SHA-512 seulement)', async () => {
  const web = await import('../src/guichet/signature-pq-web.js');
  assert.equal(N.autoTestPq(), true);   // le vecteur figé de la graine 0x07 compris
  for (const n of [5, 7]) assert.deepEqual(await web.engagementSecours(new Uint8Array(32).fill(n)), { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(id(n)).empreinte });
  // Une identité v1 (17 mots) : sa clé de secours vient de sa graine Ed25519, avec le sel v1.
  const { createPublicKey } = await import('node:crypto');
  const graineV1 = Buffer.alloc(32, 9), pkcs8 = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), graineV1]);
  const v1 = { privee: pkcs8.toString('base64url'), publique: createPublicKey(createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' })).export({ format: 'raw-public' }).toString('base64url') };
  assert.equal((await web.engagementSecours(graineV1, { v1: true })).empreinte, N.cleSecours(N.identiteV1(v1)).empreinte);
});
